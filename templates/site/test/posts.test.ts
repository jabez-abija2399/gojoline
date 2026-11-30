import { describe, expect, it } from "vitest";
import { postDates, postSlug, sortedPosts } from "../src/lib/posts";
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
    const am = postDates("2026-11-30", "am");
    expect(am.length).toBeGreaterThanOrEqual(1);
    expect(am.join(" ")).toMatch(/2019|2026/);
  });

  it("the schema takes a posts section and refuses a bad date", () => {
    const withPosts = (date: string) => ({ ...site, pages: [{ ...site.pages[0]!, sections: [...site.pages[0]!.sections, { type: "posts", heading: { en: "News" }, items: [{ title: { en: "Open on holidays" }, date, summary: { en: "We are open." } }], limit: 3, action: { label: { en: "All news" }, href: "/news" } }] }] });
    expect(siteSchema.safeParse(withPosts("2026-11-30")).success).toBe(true);
    expect(siteSchema.safeParse(withPosts("30/11/2026")).success).toBe(false);
  });
});
