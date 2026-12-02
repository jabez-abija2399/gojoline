import { describe, expect, it } from "vitest";
import { addisMoment } from "../src/lib/booking-time";
import { pageWords } from "../src/lib/booking-page-text";
import { orderPageWords } from "../src/components/OrderTrack";
import { bookingEarlyCode, orderEarlyCode } from "../src/lib/early-scripts";
import { formatPrice } from "../src/lib/i18n";
import { addisMomentText, bookingExpiryText, orderNextText, orderSteps, type OrderStatusData } from "../src/lib/status-paint";

/* The order and booking pages' status as their early scripts write it (the DOM side is tested in the app's test/site-early-status.test.tsx). */

describe("the status words the early scripts share with the pages", () => {
  it("reads a moment in Addis exactly as the booking page's dates and times do", () => {
    for (let i = 0; i < 24 * 4 * 3; i++) {
      const iso = new Date(Date.UTC(2026, 11, 4, 0, 0) + i * 17 * 60_000).toISOString();
      for (const lang of ["en", "am"] as const) expect(addisMomentText(iso, lang), `${iso} ${lang}`).toBe(addisMoment(iso, lang));
    }
  });

  it("says when an unconfirmed request lapses, and nothing for other bookings", () => {
    const w = pageWords("en");
    const b = { number: "B-0001", status: "requested" as const, cancelledBy: null, expiresAt: "2026-12-04T15:00:00.000Z" };
    expect(bookingExpiryText(b, w, "en", addisMomentText)).toBe(w.expiry.replace("{when}", addisMoment(b.expiresAt, "en")));
    expect(bookingExpiryText({ ...b, status: "confirmed" }, w, "en", addisMomentText)).toBeNull();
    expect(bookingExpiryText({ ...b, expiresAt: null }, w, "en", addisMomentText)).toBeNull();
  });

  it("orders: what comes next and the progress steps, with and without a payment step", () => {
    const o: OrderStatusData = { number: "A-0001", status: "payment_claimed", next: "wait_confirm", currency: "ETB", totalMinor: 12550, method: "delivery", txRef: "FT123456", pay: [{ holder: { en: "Selam" } }] };
    expect(orderNextText(o, orderPageWords.en, "en", formatPrice)).toBe("Thank you! The shop is checking your payment (FT123456). This page shows it when they confirm.");
    expect(orderSteps(o, orderPageWords.en)).toEqual({ labels: orderPageWords.en.steps, step: 1 });
    const noPay = { ...o, status: "ready" as const, next: "ready" as const, pay: [], txRef: null };
    expect(orderSteps(noPay, orderPageWords.en)).toEqual({ labels: orderPageWords.en.stepsNoPay, step: 2 });
    expect(orderNextText(noPay, orderPageWords.am, "am", formatPrice)).toBe(orderPageWords.am.readyDelivery);
    expect(orderNextText({ ...o, next: "pay", status: "placed", txRef: null }, orderPageWords.am, "am", formatPrice)).toContain("125.50 ብር");
  });
});

describe("the early scripts", () => {
  const input = { api: "https://app.example/api/public/sites/s/orders/", siteKey: "k\"</script>", languages: ["en"] as const };

  it("carry only the site's languages, the key as a string, and nothing from outside their functions", () => {
    const order = orderEarlyCode({ ...input, languages: ["en"] });
    expect(order).toContain('"X-Site-Key":"k\\"</script>"');
    expect(order).toContain("Order {number}");
    expect(order).not.toContain("ትዕዛዝ");
    const both = orderEarlyCode({ ...input, languages: ["en", "am"] });
    expect(both).toContain("ትዕዛዝ {number}");
    // Valid script on its own (no imports, no module syntax).
    expect(() => new Function(both)).not.toThrow();
    const booking = bookingEarlyCode({ ...input, api: "https://app.example/b/", languages: ["en", "am"], business: { en: "Selam", am: "ሰላም" } });
    expect(() => new Function(booking)).not.toThrow();
    expect(booking).toContain("X-Booking-Token");
    expect(booking).not.toMatch(/\bimport\b|\bexport\b|__vite|require\(/);
  });

  it("start nothing without a valid link (no request, no globals)", async () => {
    const calls: string[] = [];
    const g = globalThis as Record<string, unknown>;
    const saved = { location: g.location, fetch: g.fetch, window: g.window, document: g.document };
    Object.assign(g, { location: { hash: "#n=A-1&t=x" }, fetch: (u: string) => (calls.push(u), Promise.resolve(null)), window: g, document: { readyState: "complete", documentElement: { lang: "en" } } });
    try {
      new Function(orderEarlyCode({ ...input, languages: ["en"] }))();
      expect(calls).toEqual([]);
      expect(g.__gojoOrder).toBeUndefined();
    } finally {
      Object.assign(g, saved);
    }
  });
});
