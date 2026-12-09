import { describe, expect, it } from "vitest";
import { priceToday, type LaunchOffer } from "./offer-math";

const now = new Date("2026-12-09T09:00:00Z");
const offer: LaunchOffer = { active: true, percent: 20, products: ["starter_month", "business_month"], until: "2026-12-31" };

describe("priceToday (the home page and /pricing name the same price)", () => {
  it("is the offer's price while the offer applies to the product", () => {
    // 499 Birr less 20% = 399.20 → 399, as the pricing cards show it.
    expect(priceToday(offer, "starter_month", 49_900, now)).toBe(39_900);
  });

  it("is the list price with no offer, an offer that is off or over, or another product", () => {
    expect(priceToday(null, "starter_month", 49_900, now)).toBe(49_900);
    expect(priceToday({ ...offer, active: false }, "starter_month", 49_900, now)).toBe(49_900);
    expect(priceToday({ ...offer, until: "2026-12-01" }, "starter_month", 49_900, now)).toBe(49_900);
    expect(priceToday(offer, "starter_year", 499_000, now)).toBe(499_000);
  });
});
