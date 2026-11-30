import type { Lang, Post } from "./types";

/** Newest first; the same date keeps the written order. */
export function sortedPosts(items: Post[]): Post[] {
  return items.map((p, i) => ({ p, i })).sort((a, b) => b.p.date.localeCompare(a.p.date) || a.i - b.i).map((x) => x.p);
}

/** A link of its own for each post ("#2026-11-30-new-menu"): the date and the first words of its title. */
export function postSlug(post: Post): string {
  const words = (post.title.en ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return `post-${post.date}${words ? `-${words}` : ""}`;
}

/** The date as people read it: "30 November 2026"; on Amharic pages also the Ethiopian date. */
export function postDates(date: string, lang: Lang): string[] {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return [date];
  const fmt = (locale: string) => {
    try {
      return new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(d).replace(/\s?(ERA\d|AM|ዓ\/ም|ዓ.ም.)$/u, "");
    } catch {
      return null;
    }
  };
  if (lang === "am") return [fmt("am-ET-u-ca-ethiopic"), fmt("am-ET")].filter((x): x is string => Boolean(x));
  return [fmt("en-GB") ?? date];
}
