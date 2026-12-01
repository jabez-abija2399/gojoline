import type { Lang } from "./types";

/*
 * Locked: the reviews section's own words. Put on the section by the prerender (src/site.ts), and
 * each page's data carries only its own language's (src/entry-server.tsx), so they never ship in
 * the page script.
 */
export const REVIEW_WORDS = {
  en: {
    write: "Write a review",
    none: "No reviews yet. Be the first to write one.",
    average: "{avg} out of 5",
    ratings: "Average of {n} ratings",
    stars: "{n} out of 5 stars",
    outOf: "{n}/5",
    reply: "Reply from {business}",
    all: "Show all {n} reviews",
    loading: "Loading…",
    trust: "Reviews are from customers; {business} chooses which ones show here.",
    averageNote: "The average counts every rating customers gave, including reviews not shown.",
  },
  am: {
    write: "ግምገማ ይጻፉ",
    none: "እስካሁን ግምገማ የለም። የመጀመሪያው ይሁኑ።",
    average: "{avg} ከ5",
    ratings: "የ{n} ደረጃዎች አማካይ",
    stars: "{n} ከ5 ኮከቦች",
    outOf: "{n}/5",
    reply: "የ{business} ምላሽ",
    all: "ሁሉንም {n} ግምገማዎች አሳይ",
    loading: "በመጫን ላይ…",
    trust: "ግምገማዎቹ ከደንበኞች የመጡ ናቸው፤ እዚህ የሚታዩትን {business} ይመርጣል።",
    averageNote: "አማካዩ ደንበኞች የሰጡትን ደረጃ ሁሉ ይቆጥራል፤ ያልታዩ ግምገማዎችንም ጨምሮ።",
  },
} satisfies Record<Lang, Record<string, string>>;

export type ReviewWords = (typeof REVIEW_WORDS)["en"];
