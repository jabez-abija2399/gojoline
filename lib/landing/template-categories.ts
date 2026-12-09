import type { PresetId } from "@/lib/template/presets";

/**
 * The twelve the gallery shows first, before "Show all": the everyday Ethiopian trades, in this
 * order. Twelve cards stay light on a slow phone; a search, category or filter reaches all of them.
 */
export const COMMON_TEMPLATES = ["cafe", "hotel", "clinic", "shop", "salon", "school", "bakery", "pharmacy", "garage", "events", "worship", "mosque"] as const satisfies readonly PresetId[];

/** Plain groups of business, in the order the gallery shows them (labels: landing.gallery.categories). */
export const TEMPLATE_CATEGORIES = ["food", "travel", "health", "shops", "education", "faith", "events", "business"] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export function isTemplateCategory(v: unknown): v is TemplateCategory {
  return typeof v === "string" && (TEMPLATE_CATEGORIES as readonly string[]).includes(v);
}
