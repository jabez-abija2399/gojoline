import { describe, expect, it } from "vitest";
import { costHint, guessSize } from "./cost-hint";
import { heuristicSize } from "@/lib/agent/size";

const sizeCredits = { small: 1, medium: 2, large: 4 };
const site = { hasSite: true, freeBuildLeft: true, sizeCredits };

describe("costHint", () => {
  it("says nothing for an empty box", () => {
    expect(costHint("   ", site)).toBeNull();
  });

  it("calls a first build free only while a free one is left this month", () => {
    expect(costHint("Redesign the whole site with five pages", { ...site, hasSite: false })).toEqual({ kind: "free" });
    // Used up: it will be charged, and the server asks first.
    expect(costHint("Selam Coffee", { ...site, hasSite: false, freeBuildLeft: false })).toEqual({ kind: "bigger" });
  });

  it("gives a small change its usual cost, from the admin's settings", () => {
    expect(costHint("Make the title bigger", site)).toEqual({ kind: "usual", n: 1 });
    expect(costHint("ርዕሱን ትልቅ አድርግ", { ...site, sizeCredits: { small: 2, medium: 3, large: 5 } })).toEqual({ kind: "usual", n: 2 });
  });

  it("promises no number for bigger requests, in English and Amharic", () => {
    expect(costHint("Add a new page for our menu", site)).toEqual({ kind: "bigger" });
    expect(costHint("አዲስ ገጽ ለምግብ ዝርዝራችን ጨምር", site)).toEqual({ kind: "bigger" });
    expect(costHint("Start over with a new design", site)).toEqual({ kind: "bigger" });
  });

  it("matches the server's word list, and treats very long messages as large without reading them", () => {
    for (const text of ["Change the phone number", "Add a gallery section", "Rebuild the site", "x".repeat(700)]) expect(guessSize(text)).toBe(heuristicSize(text));
    expect(guessSize("whole ".repeat(400))).toBe("large");
  });

  it("stays quick on a long message as the owner types", () => {
    const text = "whole entire redo ".repeat(83).slice(0, 1500);
    const started = performance.now();
    for (let i = 0; i < 20; i++) costHint(text, site);
    expect(performance.now() - started).toBeLessThan(100);
  });
});
