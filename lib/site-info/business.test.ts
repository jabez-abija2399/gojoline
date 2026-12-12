import { describe, expect, it } from "vitest";
import { PAY_WAYS as TEMPLATE_PAY_WAYS } from "../../templates/site/src/lib/pay-ways";
import { businessInfo, groupHours, mapLink, publicPatch, sitePay, type InfoLabels } from "./business";
import { PAY_WAYS } from "./pay-ways";
import { formatClock } from "./hours";

const span = (a: string, b: string) => ({ en: `${formatClock(a, "en")}–${formatClock(b, "en")}`, am: `${formatClock(a, "am")}–${formatClock(b, "am")}` });

const en: InfoLabels = { days: { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" }, closed: "Closed", closedToday: "Closed today", closedForNow: "Closed for now" };
const am: InfoLabels = { days: { mon: "ሰኞ", tue: "ማክሰኞ", wed: "ረቡዕ", thu: "ሐሙስ", fri: "ዓርብ", sat: "ቅዳሜ", sun: "እሁድ" }, closed: "ዝግ", closedToday: "ዛሬ ዝግ ነው", closedForNow: "ለጊዜው ዝግ ነው" };
const labels = { en, am };

describe("businessInfo validation", () => {
  it("accepts a full set of details and cleans the Telegram name", () => {
    const r = businessInfo.parse({
      phone: "0911 22 33 44",
      telegram: "@selam_cafe",
      whatsapp: "+251911223344",
      address: { en: "Bole, Addis Ababa", am: "ቦሌ፣ አዲስ አበባ" },
      hours: { mon: { open: "08:00", close: "18:00" }, sun: null },
      closedOn: "2026-11-16",
      closedForNow: false,
      announcement: { on: true, text: { en: "New: fresh juice", am: "" } },
    });
    expect(r.telegram).toBe("selam_cafe");
    expect(businessInfo.parse({ telegram: "https://t.me/selam_cafe" }).telegram).toBe("selam_cafe");
  });

  it.each([
    [{ phone: "call me" }],
    [{ whatsapp: "12" }],
    [{ telegram: "ab" }],
    [{ telegram: "has space" }],
    [{ address: { en: "x".repeat(161) } }],
    [{ announcement: { on: true, text: { en: "x".repeat(121) } } }],
    [{ hours: { mon: { open: "8:00", close: "18:00" } } }],
    [{ hours: { mon: { open: "08:00", close: "08:00" } } }],
    [{ hours: { funday: null } }],
    [{ closedOn: "today" }],
    [{ extra: "field" }],
    [{ payWith: ["bitcoin"] }],
    [{ payWith: ["cash", "cash"] }],
    [{ payWith: "cash" }],
  ])("refuses %j", (input) => {
    expect(businessInfo.safeParse(input).success).toBe(false);
  });
});

describe("groupHours", () => {
  it("groups matching weekdays and says closed in both languages", () => {
    const open = { open: "08:00", close: "18:00" };
    const rows = groupHours({ mon: open, tue: open, wed: open, thu: open, fri: open, sat: { open: "09:00", close: "13:00" }, sun: null }, labels);
    expect(rows).toEqual([
      { days: { en: "Mon–Fri", am: "ሰኞ–ዓርብ" }, time: span("08:00", "18:00") },
      { days: { en: "Sat", am: "ቅዳሜ" }, time: span("09:00", "13:00") },
      { days: { en: "Sun", am: "እሁድ" }, time: { en: "Closed", am: "ዝግ" } },
    ]);
  });
  it("skips days without hours set", () => {
    expect(groupHours({ wed: null }, labels)).toEqual([{ days: { en: "Wed", am: "ረቡዕ" }, time: { en: "Closed", am: "ዝግ" } }]);
  });
});

it("formats clock times per language", () => {
  expect(formatClock("07:30", "en").replace(/\s/g, " ")).toBe("7:30 AM");
  expect(formatClock("19:00", "en").replace(/\s/g, " ")).toBe("7:00 PM");
  expect(formatClock("07:30", "am")).toMatch(/^7:30/);
});

describe("ways to pay", () => {
  it("go to the site in its order, an empty list included (the owner took them all off)", () => {
    expect(publicPatch(businessInfo.parse({ payWith: ["cash", "telebirr"] }), labels).business?.payWith).toEqual(["telebirr", "cash"]);
    expect(publicPatch(businessInfo.parse({ payWith: [] }), labels).business?.payWith).toEqual([]);
    expect(publicPatch(businessInfo.parse({ phone: "0911223344" }), labels).business).not.toHaveProperty("payWith");
  });

  it("the site's own list starts the owner's boxes, with its pay accounts apart; unknown ways left out", () => {
    const pay = { type: "pay", methods: [{ kind: "awash" }, { kind: "other" }, { kind: "bitcoin" }] };
    expect(sitePay(JSON.stringify({ business: { payWith: ["cash", "bitcoin", "cbe"] }, pages: [{ sections: [pay] }] }))).toEqual({ own: ["cbe", "cash"], accounts: ["awash", "bank"] });
    expect(sitePay(JSON.stringify({ business: {} }))).toEqual({ own: [], accounts: [] });
    expect(sitePay("{oops")).toEqual({ own: [], accounts: [] });
    expect(sitePay(undefined)).toEqual({ own: [], accounts: [] });
  });

  it("are the same list, in the same order, as the site template's", () => {
    expect([...PAY_WAYS]).toEqual(TEMPLATE_PAY_WAYS);
  });
});

describe("publicPatch", () => {
  const now = Date.parse("2026-11-16T10:00:00Z");
  it("is empty without details", () => {
    expect(publicPatch(null, labels, now)).toEqual({});
    expect(publicPatch({ phone: "", telegram: "", address: { en: " " } }, labels, now)).toEqual({});
  });
  it("shows the closed-today notice only on that Addis Ababa day, before the owner's line", () => {
    const info = { closedOn: "2026-11-16", announcement: { on: true, text: { en: "Fresh juice" } } };
    expect(publicPatch(info, labels, now).announcement).toEqual([{ en: "Closed today", am: "ዛሬ ዝግ ነው" }, { en: "Fresh juice" }]);
    expect(publicPatch(info, labels, Date.parse("2026-11-16T21:30:00Z")).announcement).toEqual([{ en: "Fresh juice" }]);
  });
  it("hides the banner when it is off, and says closed for now", () => {
    expect(publicPatch({ closedForNow: true, announcement: { on: false, text: { en: "Hi" } } }, labels, now).announcement).toEqual([{ en: "Closed for now", am: "ለጊዜው ዝግ ነው" }]);
  });
  it("gives the site the weekly hours and closed days, so it can say whether it's open now", () => {
    const hours = { mon: { open: "08:00", close: "18:00" }, sun: null };
    expect(publicPatch({ hours, closedOn: "2026-11-16" }, labels, now).business).toMatchObject({ week: hours, closedOn: "2026-11-16" });
    // A closed day that has passed is left out; "closed for now" wins over a day.
    expect(publicPatch({ hours, closedOn: "2026-11-15" }, labels, now).business).not.toHaveProperty("closedOn");
    expect(publicPatch({ closedForNow: true, closedOn: "2026-11-16" }, labels, now).business).toEqual({ closedForNow: true });
    // The copy built into the pages at publish time never carries a closed day.
    expect(publicPatch({ hours, closedOn: "2026-11-16" }, labels, 0, { baked: true }).business).not.toHaveProperty("closedOn");
  });
  it("gives WhatsApp as digits and keeps the phone as typed", () => {
    expect(publicPatch({ phone: "0911 22 33 44", whatsapp: "0911223344" }, labels, now).business).toEqual({ phone: "0911 22 33 44", whatsapp: "251911223344" });
  });
});

it("links an address to a map search", () => {
  expect(mapLink("Bole, Addis Ababa")).toBe("https://www.google.com/maps/search/?api=1&query=Bole%2C%20Addis%20Ababa");
});
