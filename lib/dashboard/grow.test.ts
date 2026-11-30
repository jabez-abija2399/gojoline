import { describe, expect, it } from "vitest";
import { GROW_STEPS, googleCheck, readyMessage, visitorGoal } from "./grow";

describe("get customers", () => {
  it("cheers towards the next visitor goal", () => {
    expect(visitorGoal(0)).toEqual({ goal: 10, share: 0 });
    expect(visitorGoal(7)).toEqual({ goal: 10, share: 0.7 });
    expect(visitorGoal(10).goal).toBe(50);
    expect(visitorGoal(1200).goal).toBe(2000);
  });

  it("writes a short message with the link last, in both languages", () => {
    const en = readyMessage("en", "Selam Coffee", "https://selam.afridea.et", true);
    expect(en).toContain("order straight on Telegram");
    expect(en.endsWith("https://selam.afridea.et")).toBe(true);
    expect(readyMessage("am", "ሰላም ቡና", "https://selam.afridea.et", false)).toContain("ሰላም ቡና አሁን የራሱ ድረ-ገጽ አለው");
  });

  it("checks Google for the site's own pages", () => {
    expect(googleCheck("https://selam.afridea.et/")).toBe("https://www.google.com/search?q=site%3Aselam.afridea.et");
  });

  it("has short step ids the store accepts", () => {
    for (const s of GROW_STEPS) expect(s).toMatch(/^[a-z]{2,20}$/);
  });
});
