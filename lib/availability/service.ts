import type { ProjectStore } from "@/lib/projects/types";
import type { SiteStore } from "@/lib/sites/types";
import type { Price, Text } from "@/templates/site/src/lib/types";
import { siteCatalog, type CatalogItem } from "./catalog";
import type { AvailabilityStore } from "./store";

export interface AvailabilityDeps {
  store: AvailabilityStore;
  sites: Pick<SiteStore, "getByProject">;
  projects: Pick<ProjectStore, "versionFile">;
}

export interface OwnerItem {
  key: string;
  name: Text;
  price: Price;
  section: Text;
  category?: Text;
  soldOut: boolean;
}

/** `live` is false for a site that isn't published (nothing to mark yet). */
export interface OwnerAvailability {
  live: boolean;
  /** The published version the items come from (the bot checks it before switching by number). */
  version?: number;
  items: OwnerItem[];
}

/** Published versions never change, so their catalog is kept (per server, a few hundred sites). */
const catalogs = new Map<string, CatalogItem[]>();
const MAX_CACHED = 500;

/** The live site's priced items: from the version that is published, not the newest draft. Owner-scoped. */
export async function liveCatalog(deps: Omit<AvailabilityDeps, "store">, ownerId: string, projectId: string): Promise<{ live: false } | { live: true; version: number; items: CatalogItem[] }> {
  const site = await deps.sites.getByProject(ownerId, projectId);
  if (!site || site.status !== "published" || site.publishedVersion == null) return { live: false };
  const version = site.publishedVersion;
  const id = `${projectId}:${version}`;
  let items = catalogs.get(id);
  if (!items) {
    const json = await deps.projects.versionFile(ownerId, projectId, version, "src/site.json");
    items = siteCatalog(json);
    if (json !== null) {
      while (catalogs.size >= MAX_CACHED) catalogs.delete(catalogs.keys().next().value!);
      catalogs.set(id, items);
    }
  }
  return { live: true, version, items };
}

/** The live site's priced items with what the owner has marked sold out. */
export async function ownerAvailability(deps: AvailabilityDeps, ownerId: string, projectId: string): Promise<OwnerAvailability> {
  const [catalog, soldOut] = await Promise.all([liveCatalog(deps, ownerId, projectId), deps.store.soldOut(ownerId, projectId)]);
  if (!catalog.live) return { live: false, items: [] };
  const out = new Set(soldOut);
  return { live: true, version: catalog.version, items: catalog.items.map((i) => ({ ...i, soldOut: out.has(i.key) })) };
}

export type SetResult = { ok: true; item: OwnerItem } | { ok: false; error: "not_live" | "unknown_item" | "full" };

/** Marks one item of the live site sold out or back on sale. Only items the live site has. */
export async function setItemSoldOut(deps: AvailabilityDeps, ownerId: string, projectId: string, key: string, soldOut: boolean): Promise<SetResult> {
  const catalog = await liveCatalog(deps, ownerId, projectId);
  if (!catalog.live) return { ok: false, error: "not_live" };
  const item = catalog.items.find((i) => i.key === key);
  if (!item) return { ok: false, error: "unknown_item" };
  if ((await deps.store.set(ownerId, projectId, key, soldOut)) === "full") return { ok: false, error: "full" };
  return { ok: true, item: { ...item, soldOut } };
}

/** Names of the live site's items by key (to show the owner which items an order named). */
export async function itemNames(deps: Omit<AvailabilityDeps, "store">, ownerId: string, projectId: string): Promise<Map<string, Text>> {
  const catalog = await liveCatalog(deps, ownerId, projectId);
  return new Map(catalog.live ? catalog.items.map((i) => [i.key, i.name]) : []);
}

/** After a publish: marks for items the new version no longer has are dropped. Never fails a publish. */
export async function keepPublishedItems(store: AvailabilityStore, ownerId: string, projectId: string, siteJson: string | undefined): Promise<void> {
  await store.keepOnly(ownerId, projectId, siteCatalog(siteJson).map((i) => i.key));
}
