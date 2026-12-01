import { and, count, eq, notInArray, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { projects, soldOutItems } from "@/lib/db/schema";
import { MAX_SOLD_OUT, parseItemKeys } from "./keys";

/**
 * What the owner marked sold out, per project. Owner calls are scoped by owner and project; the
 * public read (`publicSoldOut`) is by project only and returns keys, nothing else.
 */
export interface AvailabilityStore {
  soldOut(ownerId: string, projectId: string): Promise<string[]>;
  /** Marks one item sold out (true) or back in stock (false). "full" when the cap is reached. */
  set(ownerId: string, projectId: string, key: string, soldOut: boolean): Promise<"ok" | "full">;
  /** Keeps only these keys (after a publish: items the new version no longer has go). */
  keepOnly(ownerId: string, projectId: string, keys: string[]): Promise<void>;
  publicSoldOut(projectId: string): Promise<string[]>;
}

export class MemoryAvailabilityStore implements AvailabilityStore {
  private rows = new Map<string, { ownerId: string; keys: string[] }>();
  async soldOut(ownerId: string, projectId: string) {
    const r = this.rows.get(projectId);
    return r && r.ownerId === ownerId ? [...r.keys] : [];
  }
  async set(ownerId: string, projectId: string, key: string, soldOut: boolean) {
    const r = this.rows.get(projectId) ?? { ownerId, keys: [] };
    // Another owner's project: nothing changes (the database store's queries match no row).
    if (r.ownerId !== ownerId) return "ok";
    if (soldOut && !r.keys.includes(key)) {
      if (r.keys.length >= MAX_SOLD_OUT) return "full";
      r.keys.push(key);
    }
    if (!soldOut) r.keys = r.keys.filter((k) => k !== key);
    this.rows.set(projectId, r);
    return "ok";
  }
  async keepOnly(ownerId: string, projectId: string, keys: string[]) {
    const r = this.rows.get(projectId);
    if (r && r.ownerId === ownerId) r.keys = r.keys.filter((k) => keys.includes(k));
  }
  async publicSoldOut(projectId: string) {
    return [...(this.rows.get(projectId)?.keys ?? [])];
  }
}

export class DbAvailabilityStore implements AvailabilityStore {
  constructor(private db: Database) {}
  async soldOut(ownerId: string, projectId: string) {
    const rows = await this.db.select({ key: soldOutItems.itemKey }).from(soldOutItems).where(and(eq(soldOutItems.projectId, projectId), eq(soldOutItems.ownerId, ownerId))).orderBy(soldOutItems.createdAt).limit(MAX_SOLD_OUT);
    return parseItemKeys(rows.map((r) => r.key));
  }
  async set(ownerId: string, projectId: string, key: string, soldOut: boolean) {
    if (!soldOut) {
      await this.db.delete(soldOutItems).where(and(eq(soldOutItems.projectId, projectId), eq(soldOutItems.ownerId, ownerId), eq(soldOutItems.itemKey, key)));
      return "ok" as const;
    }
    const [n] = await this.db.select({ n: count() }).from(soldOutItems).where(eq(soldOutItems.projectId, projectId));
    if ((n?.n ?? 0) >= MAX_SOLD_OUT) return "full" as const;
    // Only into the owner's own project (the insert selects the project by id and owner).
    await this.db
      .insert(soldOutItems)
      .select(this.db.select({ projectId: projects.id, ownerId: projects.ownerId, itemKey: sql<string>`${key}`.as("item_key"), createdAt: sql<Date>`now()`.as("created_at") }).from(projects).where(and(eq(projects.id, projectId), eq(projects.ownerId, ownerId))))
      .onConflictDoNothing();
    return "ok" as const;
  }
  async keepOnly(ownerId: string, projectId: string, keys: string[]) {
    const scope = and(eq(soldOutItems.projectId, projectId), eq(soldOutItems.ownerId, ownerId));
    await this.db.delete(soldOutItems).where(keys.length ? and(scope, notInArray(soldOutItems.itemKey, keys)) : scope);
  }
  async publicSoldOut(projectId: string) {
    const rows = await this.db.select({ key: soldOutItems.itemKey }).from(soldOutItems).where(eq(soldOutItems.projectId, projectId)).orderBy(soldOutItems.createdAt).limit(MAX_SOLD_OUT);
    return parseItemKeys(rows.map((r) => r.key));
  }
}
