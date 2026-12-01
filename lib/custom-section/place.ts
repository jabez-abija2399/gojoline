import type { Lang } from "@/templates/site/src/lib/types";

/** The parts of site.json placing a section needs (the template schema checks the rest at build). */
interface SiteDoc {
  languages?: unknown;
  ordering?: { enabled?: unknown };
  theme?: { style?: unknown };
  pages?: { path?: unknown; sections?: { type?: unknown; id?: unknown }[] }[];
}

export type Parsed = { ok: true; site: SiteDoc } | { ok: false; reason: string };

export function parseSite(json: string): Parsed {
  try {
    const site = JSON.parse(json) as SiteDoc;
    if (!site || typeof site !== "object" || !Array.isArray(site.pages)) return { ok: false, reason: "src/site.json has no pages" };
    return { ok: true, site };
  } catch {
    return { ok: false, reason: "src/site.json is not valid JSON; fix it first" };
  }
}

export function siteLanguages(site: SiteDoc): Lang[] {
  const langs = Array.isArray(site.languages) ? site.languages.filter((l): l is Lang => l === "en" || l === "am") : [];
  return langs.length ? langs : ["en"];
}

/** Where a custom section with this id is, if the site has it. */
export function findCustom(site: SiteDoc, id: string): { page: number; index: number } | null {
  for (const [page, p] of (site.pages ?? []).entries()) {
    const index = (p.sections ?? []).findIndex((s) => s.type === "custom" && s.id === id);
    if (index !== -1) return { page, index };
  }
  return null;
}

export function customCount(site: SiteDoc): number {
  return (site.pages ?? []).reduce((n, p) => n + (p.sections ?? []).filter((s) => s.type === "custom").length, 0);
}

/** Form section ids on the site (custom code links to them with formHref). */
export function formIds(site: SiteDoc): string[] {
  return (site.pages ?? []).flatMap((p) => (p.sections ?? []).flatMap((s) => (s.type === "form" && typeof s.id === "string" ? [s.id] : [])));
}

/** Sections that close a page: a new section goes before them unless a position is given. */
const CLOSING = new Set(["cta", "contact", "map", "form"]);

/**
 * site.json with `section` in place: where the custom section `id` already is, else on `page` at
 * `position` (default: before the page's closing sections).
 */
export function placeSection(json: string, section: Record<string, unknown>, at: { id: string; page: string; position?: number }): { ok: true; json: string } | { ok: false; reason: string } {
  const parsed = parseSite(json);
  if (!parsed.ok) return parsed;
  const site = parsed.site;
  const found = findCustom(site, at.id);
  if (found) {
    site.pages![found.page]!.sections![found.index] = section;
    return { ok: true, json: JSON.stringify(site, null, 2) };
  }
  const page = site.pages!.find((p) => p.path === at.page);
  if (!page) return { ok: false, reason: `The site has no page "${at.page}"` };
  const sections = (page.sections ??= []);
  let index = sections.length;
  while (index > 1 && CLOSING.has(String(sections[index - 1]?.type))) index -= 1;
  if (at.position !== undefined) index = Math.max(0, Math.min(sections.length, at.position));
  sections.splice(index, 0, section);
  return { ok: true, json: JSON.stringify(site, null, 2) };
}
