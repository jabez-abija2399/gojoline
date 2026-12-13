import type { ShowcaseEntry } from "./showcase";

/** Fewer real sites than this and the home page shows none: a strip of one or two reads as thin, not as proof. */
export const HOME_MIN = 3;
export const HOME_MAX = 6;

/**
 * The real sites for the home page's "Made with Gojoline" (2026-12-12): only owners who agreed to
 * the wording that names the home page, only cards with the owner's own photo (never a library
 * sample, which the examples above also show), one per owner, newest agreement first (a republish
 * never moves a site up). Exactly 3 or 6, so no row is half empty; none at all until there are
 * 3: never padded with examples.
 */
export function homeSites(entries: readonly ShowcaseEntry[]): ShowcaseEntry[] {
  const owners = new Set<string>();
  const real = entries
    .filter((e) => e.onHome && e.ownPhoto && e.thumb !== null && e.url !== "")
    .toSorted((a, b) => (b.homeSince ?? "").localeCompare(a.homeSince ?? ""))
    .filter((e) => !owners.has(e.ownerId) && !!owners.add(e.ownerId));
  return real.length >= HOME_MAX ? real.slice(0, HOME_MAX) : real.length >= HOME_MIN ? real.slice(0, HOME_MIN) : [];
}

/** The language of a card's name and place: the site's own, or for older cards a guess from the script. */
export function entryLang(e: Pick<ShowcaseEntry, "locale" | "name">): "en" | "am" {
  return e.locale ?? (/\p{Script=Ethiopic}/u.test(e.name) ? "am" : "en");
}
