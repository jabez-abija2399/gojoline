import type { Lang } from "./types";

/*
 * Locked: times for bookings, shared by the site's booking sheet, its booking page and Gojoline's
 * server (lib/bookings), so a slot reads the same everywhere. Addis Ababa keeps East Africa Time
 * all year (UTC+3, no daylight saving), so local times convert with a fixed offset.
 * Imported by Node directly (the server's tests), so imports carry no runtime dependencies.
 */

/** Minutes Addis Ababa is ahead of UTC (no daylight saving). */
export const EAT_OFFSET_MIN = 180;
export const DAY_MIN = 24 * 60;
/** Bookings take room in 5-minute cells: hours, steps and durations are multiples of 5. */
export const CELL_MIN = 5;
export const CELLS_PER_DAY = DAY_MIN / CELL_MIN;

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** "07:30" → 450; "24:00" (the end of a day) → 1440; anything else → NaN. */
export function toMin(hhmm: string): number {
  const m = /^([01]\d|2[0-4]):([0-5]\d)$/.exec(hhmm);
  if (!m) return NaN;
  const min = Number(m[1]) * 60 + Number(m[2]);
  return min <= DAY_MIN ? min : NaN;
}

/** 450 → "07:30". */
export function fromMin(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The Addis Ababa date (YYYY-MM-DD) at a moment. */
export function addisDate(ms: number): string {
  return new Date(ms + EAT_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
}

/** Minutes since Addis midnight at a moment. */
export function addisMinutes(ms: number): number {
  const d = new Date(ms + EAT_OFFSET_MIN * 60_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** The moment (UTC ms) of a local Addis time on a date. */
export function addisToUtc(day: string, min: number): number {
  const m = DAY_RE.exec(day);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + (min - EAT_OFFSET_MIN) * 60_000;
}

export function addDays(day: string, n: number): string {
  const m = DAY_RE.exec(day)!;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n)).toISOString().slice(0, 10);
}

/** A real calendar date in YYYY-MM-DD (2026-02-30 is not). */
export function isDay(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = DAY_RE.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === v;
}

/** The weekday of a date ("mon" … "sun"). */
export function weekdayOf(day: string): Weekday {
  const m = DAY_RE.exec(day)!;
  const js = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
  return WEEKDAYS[(js + 6) % 7]!;
}

/**
 * The Ethiopian clock counts the day's hours from dawn: 7 in the morning is "1 o'clock", 3 in the
 * afternoon is "9 o'clock". Ethiopian hour = standard hour − 6, on a 12-hour dial (0 reads as 12).
 */
export function ethiopianHour(hour24: number): number {
  const h = (((hour24 - 6) % 12) + 12) % 12;
  return h === 0 ? 12 : h;
}

/** Which part of the day an Ethiopian clock reading names first ("ከጠዋቱ", "ከቀኑ", "ከምሽቱ", "ከሌሊቱ"). */
export function ethiopianPeriod(hour24: number): "ከጠዋቱ" | "ከቀኑ" | "ከምሽቱ" | "ከሌሊቱ" {
  if (hour24 >= 6 && hour24 < 12) return "ከጠዋቱ";
  if (hour24 >= 12 && hour24 < 18) return "ከቀኑ";
  if (hour24 >= 18) return "ከምሽቱ";
  return "ከሌሊቱ";
}

/** The part of the day on its own (slot groups): ጠዋት, ቀን, ምሽት, ሌሊት. */
export const ETHIOPIAN_PART = { ከጠዋቱ: "ጠዋት", ከቀኑ: "ቀን", ከምሽቱ: "ምሽት", ከሌሊቱ: "ሌሊት" } as const;

/**
 * The Ethiopian clock reading, part of the day first, as people say it and as the sites' opening
 * hours are written: 09:00 "ከጠዋቱ 3 ሰዓት", 15:00 "ከቀኑ 9 ሰዓት", 12:00 "ከቀኑ 6 ሰዓት", 19:00 "ከምሽቱ 1
 * ሰዓት", 05:00 "ከሌሊቱ 11 ሰዓት"; half past is "ተኩል" ("ከጠዋቱ 3 ሰዓት ተኩል"), other minutes "ከ15".
 */
export function ethiopianClock(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  const after = m === 0 ? "" : m === 30 ? " ተኩል" : ` ከ${m}`;
  return `${ethiopianPeriod(h)} ${ethiopianHour(h)} ሰዓት${after}`;
}

/** The standard time on a 12-hour clock: "3:00 PM", "9:30 AM". */
export function standardClock(min: number): string {
  const h = Math.floor(min / 60) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(min % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** A time as people read it: "3:00 PM"; in Amharic the Ethiopian clock first, "ከቀኑ 9 ሰዓት (3:00 PM)". */
export function formatTime(min: number, lang: Lang): string {
  return lang === "am" ? `${ethiopianClock(min)} (${standardClock(min)})` : standardClock(min);
}

/** The main and second line of a time on a button: Amharic leads with the Ethiopian clock. */
export function timeLines(min: number, lang: Lang): { main: string; sub?: string } {
  return lang === "am" ? { main: ethiopianClock(min), sub: standardClock(min) } : { main: standardClock(min) };
}

/** Morning, afternoon or evening (slot groups). */
export function dayPart(min: number): "morning" | "afternoon" | "evening" {
  const h = Math.floor(min / 60);
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}

// Made on first use (not when a page loads).
const formats = new Map<string, Intl.DateTimeFormat>();
function dateFormat(lang: Lang, kind: "long" | "wd" | "mon"): Intl.DateTimeFormat {
  const id = `${lang}:${kind}`;
  let f = formats.get(id);
  if (!f) {
    const opts: Intl.DateTimeFormatOptions = kind === "long" ? { weekday: "long", day: "numeric", month: "long" } : kind === "wd" ? { weekday: "short" } : { month: "short" };
    f = new Intl.DateTimeFormat(lang === "am" ? "am-ET" : "en-GB", { ...opts, timeZone: "UTC" });
    formats.set(id, f);
  }
  return f;
}

/** Noon UTC on the date: the same calendar day in every time zone the formatter could use. */
const utcOf = (day: string) => addisToUtc(day, 15 * 60);

/** "Monday 7 December" / "ሰኞ፣ 7 ዲሴምበር" (Gregorian dates, as the booking page and Telegram show them). */
export function formatDay(day: string, lang: Lang): string {
  return dateFormat(lang, "long").format(utcOf(day));
}

/** The day picker's parts: "Mon", "7", "Dec". */
export function dayParts(day: string, lang: Lang): { weekday: string; date: string; month: string } {
  return { weekday: dateFormat(lang, "wd").format(utcOf(day)), date: String(Number(day.slice(8, 10))), month: dateFormat(lang, "mon").format(utcOf(day)) };
}

/** "45 min", "1 h 30 min" / "45 ደቂቃ", "1 ሰዓት 30 ደቂቃ". */
export function formatDuration(min: number, lang: Lang): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const [hw, mw] = lang === "am" ? ["ሰዓት", "ደቂቃ"] : ["h", "min"];
  return [h ? `${h} ${hw}` : "", m ? `${m} ${mw}` : ""].filter(Boolean).join(" ");
}

/** A moment as Addis Ababa reads it ("Tue 8 Dec, 9:00 AM" / Amharic with the Ethiopian clock). */
export function addisMoment(iso: string, lang: Lang): string {
  const t = Date.parse(iso) + 180 * 60_000;
  const d = new Date(t);
  return `${formatDay(d.toISOString().slice(0, 10), lang)}, ${formatTime(d.getUTCHours() * 60 + d.getUTCMinutes(), lang)}`;
}
