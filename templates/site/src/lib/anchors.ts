/*
 * Locked: a section's id is its anchor on the page (#reviews). Two the same and links and screen
 * readers land on the wrong one, so the site schema refuses it, and Gojoline checks it before a
 * publish (with a message the owner and the AI can act on).
 */

/** The id a section takes on the page when it has none of its own. */
export const DEFAULT_ANCHORS: Partial<Record<string, string>> = { reviews: "reviews", testimonials: "testimonials" };

export interface AnchorClash {
  page: string;
  /** The anchor both sections have. */
  id: string;
  /** The two sections' types, in page order. */
  types: [string, string];
  pageIndex: number;
}

type Sections = { path: string; sections: { type: string; id?: unknown }[] }[];

/** Every place two sections on one page share an anchor. */
export function anchorClashes(pages: Sections): AnchorClash[] {
  const out: AnchorClash[] = [];
  pages.forEach((p, pageIndex) => {
    const seen = new Map<string, string>();
    for (const sec of p.sections ?? []) {
      const anchor = typeof sec.id === "string" ? sec.id : DEFAULT_ANCHORS[sec.type];
      if (!anchor) continue;
      const other = seen.get(anchor);
      if (other) out.push({ page: p.path, id: anchor, types: [other, sec.type], pageIndex });
      else seen.set(anchor, sec.type);
    }
  });
  return out;
}

/** What the AI is told (the site schema's message). */
export const anchorClashMessage = (c: AnchorClash) =>
  `Two sections on the page ${c.page} are both called “${c.id}” (the ${c.types[0]} and the ${c.types[1]} section): rename one by giving it another "id"${DEFAULT_ANCHORS[c.types[1]] === c.id ? ` (a ${c.types[1]} section without an id takes "${c.id}")` : ""}`;

/** The first clash in a site.json, or null (also null when it can't be read: other checks report that). */
export function firstAnchorClash(siteJson: string | undefined): AnchorClash | null {
  try {
    const site = JSON.parse(siteJson ?? "") as { pages?: Sections };
    return Array.isArray(site.pages) ? (anchorClashes(site.pages)[0] ?? null) : null;
  } catch {
    return null;
  }
}
