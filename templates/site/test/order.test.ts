import { describe, expect, it } from "vitest";
import { parseSavedOrder, formatTotals, itemCount, lineKey, orderingOn, orderReducer, totals, type OrderLine } from "../src/lib/order";
import { orderLinks, orderMessage } from "../src/lib/order-message";
import { siteSchema } from "../src/lib/schema";
import { site } from "../src/site";

const macchiato = { key: lineKey("Macchiato", { amountMinor: 4500, currency: "ETB" }), name: "Macchiato", price: { amountMinor: 4500, currency: "ETB" as const } };
const breakfast = { key: lineKey("Breakfast", { amountMinor: 15000, currency: "ETB" }), name: "Breakfast", price: { amountMinor: 15000, currency: "ETB" as const } };

describe("basket", () => {
  it("adds, raises, lowers and removes", () => {
    let lines: OrderLine[] = [];
    lines = orderReducer(lines, { type: "add", line: macchiato });
    lines = orderReducer(lines, { type: "add", line: macchiato });
    lines = orderReducer(lines, { type: "add", line: breakfast });
    expect(itemCount(lines)).toBe(3);
    expect(totals(lines)).toEqual([{ currency: "ETB", amountMinor: 24000 }]);
    lines = orderReducer(lines, { type: "set", key: macchiato.key, qty: 0 });
    expect(lines.map((l) => l.name)).toEqual(["Breakfast"]);
    expect(orderReducer(lines, { type: "set", key: breakfast.key, qty: 500 })[0]!.qty).toBe(99);
    expect(orderReducer(lines, { type: "clear" })).toEqual([]);
  });

  it("keeps money in whole minor units and separate currencies apart", () => {
    const tour = { key: "t", name: "Tour", price: { amountMinor: 12050, currency: "USD" as const } };
    const lines = [{ ...macchiato, qty: 3 }, { ...tour, qty: 2 }];
    expect(totals(lines)).toEqual([
      { currency: "ETB", amountMinor: 13500 },
      { currency: "USD", amountMinor: 24100 },
    ]);
    expect(formatTotals(lines, "en")).toBe("135 Birr + $241");
  });
});

describe("order message", () => {
  const lines = [{ ...macchiato, qty: 2 }, { ...breakfast, qty: 1 }];

  it("reads well in English, with the total and delivery", () => {
    const m = orderMessage(lines, { method: "delivery", name: "Abebe", address: "Bole, near Edna Mall", note: "No sugar" }, "Selam Coffee", "en");
    expect(m).toBe(
      ["Hello Selam Coffee! I'd like to order:", "• 2 × Macchiato — 90 Birr", "• 1 × Breakfast — 150 Birr", "Total: 240 Birr", "", "Please deliver to: Bole, near Edna Mall", "Name: Abebe", "Note: No sugar", "(Sent from your website)"].join("\n"),
    );
  });

  it("speaks Amharic and leaves out empty details", () => {
    const m = orderMessage(lines, { method: "pickup", name: " ", address: "", note: "" }, "ሰላም ቡና", "am");
    expect(m).toContain("ሰላም ሰላም ቡና!");
    expect(m).toContain("ጠቅላላ: 240 ብር");
    expect(m).toContain("መጥቼ እወስዳለሁ።");
    expect(m).not.toContain("ስም:");
  });

  it("opens Telegram and WhatsApp with the message typed in", () => {
    const links = orderLinks({ telegram: "@selamcoffee", whatsapp: "+251 911 223 344" }, "2 × Macchiato & more");
    expect(links.telegram).toBe("https://t.me/selamcoffee?text=2%20%C3%97%20Macchiato%20%26%20more");
    expect(links.whatsapp).toBe("https://wa.me/251911223344?text=2%20%C3%97%20Macchiato%20%26%20more");
    expect(orderLinks({ whatsapp: "123" }, "x")).toEqual({});
    // Starter sites' example handles belong to nobody we know: no order goes there.
    expect(orderLinks({ telegram: "@yourbusiness", whatsapp: "+251 911 000 000" }, "x")).toEqual({});
  });
});

describe("ordering setting", () => {
  it("is off unless enabled and there is a chat to send to", () => {
    expect(orderingOn({ ...site, ordering: undefined })).toBe(false);
    expect(orderingOn({ ...site, ordering: { enabled: true }, business: { telegram: "@shop_one" } })).toBe(true);
    expect(orderingOn({ ...site, ordering: { enabled: true }, business: {} })).toBe(false);
  });

  it("the schema asks for a Telegram or WhatsApp when ordering is on", () => {
    const off = siteSchema.safeParse({ ...site, ordering: { enabled: true }, business: { phone: "0911 000 000" } });
    expect(off.success).toBe(false);
    expect(siteSchema.safeParse({ ...site, ordering: { enabled: true, delivery: true }, business: { telegram: "@shop_one" } }).success).toBe(true);
  });
});

describe("saved basket", () => {
  it("keeps good lines and drops or clamps the rest", () => {
    const raw = JSON.stringify([
      { key: "a", name: "Macchiato", qty: 2, price: { amountMinor: 4500, currency: "ETB" } },
      { key: "b", name: "Huge", qty: 1e9, price: { amountMinor: 100, currency: "ETB" } },
      { key: "c", name: { evil: true }, qty: 1, price: { amountMinor: 100, currency: "ETB" } },
      { key: "d", name: "Odd", qty: 1, price: { amountMinor: 1.5, currency: "ETB" } },
      { key: "e", name: "Gold", qty: 1, price: { amountMinor: 100, currency: "XAU" } },
    ]);
    expect(parseSavedOrder(raw).map((l) => [l.key, l.qty])).toEqual([["a", 2], ["b", 99]]);
    expect(parseSavedOrder("{oops")).toEqual([]);
    expect(parseSavedOrder(null)).toEqual([]);
  });

  it("reserves the basket's form id", () => {
    const withForm = { ...site, pages: [{ ...site.pages[0]!, sections: [...site.pages[0]!.sections, { type: "form", id: "web-order", kind: "order", heading: { en: "x" }, fields: [{ name: "a", label: { en: "a" }, type: "text" }], submitLabel: { en: "s" }, successMessage: { en: "ok" } }] }] };
    expect(siteSchema.safeParse(withForm).success).toBe(false);
  });
});
