import { describe, expect, it } from "vitest";
import { ethiopianDate, postDates, postSlug, postSlugs, sortedPosts } from "../src/lib/posts";
import { siteSchema } from "../src/lib/schema";
import { site } from "../src/site";

const post = (date: string, en: string) => ({ title: { en }, date, summary: { en: "s" } });

describe("posts", () => {
  it("lists newest first, keeping the written order on the same day", () => {
    const out = sortedPosts([post("2026-10-01", "Old"), post("2026-11-30", "New A"), post("2026-11-30", "New B")]);
    expect(out.map((p) => p.title.en)).toEqual(["New A", "New B", "Old"]);
  });

  it("gives each post a link of its own", () => {
    expect(postSlug(post("2026-11-30", "Our new menu is here!"))).toBe("post-2026-11-30-our-new-menu-is-here");
    expect(postSlug({ ...post("2026-11-30", ""), title: { am: "አዲስ ምናሌ" } })).toBe("post-2026-11-30");
  });

  it("shows the date as people read it, with the Ethiopian date on Amharic pages", () => {
    expect(postDates("2026-11-30", "en")).toEqual(["30 November 2026"]);
    expect(postDates("2026-11-30", "am")).toEqual(["ኅዳር 21 ቀን 2019 ዓ.ም.", "ኖቬምበር 30, 2026"]);
    expect(postDates("not a date", "en")).toEqual(["not a date"]);
  });

  it("converts to the Ethiopian calendar exactly (new year, Genna, Pagume, leap years)", () => {
    expect(ethiopianDate(2026, 9, 11)).toEqual({ year: 2019, month: 1, day: 1 });
    expect(ethiopianDate(2026, 12, 28)).toEqual({ year: 2019, month: 4, day: 19 });
    expect(ethiopianDate(2027, 1, 7)).toEqual({ year: 2019, month: 4, day: 29 });
    expect(ethiopianDate(2027, 9, 11)).toEqual({ year: 2019, month: 13, day: 6 });
    expect(ethiopianDate(2027, 9, 12)).toEqual({ year: 2020, month: 1, day: 1 });
    expect(ethiopianDate(2024, 9, 10)).toEqual({ year: 2016, month: 13, day: 5 });
    expect(ethiopianDate(2024, 9, 11)).toEqual({ year: 2017, month: 1, day: 1 });
  });

  it("keeps every post's link unique, Amharic-only titles included", () => {
    const am = (date: string) => ({ title: { am: "ዜና" }, date, summary: { am: "s" } });
    expect(postSlugs([am("2026-11-30"), am("2026-11-30"), post("2026-11-30", "A"), post("2026-11-30", "A")])).toEqual(["post-2026-11-30", "post-2026-11-30-2", "post-2026-11-30-a", "post-2026-11-30-a-2"]);
  });

  it("the schema takes a posts section and refuses a bad date", () => {
    const withPosts = (date: string) => ({ ...site, pages: [{ ...site.pages[0]!, sections: [...site.pages[0]!.sections, { type: "posts", heading: { en: "News" }, items: [{ title: { en: "Open on holidays" }, date, summary: { en: "We are open." } }], limit: 3, action: { label: { en: "All news" }, href: "/news" } }] }] });
    expect(siteSchema.safeParse(withPosts("2026-11-30")).success).toBe(true);
    expect(siteSchema.safeParse(withPosts("30/11/2026")).success).toBe(false);
  });
});

describe("pay section", () => {
  const withPay = (account: string) => ({ ...site, pages: [{ ...site.pages[0]!, sections: [...site.pages[0]!.sections, { type: "pay", heading: { en: "How to pay" }, methods: [{ kind: "telebirr", account, holder: { en: "Selam Coffee" } }] }] }] });
  it("takes real numbers or a placeholder, nothing else", () => {
    expect(siteSchema.safeParse(withPay("0911 223 344")).success).toBe(true);
    expect(siteSchema.safeParse(withPay("1000123456789")).success).toBe(true);
    expect(siteSchema.safeParse(withPay("[account number]")).success).toBe(true);
    expect(siteSchema.safeParse(withPay("javascript:alert(1)")).success).toBe(false);
  });
});

describe("posts shared from another page", () => {
  const news = [
    { title: { en: "Old" }, date: "2026-10-01", summary: { en: "s" } },
    { title: { en: "Newest" }, date: "2026-11-30", summary: { en: "s" } },
    { title: { en: "Middle" }, date: "2026-11-02", summary: { en: "s" } },
  ];
  const shared = (from = "/news", items?: object[]) => ({
    ...site,
    pages: [
      { ...site.pages[0]!, sections: [...site.pages[0]!.sections, { type: "posts", heading: { en: "News" }, ...(items ? { items } : { from }), limit: 2, action: { label: { en: "All news" }, href: "/news" } }] },
      { path: "/news", title: { en: "News" }, sections: [{ type: "posts", heading: { en: "News" }, items: news }] },
    ],
  });
  it("the home teaser shows the news page's newest posts, written once", async () => {
    const { sharePosts } = await import("../src/lib/posts");
    expect(siteSchema.safeParse(shared()).success).toBe(true);
    const out = sharePosts(shared() as never);
    const teaser = out.pages[0]!.sections.at(-1) as { items: { title: { en: string } }[] };
    expect(teaser.items.map((i) => i.title.en)).toEqual(["Newest", "Middle"]);
  });
  it("refuses a missing source, or items and from together", () => {
    expect(siteSchema.safeParse(shared("/nope")).success).toBe(false);
    const both = shared();
    (both.pages[0]!.sections.at(-1) as Record<string, unknown>).items = news;
    expect(siteSchema.safeParse(both).success).toBe(false);
  });
});
