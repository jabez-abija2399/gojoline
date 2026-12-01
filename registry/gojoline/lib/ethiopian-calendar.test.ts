import { describe, expect, it } from "vitest";
import { formatEthiopian, formatGregorianAm, fromEthiopian, parseIsoDate, toEthiopian } from "./ethiopian-calendar";

describe("ethiopian date", () => {
  it("converts exactly: new year, Genna, Pagume, leap years", () => {
    expect(toEthiopian(2026, 9, 11)).toEqual({ year: 2019, month: 1, day: 1 });
    expect(toEthiopian(2027, 1, 7)).toEqual({ year: 2019, month: 4, day: 29 });
    expect(toEthiopian(2027, 9, 11)).toEqual({ year: 2019, month: 13, day: 6 });
    expect(toEthiopian(2027, 9, 12)).toEqual({ year: 2020, month: 1, day: 1 });
    expect(toEthiopian(2024, 9, 10)).toEqual({ year: 2016, month: 13, day: 5 });
  });
  it("goes back to the Gregorian date for every day of two years", () => {
    for (let t = Date.UTC(2025, 0, 1); t < Date.UTC(2027, 0, 1); t += 86_400_000) {
      const d = new Date(t);
      const g = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
      const e = toEthiopian(g.year, g.month, g.day);
      expect(fromEthiopian(e.year, e.month, e.day)).toEqual(g);
    }
  });
  it("writes dates as people do", () => {
    expect(formatEthiopian(toEthiopian(2026, 11, 30), "am")).toBe("ኅዳር 21 ቀን 2019 ዓ.ም.");
    expect(formatEthiopian(toEthiopian(2026, 11, 30), "en")).toBe("21 Hidar 2019 E.C.");
    expect(formatGregorianAm(2026, 11, 30)).toBe("ኖቬምበር 30, 2026");
    expect(parseIsoDate("2026-13-01")).toBeNull();
    expect(parseIsoDate("2026-11-30")).toEqual({ year: 2026, month: 11, day: 30 });
  });
});
