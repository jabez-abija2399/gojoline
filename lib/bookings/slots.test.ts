import { describe, expect, it } from "vitest";
import { addisToUtc } from "@/templates/site/src/lib/booking-time";
import { bookingSettingsSchema, bookingSetupSchema, DEFAULT_SETTINGS, keyServices, type BookingSettings } from "./settings";
import { cellRange, emptyDay, gridStarts, heldCap, holdUntil, offeredStart, openSlots, type DayLoad } from "./slots";
import { nextBookingStatus, ownerBookingActions } from "./status";
import { formatBookingNumber, parseBookingNumber } from "./number";
import { suggestServices } from "./suggest";

// Monday 2027-03-15, 06:00 Addis (03:00 UTC).
const MON = "2027-03-15";
const NOW = addisToUtc(MON, 6 * 60);
const base: BookingSettings = { ...DEFAULT_SETTINGS, enabled: true, hours: { mon: [{ from: "09:00", to: "12:00" }, { from: "13:00", to: "15:00" }], tue: [{ from: "09:00", to: "10:00" }], wed: [], thu: [], fri: [], sat: [], sun: [] }, stepMin: 30, capacity: 1, leadHours: 0, horizonDays: 30 };
const times = (d: { slots: { t: string }[] }) => d.slots.map((s) => s.t);
const slots = (s: Partial<BookingSettings> = {}, o: { duration?: number; people?: number; now?: number; from?: string; days?: number; load?: Map<string, DayLoad> } = {}) =>
  openSlots({ settings: { ...base, ...s }, durationMin: o.duration ?? 30, people: o.people ?? 1, now: o.now ?? NOW, from: o.from ?? MON, days: o.days ?? 1, load: o.load ?? new Map() });

describe("open times", () => {
  it("start on each range's step grid, and a service never runs over a break or past closing", () => {
    expect(times(slots()[0]!)).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "13:00", "13:30", "14:00", "14:30"]);
    // 60 minutes: 11:30 would cross the lunch break, 14:30 the closing.
    expect(times(slots({}, { duration: 60 })[0]!)).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "13:00", "13:30", "14:00"]);
    expect(times(slots({ stepMin: 60 }, { duration: 90 })[0]!)).toEqual(["09:00", "10:00", "13:00"]);
    // Longer than any range: nothing.
    expect(slots({}, { duration: 240 })[0]).toEqual({ date: MON, slots: [] });
    expect(gridStarts({ ...base, stepMin: 15 }, MON, 45).slice(0, 3)).toEqual([540, 555, 570]);
  });

  it("count capacity over every cell a service covers", () => {
    const load = new Map([[MON, { cells: emptyDay(), held: 0 }]]);
    const cells = load.get(MON)!.cells;
    // Two people booked 10:00–10:30 of 3 places.
    const { from, to } = cellRange(600, 30);
    for (let i = from; i < to; i++) cells[i] = 2;
    const day = slots({ capacity: 3, maxPeople: 3 }, { duration: 60, load })[0]!;
    // 09:30 (60 min) and 10:00 overlap the booked half hour: 1 left; 09:00 and 10:30 don't.
    expect(day.slots.filter((s) => ["09:00", "09:30", "10:00", "10:30"].includes(s.t))).toEqual([
      { t: "09:00", left: 3 },
      { t: "09:30", left: 1 },
      { t: "10:00", left: 1 },
      { t: "10:30", left: 3 },
    ]);
    // A party of 2 doesn't fit where only 1 is left.
    expect(times(slots({ capacity: 3, maxPeople: 3 }, { duration: 60, load, people: 2 })[0]!)).not.toContain("09:30");
    // Never more than one booking may take: the exact occupancy is not shown.
    expect(slots({ capacity: 3, maxPeople: 1 }, { duration: 60, load })[0]!.slots[0]).toEqual({ t: "09:00", left: 1 });
  });

  it("say Full when every time is taken (not Closed)", () => {
    const cells = emptyDay().fill(1);
    expect(slots({}, { load: new Map([[MON, { cells, held: 0 }]]) })[0]).toEqual({ date: MON, slots: [], full: true });
    expect(slots({}, { from: "2027-03-17" })[0]).toEqual({ date: "2027-03-17", slots: [] });
  });

  it("call a day busy once unconfirmed requests hold half of it (PoC: a flood can't close the diary)", () => {
    // Monday: 5 open hours × 1 place = 300 people-minutes; requests may hold 150.
    expect(heldCap(base, MON)).toBe(150);
    expect(heldCap({ ...base, capacity: 4 }, MON)).toBe(600);
    expect(heldCap({ ...base, daysOff: [MON] }, MON)).toBe(0);
    const load = (held: number) => new Map([[MON, { cells: emptyDay(), held }]]);
    expect(slots({}, { load: load(120) })[0]!.slots.length).toBeGreaterThan(0);
    expect(slots({}, { load: load(121) })[0]).toEqual({ date: MON, slots: [], busy: true });
  });

  it("let a hold lapse after the owner's hold time, or at the start minus the lead time, whichever is first", () => {
    const start = addisToUtc("2027-03-20", 9 * 60);
    expect(holdUntil({ ...base, holdHours: 24, leadHours: 2 }, start, NOW).toISOString()).toBe(new Date(NOW + 24 * 3_600_000).toISOString());
    const soon = addisToUtc(MON, 12 * 60);
    expect(holdUntil({ ...base, holdHours: 24, leadHours: 2 }, soon, NOW).toISOString()).toBe(new Date(soon - 2 * 3_600_000).toISOString());
  });

  it("keep the lead time and the horizon, skip days off, and never offer the past", () => {
    // 10:10 now with 1 hour's lead: 11:30 is the first.
    const now = addisToUtc(MON, 10 * 60 + 10);
    expect(times(slots({ leadHours: 1 }, { now })[0]!)[0]).toBe("11:30");
    // Asking from yesterday starts today.
    expect(slots({}, { from: "2027-03-14" })[0]!.date).toBe(MON);
    // Two days ahead at most: today, Tuesday, Wednesday.
    expect(slots({ horizonDays: 2 }, { days: 14 }).map((d) => d.date)).toEqual([MON, "2027-03-16", "2027-03-17"]);
    expect(slots({ daysOff: [MON] })[0]!.slots).toEqual([]);
    expect(offeredStart(base, MON, 9 * 60, 30, NOW)).toBe(true);
    expect(offeredStart(base, MON, 9 * 60 + 10, 30, NOW)).toBe(false);
    expect(offeredStart(base, MON, 11 * 60 + 45, 30, NOW)).toBe(false);
    expect(offeredStart({ ...base, leadHours: 4 }, MON, 9 * 60, 30, NOW)).toBe(false);
    expect(offeredStart({ ...base, horizonDays: 1 }, "2027-03-22", 9 * 60, 30, NOW)).toBe(false);
    expect(offeredStart(base, "2027-03-14", 9 * 60, 30, NOW)).toBe(false);
  });

  it("use Addis time all year (no daylight saving): 09:00 is 06:00 UTC in March and in July", () => {
    const july = "2027-07-12";
    const now = addisToUtc(july, 6 * 60);
    expect(slots({}, { from: july, now })[0]!.slots[0]!.t).toBe("09:00");
    expect(new Date(addisToUtc(july, 9 * 60)).toISOString()).toBe("2027-07-12T06:00:00.000Z");
  });
});

describe("booking settings", () => {
  it("refuse overlapping or backwards hours, times off the 5-minute grid, and more people than places", () => {
    const ok = bookingSettingsSchema.safeParse(base);
    expect(ok.success).toBe(true);
    const bad = (hours: Partial<BookingSettings["hours"]>) => bookingSettingsSchema.safeParse({ ...base, hours: { ...base.hours, ...hours } }).success;
    expect(bad({ mon: [{ from: "09:00", to: "12:00" }, { from: "11:00", to: "13:00" }] })).toBe(false);
    expect(bad({ mon: [{ from: "12:00", to: "09:00" }] })).toBe(false);
    expect(bad({ mon: [{ from: "09:03", to: "12:00" }] })).toBe(false);
    expect(bad({ mon: [{ from: "18:00", to: "24:00" }] })).toBe(true);
    expect(bookingSettingsSchema.safeParse({ ...base, maxPeople: 3, capacity: 2 }).success).toBe(false);
    expect(bookingSettingsSchema.safeParse({ ...base, stepMin: 25 }).success).toBe(false);
    expect(bookingSettingsSchema.safeParse({ ...base, daysOff: ["2027-02-30"] }).success).toBe(false);
    expect(bookingSetupSchema.safeParse({ settings: base, services: [] }).success).toBe(false);
  });

  it("key services by id or name, never twice", () => {
    expect(keyServices([{ name: { en: "Haircut" }, durationMin: 30 }, { name: { en: "Haircut" }, durationMin: 45 }, { id: "cut", name: { am: "ቆረጣ" }, durationMin: 30 }, { name: { am: "ሹሩባ" }, durationMin: 120 }]).map((s) => s.key)).toEqual(["haircut", "haircut-2", "cut", "ሹሩባ"]);
  });

  it("cut long names before numbering repeats, so a long duplicate name still has a valid key", () => {
    const long = "Very long service name ".repeat(5).trim();
    const keys = keyServices([{ name: { en: long }, durationMin: 30 }, { name: { en: long }, durationMin: 30 }]).map((s) => s.key);
    expect(keys[0]!.length).toBeLessThanOrEqual(60);
    expect(keys[1]).toBe(`${keys[0]}-2`);
    expect(keys[1]!.length).toBeLessThanOrEqual(64);
  });

  it("offer the published site's services to start from", () => {
    const site = (sections: unknown[]) => JSON.stringify({ pages: [{ path: "/", sections }] });
    expect(suggestServices(site([{ type: "booking", services: [{ name: { en: "Haircut" }, duration: 45, price: { amountMinor: 30000, currency: "ETB" } }, { name: { en: "[service name]" }, duration: 30 }] }]))).toEqual([{ name: { en: "Haircut" }, durationMin: 45, price: { amountMinor: 30000, currency: "ETB" } }]);
    expect(suggestServices(site([{ type: "services", items: [{ title: { en: "Massage", am: "ማሳጅ" }, description: { en: "x" } }] }]))).toEqual([{ name: { en: "Massage", am: "ማሳጅ" }, durationMin: 30, price: null }]);
    expect(suggestServices("not json")).toEqual([]);
  });
});

describe("status flow and numbers", () => {
  it("lets the owner confirm, then mark done or a no-show; cancel while open; the customer only cancels", () => {
    expect(nextBookingStatus("requested", "confirm", "owner")).toEqual({ ok: true, to: "confirmed" });
    expect(nextBookingStatus("requested", "confirm", "customer")).toEqual({ ok: false, error: "not_allowed" });
    expect(nextBookingStatus("requested", "done", "owner")).toEqual({ ok: false, error: "wrong_status" });
    expect(nextBookingStatus("confirmed", "no_show", "owner")).toEqual({ ok: true, to: "no_show" });
    expect(nextBookingStatus("confirmed", "customer_cancel", "customer")).toEqual({ ok: true, to: "cancelled" });
    expect(nextBookingStatus("done", "cancel", "owner")).toEqual({ ok: false, error: "wrong_status" });
    expect(nextBookingStatus("requested", "expire", "system")).toEqual({ ok: true, to: "expired" });
    expect(nextBookingStatus("confirmed", "expire", "system")).toEqual({ ok: false, error: "wrong_status" });
    expect(ownerBookingActions("requested")).toEqual(["confirm", "cancel"]);
    expect(ownerBookingActions("confirmed")).toEqual(["done", "no_show", "cancel"]);
    expect(ownerBookingActions("cancelled")).toEqual([]);
  });

  it("numbers B-0001 … B-999999", () => {
    expect(formatBookingNumber(3)).toBe("B-0003");
    expect(formatBookingNumber(12345)).toBe("B-12345");
    expect(parseBookingNumber("b-0003")).toBe(3);
    expect(parseBookingNumber("B 42")).toBe(42);
    expect(parseBookingNumber("A-0003")).toBeNull();
    expect(parseBookingNumber("B-0000")).toBeNull();
  });
});
