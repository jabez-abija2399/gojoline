/**
 * Two cafés on one street shouldn't get the same site. The guide maps each kind of business to a
 * default look; for a new site the AI also gets a few small changes from it, picked from the
 * project's id: the same project always gets the same ones, different projects spread evenly.
 */

export const SIGNATURES = ["tibeb", "mesob", "none"] as const;
export const COLOUR_LEANS = ["deep", "bright", "earthy", "cool"] as const;
export const ROW_CHOICES = ["first", "second"] as const;

export interface LookVariation {
  signature: (typeof SIGNATURES)[number];
  colours: (typeof COLOUR_LEANS)[number];
  rowChoice: (typeof ROW_CHOICES)[number];
}

/** FNV-1a: a small, stable hash (not for security). */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function lookVariation(projectId: string): LookVariation {
  const h = hash(projectId);
  // Independent parts of the hash for each choice.
  return {
    signature: SIGNATURES[h % 3]!,
    colours: COLOUR_LEANS[Math.floor(h / 3) % 4]!,
    rowChoice: ROW_CHOICES[Math.floor(h / 12) % 2]!,
  };
}

const LEAN: Record<LookVariation["colours"], string> = {
  deep: "deep, rich colours (forest, navy, oxblood, coffee)",
  bright: "a vivid but readable primary (3:1 on the background), with the brightest colour as theme.highlight",
  earthy: "earthy colours (terracotta, olive, clay; ochre as the highlight)",
  cool: "cool colours (teal, blue, deep sage)",
};

/** The block for a new site's first message. */
export function variationBlock(projectId: string): string {
  const v = lookVariation(projectId);
  const signature = v.signature === "none" ? "no `theme.signature`" : `\`theme.signature\` "${v.signature}"`;
  return `<look_variation>So this site doesn't look like another site of the same kind: ${signature}; ${LEAN[v.colours]}, within what suits this business; where the guide's row gives two equal choices (a style or a font), take the ${v.rowChoice}. Keep any colour the guide's row fixes. Drop any part that the guide leaves out for this kind of business or style, or that clashes with what the owner asked for or with their photos.</look_variation>\n\n`;
}
