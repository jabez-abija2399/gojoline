import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { bookingNext } from "../src/components/MyBooking";
import { BOOKING_PATH, bookingFragment, bookingOn, bookingPage } from "../src/lib/booking";
import { serviceKey } from "../src/lib/booking-keys";
import { bookingWords } from "../src/lib/booking-text";
import { addDays, addisDate, addisMinutes, addisToUtc, ethiopianClock, ethiopianHour, formatDuration, formatTime, isDay, standardClock, toMin, weekdayOf } from "../src/lib/booking-time";
import type { TrackedBooking } from "../src/lib/booking-api";
import { allPages, findBuiltPage } from "../src/lib/details";
import { siteSchema } from "../src/lib/schema";
import type { BookingSection, Lang, Site } from "../src/lib/types";
import { sectionRegistry } from "../src/sections/registry";
import { onlyUsedStyles } from "../scripts/only-used-styles";

const preset = (name: string) => JSON.parse(readFileSync(`presets/${name}.json`, "utf8")) as Site;
const section: BookingSection = {
  type: "booking",
  heading: { en: "Book a time", am: "ቀጠሮ ይያዙ" },
  intro: { en: "Choose a free time.", am: "ክፍት ሰዓት ይምረጡ።" },
  services: [
    { name: { en: "Haircut", am: "ጸጉር ቆረጣ" }, duration: 30, price: { amountMinor: 30000, currency: "ETB" } },
    { name: { en: "Braids", am: "ሹሩባ" }, description: { en: "Wash included", am: "ማጠብን ጨምሮ" }, duration: 150 },
  ],
};
function salon(): Site {
  const site = preset("cafe");
  site.pages[0]!.sections.splice(-1, 0, section);
  return site;
}
const page = (site: Site, path: string, lang: Lang = "en") => renderToString(<App site={site} page={findBuiltPage(site, path)!} lang={lang} />);

describe("Ethiopian clock", () => {
  it("counts hours from dawn: standard hour − 6 on a 12-hour dial", () => {
    const table = Array.from({ length: 24 }, (_, h) => ethiopianHour(h));
    expect(table).toEqual([6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5]);
  });

  it("reads times with the part of the day", () => {
    expect(ethiopianClock(15 * 60)).toBe("9 ሰዓት ከሰዓት");
    expect(ethiopianClock(9 * 60 + 30)).toBe("3:30 ሰዓት ጠዋት");
    expect(ethiopianClock(6 * 60)).toBe("12 ሰዓት ጠዋት");
    expect(ethiopianClock(7 * 60)).toBe("1 ሰዓት ጠዋት");
    expect(ethiopianClock(12 * 60)).toBe("6 ሰዓት ከሰዓት");
    expect(ethiopianClock(18 * 60)).toBe("12 ሰዓት ምሽት");
    expect(ethiopianClock(20 * 60 + 15)).toBe("2:15 ሰዓት ምሽት");
    expect(ethiopianClock(0)).toBe("6 ሰዓት ሌሊት");
    expect(ethiopianClock(5 * 60 + 45)).toBe("11:45 ሰዓት ሌሊት");
  });

  it("shows the standard time, and in Amharic the Ethiopian reading too", () => {
    expect(standardClock(0)).toBe("12:00 AM");
    expect(standardClock(12 * 60)).toBe("12:00 PM");
    expect(formatTime(15 * 60, "en")).toBe("3:00 PM");
    expect(formatTime(15 * 60, "am")).toBe("3:00 PM (9 ሰዓት ከሰዓት)");
    expect(formatTime(8 * 60 + 30, "am")).toBe("8:30 AM (2:30 ሰዓት ጠዋት)");
  });
});

describe("Addis Ababa time (UTC+3 all year, no daylight saving)", () => {
  it("converts local times and dates both ways", () => {
    expect(new Date(addisToUtc("2026-12-07", 30)).toISOString()).toBe("2026-12-06T21:30:00.000Z");
    expect(addisDate(Date.parse("2026-12-06T21:30:00Z"))).toBe("2026-12-07");
    expect(addisMinutes(Date.parse("2026-12-06T21:30:00Z"))).toBe(30);
    // The same offset in June: no summer time.
    expect(new Date(addisToUtc("2026-06-15", 9 * 60)).toISOString()).toBe("2026-06-15T06:00:00.000Z");
    expect(weekdayOf("2026-12-07")).toBe("mon");
    expect(weekdayOf("2026-12-13")).toBe("sun");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(isDay("2026-02-29")).toBe(false);
    expect(isDay("2028-02-29")).toBe(true);
    expect(toMin("24:00")).toBe(1440);
    expect(toMin("9:00")).toBeNaN();
  });

  it("says durations in both languages", () => {
    expect(formatDuration(30, "en")).toBe("30 min");
    expect(formatDuration(90, "en")).toBe("1 h 30 min");
    expect(formatDuration(120, "am")).toBe("2 ሰዓት");
  });
});

describe("booking section", () => {
  it("is a valid section; durations are whole minutes in steps of 5", () => {
    const schema = sectionRegistry.booking.schema;
    expect(schema.safeParse(section).success).toBe(true);
    expect(schema.safeParse({ ...section, services: [{ name: { en: "X" }, duration: 7 }] }).success).toBe(false);
    expect(schema.safeParse({ ...section, services: [{ name: { en: "X" }, duration: 600 }] }).success).toBe(false);
    expect(siteSchema.safeParse(salon()).success).toBe(true);
  });

  it("shows the services and a Book button for each, fetching nothing until opened (en and am)", () => {
    const site = salon();
    const en = page(site, "/");
    expect(en).toContain('id="book"');
    expect(en).toContain("Haircut");
    expect(en).toContain("30 min");
    expect(en).toContain("300 Birr");
    expect(en).toContain('aria-label="Book Braids"');
    expect(en).toContain("2 h 30 min");
    expect(en).toContain(">Choose a time</button>");
    expect(en).not.toContain("booking-sheet");
    const am = page(site, "/", "am");
    expect(am).toContain("ጸጉር ቆረጣ");
    expect(am).toContain("30 ደቂቃ");
    expect(am).toContain("300 ብር");
    expect(am).toContain('aria-label="ሹሩባ ይያዙ"');
  });

  it("keys services like the server does (its id, else its name)", () => {
    expect(serviceKey({ name: { en: "Hair cut & wash" } })).toBe("hair-cut-wash");
    expect(serviceKey({ name: { am: "ጸጉር ቆረጣ" } })).toBe("ጸጉር-ቆረጣ");
    expect(serviceKey({ id: "cut", name: { en: "Haircut" } })).toBe("cut");
  });
});

describe("booking page", () => {
  it("is built only for sites with a booking section, kept out of search, and never replaces an owner's page", () => {
    const site = salon();
    expect(bookingOn(site)).toBe(true);
    expect(allPages(site).map((p) => p.path)).toContain(BOOKING_PATH);
    expect(findBuiltPage(site, BOOKING_PATH)).toMatchObject({ myBooking: true, sections: [] });
    expect(bookingPage(preset("cafe"))).toBeNull();
    const own = { ...site, pages: [...site.pages, { path: BOOKING_PATH, title: { en: "Mine" }, sections: [] }] };
    expect(bookingPage(own)).toBeNull();
  });

  it("prerenders a shell that keeps its room, in English and Amharic", () => {
    const site = salon();
    expect(page(site, BOOKING_PATH)).toContain('<section class="booking-track"><h1 class="font-heading text-3xl font-bold">Your booking</h1><div aria-hidden="true" class="booking-track-skeleton">');
    expect(page(site, BOOKING_PATH, "am")).toContain(">ቀጠሮዎ</h1>");
  });

  it("keeps the secret in the #fragment", () => {
    expect(bookingFragment("B-0003", "abc_DEF")).toBe("#n=B-0003&t=abc_DEF");
  });

  it("says what happens next for each status, in both languages", () => {
    const b = (status: TrackedBooking["status"], cancelledBy: TrackedBooking["cancelledBy"] = null): TrackedBooking => ({ number: "B-0001", status, service: { name: { en: "Haircut" }, durationMin: 30 }, date: "2026-12-07", time: "15:00", endTime: "15:30", people: 1, canCancel: true, cancelledBy });
    expect(bookingNext(b("requested"), bookingWords("en"))).toMatch(/will confirm/);
    expect(bookingNext(b("confirmed"), bookingWords("en"))).toMatch(/is confirmed/);
    expect(bookingNext(b("cancelled", "customer"), bookingWords("en"))).toBe("You cancelled this booking.");
    expect(bookingNext(b("cancelled", "owner"), bookingWords("am"))).toMatch(/ሱቁ/);
    expect(bookingNext(b("expired"), bookingWords("am"))).toBeTruthy();
  });

  it("is a stub, with its styles empty, on sites without a booking section (only-used-styles)", () => {
    const plugin = onlyUsedStyles() as unknown as { load: (this: { addWatchFile: () => void }, id: string) => string | null };
    const ctx = { addWatchFile: () => undefined };
    // The starter site (src/site.json) has no booking section.
    expect(plugin.load.call(ctx, `${process.cwd()}/src/components/Booking.tsx`)).toBe("export function MyBookingPage() { return null; }");
    expect(plugin.load.call(ctx, `${process.cwd()}/src/sections/Booking.tsx`)).toBe("export function Booking() { return null; }");
    expect(plugin.load.call(ctx, `${process.cwd()}/src/booking.css`)).toBe("");
  });
});
