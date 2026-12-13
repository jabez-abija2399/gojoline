import { describe, expect, it } from "vitest";
import { homeSites } from "./home-sites";
import type { ShowcaseEntry } from "./showcase";

const entry = (i: number, over: Partial<ShowcaseEntry> = {}): ShowcaseEntry => ({
  siteId: `s${i}`,
  ownerId: `o${i}`,
  name: `Site ${i}`,
  place: "Bole, Addis Ababa",
  onHome: true,
  homeSince: `2026-12-${String(10 + (i % 20)).padStart(2, "0")}T00:00:00.000Z`,
  ownPhoto: true,
  locale: "en",
  url: `https://site-${i}.example`,
  templateId: "cafe",
  thumb: { key: String(i).padStart(32, "0"), width: 640, height: 400 },
  publishedAt: null,
  ...over,
});
const ids = (list: ShowcaseEntry[]) => list.map((e) => e.siteId);

describe("home page real sites", () => {
  it("shows none until three owners agreed to the home page, each with their own photo", () => {
    expect(homeSites([entry(1), entry(2)])).toEqual([]);
    expect(homeSites([entry(1), entry(2), entry(3, { onHome: false })])).toEqual([]);
    expect(homeSites([entry(1), entry(2), entry(3, { thumb: null })])).toEqual([]);
    // A library sample photo is what the examples show: never as a real business.
    expect(homeSites([entry(1), entry(2), entry(3, { ownPhoto: false })])).toEqual([]);
    expect(homeSites([entry(1), entry(2), entry(3, { url: "" })])).toEqual([]);
    expect(ids(homeSites([entry(1), entry(2), entry(3)]))).toEqual(["s3", "s2", "s1"]);
  });

  it("one card per owner: three sites of one owner are one card", () => {
    expect(homeSites([entry(1), entry(2, { ownerId: "o1" }), entry(3, { ownerId: "o1" })])).toEqual([]);
    // o1's newest agreement (s3) stands for them; s1 is left out.
    expect(ids(homeSites([entry(1), entry(2), entry(3, { ownerId: "o1" }), entry(4)]))).toEqual(["s4", "s3", "s2"]);
  });

  it("newest agreement first, so a republish doesn't move a site up; exactly 3 or 6", () => {
    // The list comes newest-published first; s0 was republished today but agreed first.
    const list = Array.from({ length: 10 }, (_, i) => entry(i));
    expect(ids(homeSites(list))).toEqual(["s9", "s8", "s7", "s6", "s5", "s4"]);
    expect(homeSites(list.slice(0, 5))).toHaveLength(3);
    expect(homeSites(list.slice(0, 6))).toHaveLength(6);
  });
});
