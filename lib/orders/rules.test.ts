import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { siteCatalog } from "@/lib/availability/catalog";
import { formatOrderNumber, MAX_SEQ, orderLabel, parseOrderNumber } from "./number";
import { MAX_LINES, priceOrder } from "./pricing";
import { maskRef, nextStep, publicOrder, senderBucket, TX_REF } from "./public";
import { orderSettings } from "./site";
import { nextStatus, ORDER_ACTIONS, ORDER_STATUSES, ownerActions, TRANSITIONS, type OrderActor } from "./status";
import { hashOrderToken, newOrderToken, tokenHashOf } from "./token";
import type { Order } from "./types";

const cafe = readFileSync("templates/site/presets/cafe.json", "utf8");
const catalog = siteCatalog(cafe);
const price = (key: string) => catalog.find((i) => i.key === key)!.price.amountMinor;

describe("status machine", () => {
  it("follows placed → payment_claimed → confirmed → ready → delivered", () => {
    expect(nextStatus("placed", "claim", "customer")).toEqual({ ok: true, to: "payment_claimed" });
    expect(nextStatus("payment_claimed", "confirm", "owner")).toEqual({ ok: true, to: "confirmed" });
    expect(nextStatus("confirmed", "ready", "owner")).toEqual({ ok: true, to: "ready" });
    expect(nextStatus("ready", "deliver", "owner")).toEqual({ ok: true, to: "delivered" });
  });

  it("never lets a customer confirm or pay, and keeps `paid` for a payment provider", () => {
    for (const status of ORDER_STATUSES) {
      for (const action of ["confirm", "ready", "deliver", "cancel", "paid"] as const) expect(nextStatus(status, action, "customer").ok).toBe(false);
      expect(nextStatus(status, "paid", "owner")).toEqual({ ok: false, error: "not_allowed" });
    }
    expect(nextStatus("payment_claimed", "paid", "provider")).toEqual({ ok: true, to: "paid" });
    // Nothing a customer does reaches confirmed or paid.
    const reachable = ORDER_ACTIONS.filter((a) => TRANSITIONS[a].actor === "customer").map((a) => TRANSITIONS[a].to);
    expect(reachable).toEqual(["payment_claimed"]);
  });

  it("cancels only before ready, and nothing leaves delivered or cancelled", () => {
    for (const s of ["placed", "payment_claimed", "confirmed"] as const) expect(nextStatus(s, "cancel", "owner")).toEqual({ ok: true, to: "cancelled" });
    for (const s of ["ready", "paid", "delivered", "cancelled"] as const) expect(nextStatus(s, "cancel", "owner")).toEqual({ ok: false, error: "wrong_status" });
    for (const a of ORDER_ACTIONS) {
      for (const actor of ["customer", "owner", "provider"] satisfies OrderActor[]) {
        expect(nextStatus("delivered", a, actor).ok).toBe(false);
        expect(nextStatus("cancelled", a, actor).ok).toBe(false);
      }
    }
  });

  it("lets a customer correct a claim until the owner confirms, and the owner confirm without one", () => {
    expect(nextStatus("payment_claimed", "claim", "customer")).toEqual({ ok: true, to: "payment_claimed" });
    expect(nextStatus("confirmed", "claim", "customer")).toEqual({ ok: false, error: "wrong_status" });
    expect(nextStatus("placed", "confirm", "owner")).toEqual({ ok: true, to: "confirmed" });
  });

  it("offers the owner only the buttons that work", () => {
    expect(ownerActions("placed")).toEqual(["confirm", "cancel"]);
    expect(ownerActions("payment_claimed")).toEqual(["confirm", "cancel"]);
    expect(ownerActions("confirmed")).toEqual(["ready", "deliver", "cancel"]);
    expect(ownerActions("ready")).toEqual(["deliver"]);
    expect(ownerActions("delivered")).toEqual([]);
    expect(ownerActions("cancelled")).toEqual([]);
  });
});

describe("order numbers and tokens", () => {
  it("are short and sayable, per letter of 9,999, and read back", () => {
    expect(formatOrderNumber(1)).toBe("A-0001");
    expect(formatOrderNumber(42)).toBe("A-0042");
    expect(formatOrderNumber(9_999)).toBe("A-9999");
    expect(formatOrderNumber(10_000)).toBe("B-0001");
    for (const n of [1, 42, 9_999, 10_000, 123_456, MAX_SEQ]) expect(parseOrderNumber(formatOrderNumber(n))).toBe(n);
    expect(parseOrderNumber("a0042")).toBe(42);
    expect(parseOrderNumber(" A 42 ")).toBe(42);
    for (const bad of ["", "A-0000", "I-0001", "42", "A-12345", "AB-1", null, 42]) expect(parseOrderNumber(bad)).toBeNull();
    expect(() => formatOrderNumber(0)).toThrow();
    // The database's check (migration 0030) matches the last number; a stored one out of range still shows.
    expect(MAX_SEQ).toBe(239_976);
    expect(formatOrderNumber(MAX_SEQ)).toBe("Z-9999");
    expect(orderLabel(MAX_SEQ + 1)).toBe(`#${MAX_SEQ + 1}`);
    expect(orderLabel(0)).toBe("#0");
  });

  it("store only a hash of an unguessable secret", () => {
    const a = newOrderToken();
    const b = newOrderToken();
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toBe(hashOrderToken(a.token));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hash).not.toContain(a.token);
    expect(tokenHashOf(a.token)).toBe(a.hash);
    for (const bad of ["", "short", `${a.token}x`, "a".repeat(42) + "!", 7, null]) expect(tokenHashOf(bad)).toBeNull();
  });
});

describe("pricing on the server", () => {
  it("takes prices from the catalogue, never from the browser, in integer minor units", () => {
    const r = priceOrder([{ item: "macchiato", qty: 2, price: 1 } as { item: unknown; qty: unknown }, { item: "jebena-buna", qty: 1 }], catalog, new Set());
    expect(r).toEqual({
      ok: true,
      currency: "ETB",
      totalMinor: 2 * price("macchiato") + price("jebena-buna"),
      lines: [
        { key: "macchiato", name: expect.objectContaining({ en: "Macchiato" }), unitMinor: price("macchiato"), qty: 2 },
        { key: "jebena-buna", name: expect.any(Object), unitMinor: price("jebena-buna"), qty: 1 },
      ],
    });
    if (r.ok) expect(Number.isInteger(r.totalMinor)).toBe(true);
  });

  it("refuses unknown and sold-out items and bad amounts, line by line", () => {
    const r = priceOrder(
      [
        { item: "macchiato", qty: 1 },
        { item: "pizza", qty: 1 },
        { item: "jebena-buna", qty: 1 },
        { item: "espresso", qty: 0 },
        { item: "espresso", qty: 1.5 },
        { item: "espresso", qty: 100 },
        { item: "espresso", qty: "2" },
        { item: 7, qty: 1 },
      ],
      catalog,
      new Set(["jebena-buna"]),
    );
    expect(r).toEqual({
      ok: false,
      error: "lines",
      problems: [
        { index: 1, item: "pizza", reason: "unknown" },
        { index: 2, item: "jebena-buna", reason: "sold_out" },
        { index: 3, item: "espresso", reason: "qty" },
        { index: 4, item: "espresso", reason: "qty" },
        { index: 5, item: "espresso", reason: "qty" },
        { index: 6, item: "espresso", reason: "qty" },
        { index: 7, item: "", reason: "unknown" },
      ],
    });
  });

  it("joins the same item ordered from two pages, capped at 99", () => {
    const r = priceOrder([{ item: "macchiato", qty: 2 }, { item: "macchiato", qty: 3 }], catalog, new Set());
    expect(r.ok && r.lines).toEqual([expect.objectContaining({ key: "macchiato", qty: 5 })]);
    expect(priceOrder([{ item: "macchiato", qty: 60 }, { item: "macchiato", qty: 40 }], catalog, new Set())).toMatchObject({ ok: false, problems: [{ index: 1, reason: "qty" }] });
  });

  it("refuses empty and oversized baskets, and mixed currencies", () => {
    expect(priceOrder([], catalog, new Set())).toEqual({ ok: false, error: "empty" });
    expect(priceOrder(Array.from({ length: MAX_LINES + 1 }, () => ({ item: "macchiato", qty: 1 })), catalog, new Set())).toEqual({ ok: false, error: "too_many_lines" });
    const mixed = [...catalog, { key: "tour", name: { en: "Tour" }, price: { amountMinor: 5000, currency: "USD" as const }, section: { en: "Tours" } }];
    expect(priceOrder([{ item: "macchiato", qty: 1 }, { item: "tour", qty: 1 }], mixed, new Set())).toMatchObject({ ok: false, problems: [{ index: 1, reason: "currency" }] });
  });
});

describe("published site settings", () => {
  it("read ordering, delivery, the first language and the pay accounts", () => {
    const site = JSON.parse(cafe) as { pages: { sections: unknown[] }[] };
    site.pages[0]!.sections.push({ type: "pay", heading: { en: "Pay" }, methods: [{ kind: "telebirr", account: " 0911 223 344 ", holder: { en: "Selam" } }, { kind: "bitcoin", account: "x", holder: { en: "x" } }, { kind: "cbe", account: "", holder: { en: "y" } }] });
    expect(orderSettings(JSON.stringify(site))).toEqual({ ordering: true, delivery: true, firstLang: "en", pay: [{ kind: "telebirr", account: "0911 223 344", holder: { en: "Selam" } }] });
    expect(orderSettings("{oops")).toEqual({ ordering: false, delivery: false, firstLang: "en", pay: [] });
    expect(orderSettings(JSON.stringify({ languages: ["am", "en"], ordering: { enabled: "yes" } }))).toMatchObject({ ordering: false, firstLang: "am" });
  });
});

describe("what a tracking link shows", () => {
  const order: Order = {
    id: "o",
    projectId: "p",
    seq: 7,
    number: "A-0007",
    status: "payment_claimed",
    lines: [{ key: "macchiato", name: { en: "Macchiato" }, unitMinor: 5000, qty: 2 }],
    currency: "ETB",
    totalMinor: 10000,
    lang: "en",
    method: "delivery",
    name: "Abebe",
    phone: "0911223344",
    address: "Bole, near Edna Mall",
    note: "Ring twice",
    txRef: "FT24123ABC12",
    txMethod: "cbe",
    createdAt: new Date("2026-12-01T08:00:00Z"),
    claimedAt: new Date("2026-12-01T08:05:00Z"),
    confirmedAt: null,
    paidAt: null,
    readyAt: null,
    deliveredAt: null,
    cancelledAt: null,
    anonymisedAt: null,
  };

  it("never carries the customer's phone, address, name or note, and masks the transaction ID", () => {
    const pay = [{ kind: "telebirr" as const, account: "0911", holder: { en: "Selam" } }];
    const out = publicOrder(order, pay);
    const text = JSON.stringify(out);
    for (const secret of ["0911223344", "Bole, near", "Abebe", "Ring twice", "FT24123A"]) expect(text).not.toContain(secret);
    expect(out).toMatchObject({ number: "A-0007", status: "payment_claimed", next: "wait_confirm", totalMinor: 10000, txRef: "••••BC12", pay });
    expect(publicOrder({ ...order, status: "confirmed" }, pay).pay).toEqual([]);
    expect(maskRef(null)).toBeNull();
  });

  it("says what comes next", () => {
    expect(nextStep("placed", true)).toBe("pay");
    expect(nextStep("placed", false)).toBe("wait");
    expect(nextStep("paid", true)).toBe("preparing");
    expect(nextStep("cancelled", true)).toBe("cancelled");
  });

  it("accepts transaction IDs as banks print them", () => {
    for (const ok of ["FT24123ABC12", "CHG12AB3CD", "8AB12CD34E", "TX-2026-001"]) expect(TX_REF.test(ok)).toBe(true);
    for (const bad of ["12345", "<script>", "FT 24", "-ABCDEFG", "a".repeat(40)]) expect(TX_REF.test(bad)).toBe(false);
  });
});

describe("senders", () => {
  it("are an IPv4 address or an IPv6 /48", () => {
    expect(senderBucket("196.188.1.2")).toBe("196.188.1.2");
    expect(senderBucket("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1::/48");
    expect(senderBucket("2001:db8:1:ffff::9")).toBe("2001:db8:1::/48");
    // Any notation of the same network: leading zeros, capitals, "::" in the first groups.
    expect(senderBucket("2001:0DB8:0001:0:0:0:0:1")).toBe("2001:db8:1::/48");
    expect(senderBucket("2001:db8::1")).toBe("2001:db8:0::/48");
    expect(senderBucket("2001:db8:0:5::1")).toBe(senderBucket("2001:0db8:0000:0005:0000:0000:0000:0002"));
    expect(senderBucket("::1")).toBe("0:0:0::/48");
  });
});

describe("the owner's confirm", () => {
  it("needs a tick when the transaction ID is also on another order", async () => {
    const { MemoryOrderStore } = await import("./memory-store");
    const { ownerAct } = await import("./owner");
    const store = new MemoryOrderStore(async () => "alice");
    const place = async () => {
      const t = newOrderToken();
      const o = await store.place({ projectId: "p", tokenHash: t.hash, lines: [], currency: "ETB", totalMinor: 100, lang: "en", contact: { method: "pickup", name: "A", phone: "0911", address: null, note: null } });
      await store.claim("p", o.seq, t.hash, "FT24123ABC12", "cbe");
      return o;
    };
    const a = await place();
    const b = await place();
    expect(await ownerAct(store, "alice", "p", b.seq, "confirm")).toMatchObject({ ok: false, error: "ref_reused", usedOn: [a.number] });
    expect((await ownerAct(store, "alice", "p", b.seq, "confirm", { reusedOk: true })).ok).toBe(true);
    // Other actions and a unique ID need no tick.
    expect((await ownerAct(store, "alice", "p", a.seq, "cancel")).ok).toBe(true);
  });
});
