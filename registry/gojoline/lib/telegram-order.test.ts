import { describe, expect, it } from "vitest";
import { formatMoney, orderLinks, orderMessage, telegramUsername } from "./telegram-order";

describe("telegram order", () => {
  const lines = [{ name: "Macchiato", quantity: 2, unitMinor: 6000 }, { name: "Firfir", quantity: 1, unitMinor: 18000 }, { name: "Skipped", quantity: 0, unitMinor: 100 }];
  it("writes the order with exact totals in both languages", () => {
    expect(orderMessage(lines, { shop: "Selam Coffee" })).toBe("Hello Selam Coffee! I'd like to order:\n• 2 × Macchiato (120 Birr)\n• 1 × Firfir (180 Birr)\nTotal: 300 Birr");
    expect(orderMessage(lines, { shop: "ሰላም ቡና", lang: "am", note: "Delivery to Bole" })).toContain("ጠቅላላ፦ 300 ብር\nDelivery to Bole");
    expect(formatMoney(125050)).toBe("1,250.5 Birr");
  });
  it("makes safe links only for real usernames and numbers", () => {
    expect(telegramUsername("@selam_coffee")).toBe("selam_coffee");
    expect(telegramUsername("https://t.me/selamcoffee")).toBe("selamcoffee");
    expect(telegramUsername("a b")).toBeNull();
    const links = orderLinks("Hi & thanks", { telegram: "@selam_coffee", whatsapp: "+251 911 223 344" });
    expect(links.telegram).toBe("https://t.me/selam_coffee?text=Hi%20%26%20thanks");
    expect(links.whatsapp).toBe("https://wa.me/251911223344?text=Hi%20%26%20thanks");
    expect(orderLinks("x", { telegram: "no", whatsapp: "12" })).toEqual({});
  });
});
