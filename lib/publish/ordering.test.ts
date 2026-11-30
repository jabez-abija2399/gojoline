import { describe, expect, it } from "vitest";
import { orderingRestricted } from "./ordering";

const site = (name: string, item: string, enabled = true) =>
  JSON.stringify({ name: { en: name }, ordering: { enabled }, pages: [{ path: "/", sections: [{ type: "menu", categories: [{ name: { en: "All" }, items: [{ name: { en: item }, price: { amountMinor: 1000, currency: "ETB" } }] }] }] }] });

describe("orderingRestricted", () => {
  it("stops a basket on a pharmacy or for medicines", () => {
    expect(orderingRestricted(site("Kidus Pharmacy", "Vitamin C"))).toBe(true);
    expect(orderingRestricted(site("Health Shop", "Amoxicillin capsules"))).toBe(true);
    expect(orderingRestricted(site("ቅዱስ ፋርማሲ", "ቫይታሚን"))).toBe(true);
  });

  it("leaves cafés, shops and sites without ordering alone", () => {
    expect(orderingRestricted(site("Selam Coffee", "Macchiato"))).toBe(false);
    expect(orderingRestricted(site("Kidus Pharmacy", "Vitamin C", false))).toBe(false);
    expect(orderingRestricted("not json")).toBe(false);
  });
});
