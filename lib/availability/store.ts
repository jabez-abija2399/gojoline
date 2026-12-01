import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { projects, soldOutItems } from "@/lib/db/schema";
import { MAX_SOLD_OUT, parseItemKeys } from "./keys";

/**
 * What the owner marked sold out, per project. Owner calls are scoped by owner and project (through
 * `projects.owner_id`); the public read (`publicSoldOut`) is by project only and returns keys.
 */
export interface AvailabilityStore {
  soldOut(ownerId: string, projectId: string): Promise<string[]>;
  /** Marks one item sold out (true) or back on sale (false). "full" when the cap is reached. */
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
  /** The project, only when it is this owner's. */
  private owned(ownerId: string, projectId: string) {
    return this.db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.ownerId, ownerId)));
  }
  async soldOut(ownerId: string, projectId: string) {
    const rows = await this.db
      .select({ key: soldOutItems.itemKey })
      .from(soldOutItems)
      .where(and(eq(soldOutItems.projectId, projectId), inArray(soldOutItems.projectId, this.owned(ownerId, projectId))))
      .orderBy(asc(soldOutItems.createdAt), asc(soldOutItems.itemKey))
      .limit(MAX_SOLD_OUT);
    return parseItemKeys(rows.map((r) => r.key));
  }
  async set(ownerId: string, projectId: string, key: string, soldOut: boolean) {
    if (!soldOut) {
      await this.db.delete(soldOutItems).where(and(eq(soldOutItems.projectId, projectId), eq(soldOutItems.itemKey, key), inArray(soldOutItems.projectId, this.owned(ownerId, projectId))));
      return "ok" as const;
    }
    // One statement: only into the owner's own project, and only while under the cap (no race).
    const inserted = await this.db
      .insert(soldOutItems)
      .select(
        this.db
          .select({ projectId: projects.id, itemKey: sql<string>`${key}`.as("item_key"), createdAt: sql<Date>`now()`.as("created_at") })
          .from(projects)
          .where(and(eq(projects.id, projectId), eq(projects.ownerId, ownerId), sql`(select count(*) from ${soldOutItems} where ${soldOutItems.projectId} = ${projectId}) < ${MAX_SOLD_OUT}`)),
      )
      .onConflictDoNothing()
      .returning({ key: soldOutItems.itemKey });
    if (inserted.length) return "ok" as const;
    // Nothing written: already marked, not this owner's project, or the cap (looked at only now).
    const [row] = await this.db.select({ n: sql<number>`count(*)::int` }).from(soldOutItems).where(eq(soldOutItems.projectId, projectId));
    const present = (await this.soldOut(ownerId, projectId)).includes(key);
    return !present && (row?.n ?? 0) >= MAX_SOLD_OUT ? ("full" as const) : ("ok" as const);
  }
  async keepOnly(ownerId: string, projectId: string, keys: string[]) {
    const scope = and(eq(soldOutItems.projectId, projectId), inArray(soldOutItems.projectId, this.owned(ownerId, projectId)));
    await this.db.delete(soldOutItems).where(keys.length ? and(scope, notInArray(soldOutItems.itemKey, keys)) : scope);
  }
  async publicSoldOut(projectId: string) {
    const rows = await this.db.select({ key: soldOutItems.itemKey }).from(soldOutItems).where(eq(soldOutItems.projectId, projectId)).orderBy(asc(soldOutItems.createdAt), asc(soldOutItems.itemKey)).limit(MAX_SOLD_OUT);
    return parseItemKeys(rows.map((r) => r.key));
  }
}
