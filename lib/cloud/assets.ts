import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { projectAssets } from "@/lib/db/schema";
import { photoSizes, sizedName, type PhotoSizes } from "./images";

export interface Asset {
  id: string;
  projectId: string;
  name: string;
  mime: string;
  width: number;
  height: number;
  size: number;
  createdAt: Date;
}

/** Owner photos for a project. Every method is owner-scoped. (R2 replaces the bytes storage later.) */
export interface AssetStore {
  list(ownerId: string, projectId: string): Promise<Asset[]>;
  get(ownerId: string, projectId: string, name: string): Promise<(Asset & { data: Buffer }) | null>;
  /** All files with bytes, for writing into a sandbox: each photo with its 480 and 800 px copies (see photoFiles). */
  files(ownerId: string, projectId: string): Promise<{ path: string; data: Buffer }[]>;
  add(ownerId: string, projectId: string, a: { name: string; mime: string; width: number; height: number; data: Buffer }): Promise<Asset>;
  remove(ownerId: string, projectId: string, name: string): Promise<void>;
  /** Bytes stored by this owner across all projects (quota). */
  totalBytes(ownerId: string): Promise<number>;
}

export const MAX_ASSETS_PER_PROJECT = 60;

/**
 * Whether one more photo fits. The byte limit comes from the owner's plan (`storageBytes`);
 * photos already stored are never removed, only new uploads over the limit are refused.
 */
export function photoQuota(q: { count: number; usedBytes: number; newBytes: number; limitBytes: number }): "ok" | "too_many_photos" | "storage_full" {
  if (q.count >= MAX_ASSETS_PER_PROJECT) return "too_many_photos";
  if (q.usedBytes + q.newBytes > q.limitBytes) return "storage_full";
  return "ok";
}

/** A photo's copies, or null when they can't be made (then the photo itself stands in for them). */
const sizesOf = (data: Buffer): Promise<PhotoSizes | null> => photoSizes(data).catch(() => null);

/**
 * A photo and its two copies as site files. The site's pictures always point at all three
 * (templates/site Picture), so a copy that is missing is written as the photo itself.
 */
export function photoFiles(name: string, data: Buffer, sizes: PhotoSizes | null) {
  return [
    { path: `public/images/${name}`, data },
    { path: `public/images/${sizedName(name, 480)}`, data: sizes?.w480 ?? data },
    { path: `public/images/${sizedName(name, 800)}`, data: sizes?.w800 ?? data },
  ];
}

const toAsset = (a: Asset): Asset => ({ id: a.id, projectId: a.projectId, name: a.name, mime: a.mime, width: a.width, height: a.height, size: a.size, createdAt: a.createdAt });

export class MemoryAssetStore implements AssetStore {
  private items: (Asset & { ownerId: string; data: Buffer; sizes: PhotoSizes | null })[] = [];
  async list(ownerId: string, projectId: string) {
    return this.items.filter((a) => a.ownerId === ownerId && a.projectId === projectId).map(toAsset);
  }
  async get(ownerId: string, projectId: string, name: string) {
    const a = this.items.find((x) => x.ownerId === ownerId && x.projectId === projectId && x.name === name);
    return a ? { ...toAsset(a), data: a.data } : null;
  }
  async files(ownerId: string, projectId: string) {
    return this.items.filter((a) => a.ownerId === ownerId && a.projectId === projectId).flatMap((a) => photoFiles(a.name, a.data, a.sizes));
  }
  async add(ownerId: string, projectId: string, a: { name: string; mime: string; width: number; height: number; data: Buffer }) {
    const item = { ...a, id: randomUUID(), ownerId, projectId, size: a.data.length, sizes: await sizesOf(a.data), createdAt: new Date() };
    this.items.push(item);
    return toAsset(item);
  }
  async totalBytes(ownerId: string) {
    return this.items.filter((a) => a.ownerId === ownerId).reduce((n, a) => n + a.size, 0);
  }
  async remove(ownerId: string, projectId: string, name: string) {
    this.items = this.items.filter((a) => !(a.ownerId === ownerId && a.projectId === projectId && a.name === name));
  }
}

const listCols = {
  id: projectAssets.id,
  projectId: projectAssets.projectId,
  name: projectAssets.name,
  mime: projectAssets.mime,
  width: projectAssets.width,
  height: projectAssets.height,
  size: projectAssets.size,
  createdAt: projectAssets.createdAt,
};

export class DbAssetStore implements AssetStore {
  constructor(private db: Database) {}
  private where(ownerId: string, projectId: string) {
    return and(eq(projectAssets.ownerId, ownerId), eq(projectAssets.projectId, projectId));
  }
  async list(ownerId: string, projectId: string) {
    return this.db.select(listCols).from(projectAssets).where(this.where(ownerId, projectId)).orderBy(asc(projectAssets.createdAt));
  }
  async get(ownerId: string, projectId: string, name: string) {
    const [row] = await this.db.select({ ...listCols, data: projectAssets.data }).from(projectAssets).where(and(this.where(ownerId, projectId), eq(projectAssets.name, name))).limit(1);
    return row ?? null;
  }
  async files(ownerId: string, projectId: string) {
    const rows = await this.db
      .select({ id: projectAssets.id, name: projectAssets.name, data: projectAssets.data, data480: projectAssets.data480, data800: projectAssets.data800 })
      .from(projectAssets)
      .where(this.where(ownerId, projectId));
    // Photos from before the copies existed: made once now (four at a time) and kept.
    const one = async (r: (typeof rows)[number]) => {
      let sizes: PhotoSizes | null = r.data480 && r.data800 ? { w480: r.data480, w800: r.data800 } : null;
      if (!sizes) {
        sizes = await sizesOf(r.data);
        if (sizes) await this.db.update(projectAssets).set({ data480: sizes.w480, data800: sizes.w800 }).where(and(this.where(ownerId, projectId), eq(projectAssets.id, r.id)));
      }
      return photoFiles(r.name, r.data, sizes);
    };
    const out: { path: string; data: Buffer }[] = [];
    for (let i = 0; i < rows.length; i += 4) out.push(...(await Promise.all(rows.slice(i, i + 4).map(one))).flat());
    return out;
  }
  async add(ownerId: string, projectId: string, a: { name: string; mime: string; width: number; height: number; data: Buffer }) {
    const sizes = await sizesOf(a.data);
    const [row] = await this.db
      .insert(projectAssets)
      .values({ ...a, ownerId, projectId, size: a.data.length, data480: sizes?.w480 ?? null, data800: sizes?.w800 ?? null })
      .returning(listCols);
    return row!;
  }
  async totalBytes(ownerId: string) {
    const [row] = await this.db.select({ n: sql<number>`coalesce(sum(${projectAssets.size}), 0)::bigint` }).from(projectAssets).where(eq(projectAssets.ownerId, ownerId));
    return Number(row?.n ?? 0);
  }
  async remove(ownerId: string, projectId: string, name: string) {
    await this.db.delete(projectAssets).where(and(this.where(ownerId, projectId), eq(projectAssets.name, name)));
  }
}
