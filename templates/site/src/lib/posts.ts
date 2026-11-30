import type { Lang, Post, Site } from "./types";

/** Only pages with posts load these words (the posts code is left out of other sites). */
export const READ_MORE: Record<Lang, string> = { en: "Read more", am: "ሙሉውን ያንብቡ" };

/** Newest first; the same date keeps the written order. */
export function sortedPosts(items: Post[]): Post[] {
  return items.map((p, i) => ({ p, i })).sort((a, b) => b.p.date.localeCompare(a.p.date) || a.i - b.i).map((x) => x.p);
}

/** A link of its own for each post ("#post-2026-11-30-new-menu"): the date and the first words of its English title. */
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

/** Slugs for a list, each unique: a second post with the same date and title (or an Amharic-only one) gets "-2", "-3". */
export function postSlugs(posts: Post[]): string[] {
  const used = new Map<string, number>();
  return posts.map((post) => {
    const base = postSlug(post);
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}

const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const AM_MONTHS = ["ጃንዩወሪ", "ፌብሩወሪ", "ማርች", "ኤፕሪል", "ሜይ", "ጁን", "ጁላይ", "ኦገስት", "ሴፕቴምበር", "ኦክቶበር", "ኖቬምበር", "ዲሴምበር"];
const ET_MONTHS = ["መስከረም", "ጥቅምት", "ኅዳር", "ታኅሣሥ", "ጥር", "የካቲት", "መጋቢት", "ሚያዝያ", "ግንቦት", "ሰኔ", "ሐምሌ", "ነሐሴ", "ጳጉሜ"];

/** The Ethiopian date (year, month 1-13, day) of a Gregorian one, through the Julian day number. */
export function ethiopianDate(year: number, month: number, day: number): { year: number; month: number; day: number } {
  const jdn = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000) + 2_440_588;
  const EPOCH = 1_723_856;
  const r = (((jdn - EPOCH) % 1461) + 1461) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  return {
    year: 4 * Math.floor((jdn - EPOCH) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460),
    month: Math.floor(n / 30) + 1,
    day: (n % 30) + 1,
  };
}

/**
 * The date as people read it, the same on every computer: "30 November 2026"; on Amharic pages the
 * Ethiopian date first, then the Gregorian one ("ኅዳር 21 ቀን 2019 ዓ.ም. · ኖቬምበር 30, 2026").
 */
export function postDates(date: string, lang: Lang): string[] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const y = Number(m?.[1]);
  const mo = Number(m?.[2]);
  const d = Number(m?.[3]);
  if (!m || mo < 1 || mo > 12 || d < 1 || d > 31) return [date];
  if (lang !== "am") return [`${d} ${EN_MONTHS[mo - 1]} ${y}`];
  const et = ethiopianDate(y, mo, d);
  return [`${ET_MONTHS[et.month - 1]} ${et.day} ቀን ${et.year} ዓ.ም.`, `${AM_MONTHS[mo - 1]} ${d}, ${y}`];
}

/**
 * Fills each posts section that shows another page's posts (`from`) with that page's newest ones,
 * so the home teaser and the news page never disagree and each post is written once.
 */
export function sharePosts(site: Site): Site {
  const sourceOf = (path: string): Post[] | undefined => {
    const page = site.pages.find((p) => p.path === path);
    for (const s of page?.sections ?? []) if (s.type === "posts" && s.items) return s.items;
    return undefined;
  };
  if (!site.pages.some((p) => p.sections.some((s) => s.type === "posts" && s.from))) return site;
  return {
    ...site,
    pages: site.pages.map((p) => ({
      ...p,
      sections: p.sections.map((s) => (s.type === "posts" && s.from && !s.items ? { ...s, items: sortedPosts(sourceOf(s.from) ?? []).slice(0, s.limit ?? 3) } : s)),
    })),
  };
}
