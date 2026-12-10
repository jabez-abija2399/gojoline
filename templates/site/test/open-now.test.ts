import { describe, expect, it, vi } from "vitest";
import { ethiopianClock as bookingEthiopian, standardClock as bookingStandard } from "../src/lib/booking-time";
import { hasWeek } from "../src/components/OpenNow";
import { ethiopianClock, openLine, openState, standardClock, watchOpen } from "../src/lib/open-now";
import type { Week } from "../src/lib/types";

// Addis Ababa is UTC+3 all year: 2026-12-07 is a Monday.
const at = (day: string, hhmm: string) => Date.parse(`${day}T${hhmm}:00+03:00`);
const week: Week = {
  mon: { open: "08:00", close: "21:00" },
  tue: { open: "08:00", close: "21:00" },
  fri: { open: "18:00", close: "02:00" },
  sat: null,
  sun: null,
};

describe("open now", () => {
  it("says open with the closing time, in both languages", () => {
    const s = openState(week, at("2026-12-07", "10:15"))!;
    expect(s).toEqual({ open: true, closes: 21 * 60 });
    expect(openLine(s, "en")).toBe("Open now · closes 9:00 PM");
    // Amharic reads the Ethiopian clock: 21:00 is 3 in the evening.
    expect(openLine(s, "am")).toBe("አሁን ክፍት ነው · ከምሽቱ 3 ሰዓት ይዘጋል");
  });

  it("before opening, says it opens today", () => {
    expect(openLine(openState(week, at("2026-12-07", "06:59"))!, "en")).toBe("Closed · opens 8:00 AM");
  });

  it("after closing, says when it opens next", () => {
    expect(openLine(openState(week, at("2026-12-07", "21:00"))!, "en")).toBe("Closed · opens tomorrow 8:00 AM");
    expect(openLine(openState(week, at("2026-12-07", "21:00"))!, "am")).toBe("ዝግ ነው · ነገ ከጠዋቱ 2 ሰዓት ይከፈታል");
  });

  it("keeps an evening that runs past midnight open until it closes", () => {
    expect(openLine(openState(week, at("2026-12-11", "23:30"))!, "en")).toBe("Open now · closes 2:00 AM");
    // Saturday 01:00 is still Friday night.
    expect(openState(week, at("2026-12-12", "01:00"))).toEqual({ open: true, closes: 2 * 60 });
    // After that, closed all weekend: Monday next.
    // Two or more days away, the day alone (one line on a phone).
    expect(openLine(openState(week, at("2026-12-12", "02:00"))!, "en")).toBe("Closed · opens Monday");
    expect(openLine(openState(week, at("2026-12-12", "02:00"))!, "am")).toBe("ዝግ ነው · ሰኞ ይከፈታል");
  });

  it("says nothing it can't know: a day without hours set", () => {
    expect(openState(week, at("2026-12-09", "10:00"))).toBeNull(); // Wednesday
    // Closed until a day without hours: closed, with no opening time.
    expect(openLine(openState({ sat: null }, at("2026-12-12", "10:00"))!, "en")).toBe("Closed now");
  });

  it("follows the owner's closed days", () => {
    expect(openLine(openState(week, at("2026-12-07", "10:00"), { on: "2026-12-07" })!, "en")).toBe("Closed · opens tomorrow 8:00 AM");
    expect(openLine(openState(week, at("2026-12-07", "10:00"), { forNow: true })!, "am")).toBe("ለጊዜው ዝግ ነው");
    // A closed Friday also closes its night.
    expect(openState(week, at("2026-12-12", "01:00"), { on: "2026-12-11" })).toMatchObject({ open: false });
    // A closed day ahead is skipped when saying when it opens next.
    const day = { open: "08:00", close: "21:00" };
    expect(openLine(openState({ mon: day, tue: day, wed: day }, at("2026-12-07", "22:00"), { on: "2026-12-08" })!, "en")).toBe("Closed · opens Wednesday");
    // A closed day that has passed changes nothing.
    expect(openState(week, at("2026-12-07", "10:00"), { on: "2026-12-06" })).toEqual({ open: true, closes: 21 * 60 });
  });

  it("is open all day when hours run to midnight", () => {
    const lateMonday = openState({ mon: { open: "06:00", close: "00:00" } }, at("2026-12-07", "23:59"))!;
    expect(openLine(lateMonday, "en")).toBe("Open now · closes midnight");
    expect(openLine(lateMonday, "am")).toBe("አሁን ክፍት ነው · ከሌሊቱ 6 ሰዓት ይዘጋል");
  });

  it("reads the clock the same way as the booking pages", () => {
    for (let min = 0; min < 24 * 60; min += 5) {
      expect(ethiopianClock(min)).toBe(bookingEthiopian(min));
      expect(standardClock(min)).toBe(bookingStandard(min));
    }
  });

  it("keeps the line up to date each minute, without a new object when nothing changed", () => {
    vi.useFakeTimers();
    try {
      let t = at("2026-12-07", "20:58");
      let shown: { line: string; open: boolean } | null = null;
      const sets: unknown[] = [];
      const stop = watchOpen(week, {}, "en", (next) => sets.push((shown = next(shown))), () => t);
      expect(shown).toEqual({ line: "Open now · closes 9:00 PM", open: true });
      const first = shown;
      t += 60_000;
      vi.advanceTimersByTime(60_000);
      expect(shown).toBe(first);
      t += 2 * 60_000;
      vi.advanceTimersByTime(60_000);
      expect(shown).toEqual({ line: "Closed · opens tomorrow 8:00 AM", open: false });
      stop();
      vi.advanceTimersByTime(5 * 60_000);
      expect(sets).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("needs at least one day set", () => {
    expect(hasWeek({})).toBe(false);
    expect(hasWeek(undefined)).toBe(false);
    expect(hasWeek({ sun: null })).toBe(true);
  });
});
