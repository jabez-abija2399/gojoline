import { catalogItems, type CatalogItem } from "@/templates/site/src/lib/items";
import type { Site } from "@/templates/site/src/lib/types";

export type { CatalogItem };

/**
 * The priced items of a site.json, each with its stable key (the same keys the published pages
 * carry). Content that doesn't look like a site gives an empty list, never an error.
 */
export function siteCatalog(siteJson: string | null | undefined): CatalogItem[] {
  if (!siteJson) return [];
  try {
    const site = JSON.parse(siteJson) as Site;
    if (!site || !Array.isArray(site.pages)) return [];
    return catalogItems({ ...site, pages: site.pages.filter((p) => p && Array.isArray(p.sections)) });
  } catch {
    return [];
  }
}
