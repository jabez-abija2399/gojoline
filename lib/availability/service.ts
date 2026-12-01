import type { ProjectStore } from "@/lib/projects/types";
import type { SiteStore } from "@/lib/sites/types";
import type { Price, Text } from "@/templates/site/src/lib/types";
import { siteCatalog } from "./catalog";
import type { AvailabilityStore } from "./store";

export interface AvailabilityDeps {
  store: AvailabilityStore;
  sites: Pick<SiteStore, "getByProject">;
  projects: Pick<ProjectStore, "getVersion">;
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
  items: OwnerItem[];
}

/**
 * The live site's priced items (from the version that is published, not the newest draft) with
 * what the owner has marked sold out. Every read is scoped to this owner.
 */
export async function ownerAvailability(deps: AvailabilityDeps, ownerId: string, projectId: string): Promise<OwnerAvailability> {
  const site = await deps.sites.getByProject(ownerId, projectId);
  if (!site || site.status !== "published" || site.publishedVersion == null) return { live: false, items: [] };
  const [version, soldOut] = await Promise.all([deps.projects.getVersion(ownerId, projectId, site.publishedVersion), deps.store.soldOut(ownerId, projectId)]);
  const out = new Set(soldOut);
  return { live: true, items: siteCatalog(version?.files["src/site.json"]).map((i) => ({ ...i, soldOut: out.has(i.key) })) };
}

export type SetResult = { ok: true; item: OwnerItem } | { ok: false; error: "not_live" | "unknown_item" | "full" };

/** Marks one item of the live site sold out or back in stock. Only items the live site has. */
export async function setItemSoldOut(deps: AvailabilityDeps, ownerId: string, projectId: string, key: string, soldOut: boolean): Promise<SetResult> {
  const now = await ownerAvailability(deps, ownerId, projectId);
  if (!now.live) return { ok: false, error: "not_live" };
  const item = now.items.find((i) => i.key === key);
  if (!item) return { ok: false, error: "unknown_item" };
  if ((await deps.store.set(ownerId, projectId, key, soldOut)) === "full") return { ok: false, error: "full" };
  return { ok: true, item: { ...item, soldOut } };
}

/** After a publish: marks for items the new version no longer has are dropped. Never fails a publish. */
export async function keepPublishedItems(store: AvailabilityStore, ownerId: string, projectId: string, siteJson: string | undefined): Promise<void> {
  await store.keepOnly(ownerId, projectId, siteCatalog(siteJson).map((i) => i.key));
}
