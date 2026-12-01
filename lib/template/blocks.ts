import { siteSchema } from "@/templates/site/src/lib/schema";
import type { Section, Text } from "@/templates/site/src/lib/types";
import { BLOCKS, SECTION_TYPES, findBlock, sectionAnchor, sectionRegistry, type Block, type Words } from "@/templates/site/src/sections/registry";

/** The blocks an owner can add in one tap (templates/site/src/sections/registry.ts). */
export const BLOCK_IDS = BLOCKS.map((b) => b.id) as [string, ...string[]];
export const MAX_SECTIONS = 30;

/** Sections that close a page: a new block goes above them. */
const CLOSING = new Set<Section["type"]>(["contact", "cta", "map", "form"]);
/** Blocks that are themselves a page's close: they go at the end (above a closing call to action). */
const GOES_LAST = new Set(["contact", "map"]);

export type BlockCatalogue = {
  /** `type`: the section type it adds (the gallery marks blocks already on the chosen page). */
  blocks: { id: string; type: Section["type"]; category: Block["category"]; name: Words; purpose: Words }[];
  pages: { path: string; title: Text; nav?: Text; sections: { type: Section["type"]; label: Text }[] }[];
};

type SiteLike = { languages: ("en" | "am")[]; business: { address?: Text }; pages: { path: string; title: Text; nav?: Text; sections: Section[] }[] };

function parse(siteJson: string): SiteLike | null {
  try {
    const r = siteSchema.safeParse(JSON.parse(siteJson));
    return r.success ? (r.data as SiteLike) : null;
  } catch {
    return null;
  }
}

/** The section type a block adds. */
export function blockType(id: string): Section["type"] {
  return SECTION_TYPES.find((t) => sectionRegistry[t].meta.blocks.some((b) => b.id === id))!;
}

/** What the "Add a section" gallery shows: the blocks, and each page with the sections already on it. */
export function blockCatalogue(siteJson: string): BlockCatalogue | null {
  const site = parse(siteJson);
  if (!site) return null;
  const label = (s: Section): Text => {
    const h = "heading" in s ? s.heading : undefined;
    return h ?? sectionRegistry[s.type].meta.name;
  };
  return {
    blocks: BLOCKS.map((b) => ({ id: b.id, type: blockType(b.id), category: b.category, name: b.name, purpose: b.purpose })),
    pages: site.pages.map((p) => ({ path: p.path, title: p.title, ...(p.nav ? { nav: p.nav } : {}), sections: p.sections.map((s) => ({ type: s.type, label: label(s) })) })),
  };
}

/** Where a block goes when the owner doesn't say: above the page's closing sections (contact, call to action, map, form), below a top banner. */
export function suggestedPosition(sections: Section[], blockId: string): number {
  let at = sections.length;
  if (GOES_LAST.has(blockId)) {
    while (at > 0 && sections[at - 1]!.type === "cta") at--;
    return at;
  }
  while (at > 0 && CLOSING.has(sections[at - 1]!.type)) at--;
  return Math.max(at, sections[0]?.type === "hero" ? 1 : 0);
}

export type AddBlockResult =
  | { ok: true; siteJson: string; position: number }
  | { ok: false; error: "invalid_site" | "unknown_block" | "no_page" | "full" };

/**
 * The site with a block's starter section on one page (`position`: its index among the page's
 * sections; by default the suggested place). Starter text is in the site's languages and is all
 * [placeholders], so publishing waits until the owner fills them. Never two sections with one
 * anchor on a page: a second FAQ becomes "faq-2".
 */
export function addBlock(siteJson: string, input: { block: string; page: string; position?: number; today: string }): AddBlockResult {
  const block = findBlock(input.block);
  if (!block) return { ok: false, error: "unknown_block" };
  let raw: { pages: { path: string; sections: Section[] }[] } & Record<string, unknown>;
  try {
    raw = JSON.parse(siteJson);
  } catch {
    return { ok: false, error: "invalid_site" };
  }
  const site = parse(siteJson);
  if (!site) return { ok: false, error: "invalid_site" };
  const pageIndex = site.pages.findIndex((p) => p.path === input.page);
  if (pageIndex < 0) return { ok: false, error: "no_page" };
  // The owner's file as written (not the parsed copy), so nothing else in it changes.
  const sections = raw.pages[pageIndex]!.sections;
  if (sections.length >= MAX_SECTIONS) return { ok: false, error: "full" };

  const section = block.starter({ languages: site.languages, today: input.today, hasAddress: Boolean(site.business.address) });
  const taken = new Set(sections.map((s) => sectionAnchor(s)).filter(Boolean));
  const base = sectionAnchor(section);
  if (base && taken.has(base)) {
    let n = 2;
    while (taken.has(`${base}-${n}`)) n++;
    section.id = `${base}-${n}`;
  }
  const position = Math.min(Math.max(input.position ?? suggestedPosition(sections, block.id), 0), sections.length);
  const pages = raw.pages.map((p, i) => (i === pageIndex ? { ...p, sections: [...sections.slice(0, position), section, ...sections.slice(position)] } : p));
  const next = { ...raw, pages };
  if (!siteSchema.safeParse(next).success) return { ok: false, error: "invalid_site" };
  return { ok: true, siteJson: `${JSON.stringify(next, null, 2)}\n`, position };
}
