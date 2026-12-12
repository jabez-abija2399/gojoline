import type { Lang, PayWay, Site } from "./types";

/** In the order the line shows them: phone money first, then banks, then at the counter. */
export const PAY_WAYS: [PayWay, ...PayWay[]] = ["telebirr", "cbe", "awash", "dashen", "abyssinia", "bank", "cash", "card"];

/** Short names, in PAY_WAYS order. */
const NAMES: Record<Lang, string[]> = {
  en: "Telebirr|CBE|Awash Bank|Dashen Bank|Bank of Abyssinia|Bank transfer|Cash|Card".split("|"),
  am: "ቴሌብር|ንግድ ባንክ|አዋሽ ባንክ|ዳሽን ባንክ|አቢሲኒያ ባንክ|የባንክ ዝውውር|ጥሬ ገንዘብ|ካርድ".split("|"),
};

/** The ways the site's `pay` sections take (another bank counts as a bank transfer). */
export function payKinds(site: Site): PayWay[] {
  // A page's browser data carries them, since other pages' sections aren't sent (lib/page-data.ts).
  if (site.payKinds) return site.payKinds;
  const has = new Set<string>();
  for (const p of site.pages) for (const s of p.sections) if (s.type === "pay") for (const m of s.methods) has.add(m.kind === "other" ? "bank" : m.kind);
  return PAY_WAYS.filter((w) => has.has(w));
}

/**
 * "Telebirr · CBE · Cash": only what the owner set (`business.payWith`) and the accounts of a
 * `pay` section; empty when there is neither, so nothing is ever claimed.
 */
export function payLine(site: Site, lang: Lang): string {
  const own = site.business.payWith;
  const has = new Set<string>([...(Array.isArray(own) ? own : []), ...payKinds(site)]);
  // A no-break space before each dot, so a wrapped line never starts with one.
  return PAY_WAYS.flatMap((w, i) => (has.has(w) ? [NAMES[lang][i]] : [])).join(" · ");
}
