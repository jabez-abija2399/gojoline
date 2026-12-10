import { publishMeta } from "./meta";
import type { Lang, Week } from "./types";

/*
 * Whether the business is open right now, from the weekly hours the owner set (Addis Ababa time,
 * which has no daylight saving). Worked out in the visitor's browser after the page loads, since
 * the page itself is made once at publish time. Pure, for tests: `now` is a moment in UTC ms.
 *
 * Self-contained on purpose: every home page loads it, so it doesn't import the booking clock
 * (lib/booking-time.ts), which would pull the booking pages' shared code into the first load.
 * The clock words match booking-time's (test/open-now.test.ts checks them against each other).
 * It is loaded after the page (components/OpenNow.tsx), so it carries its own words too: the
 * first load stays inside the budget.
 */

const WORDS = {
  en: { openNow: "Open now · closes {t}", closedOpens: "Closed · opens {when}", closedNow: "Closed now", closedForNow: "Closed for now", tomorrow: "tomorrow", midnight: "midnight" },
  am: { openNow: "አሁን ክፍት ነው · {t} ይዘጋል", closedOpens: "ዝግ ነው · {when} ይከፈታል", closedNow: "አሁን ዝግ ነው", closedForNow: "ለጊዜው ዝግ ነው", tomorrow: "ነገ", midnight: "ከሌሊቱ 6 ሰዓት" },
} as const;
const uiText = (key: keyof (typeof WORDS)["en"], lang: Lang) => WORDS[lang][key];

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
type Weekday = (typeof WEEKDAYS)[number];
const DAY_MS = 86_400_000;
/** Addis Ababa is UTC+3 all year: days counted from 1970-01-01 there, and minutes into that day. */
const addisDay = (ms: number) => Math.floor((ms + 3 * 3_600_000) / DAY_MS);
const addisMinutes = (ms: number) => Math.floor((((ms + 3 * 3_600_000) % DAY_MS) + DAY_MS) % DAY_MS / 60_000);
/** 1970-01-01 was a Thursday. */
const weekdayOf = (day: number): Weekday => WEEKDAYS[(((day + 3) % 7) + 7) % 7]!;
const isoDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** The Ethiopian clock, part of the day first: 21:00 "ከምሽቱ 3 ሰዓት", 08:30 "ከጠዋቱ 2 ሰዓት ተኩል". */
export function ethiopianClock(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  const part = h >= 6 && h < 12 ? "ከጠዋቱ" : h >= 12 && h < 18 ? "ከቀኑ" : h >= 18 ? "ከምሽቱ" : "ከሌሊቱ";
  const hour = (((h - 6) % 12) + 12) % 12 || 12;
  return `${part} ${hour} ሰዓት${m === 0 ? "" : m === 30 ? " ተኩል" : ` ከ${m}`}`;
}

/** "9:00 PM". */
export function standardClock(min: number): string {
  const h = Math.floor(min / 60) % 24;
  return `${h % 12 || 12}:${String(min % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export type OpenState =
  | { open: true; closes: number }
  | { open: false; opens?: { inDays: number; day: Weekday; min: number } }
  | { open: false; forNow: true };

const span = (h: { open: string; close: string }) => {
  const open = toMin(h.open);
  const close = toMin(h.close);
  // Closing at or before opening runs past midnight (18:00–02:00; 22:00–00:00).
  return { open, close, overnight: close <= open };
};

/** Null when today's hours aren't known (the owner set only some days). */
export function openState(week: Week, now: number, closed?: { forNow?: boolean; on?: string }): OpenState | null {
  if (closed?.forNow) return { open: false, forNow: true };
  const today = addisDay(now);
  const min = addisMinutes(now);
  const isClosed = (day: number) => closed?.on === isoDay(day);
  if (!isClosed(today)) {
    // Still open from last night.
    const y = week[weekdayOf(today - 1)];
    if (y && !isClosed(today - 1)) {
      const s = span(y);
      if (s.overnight && min < s.close) return { open: true, closes: s.close };
    }
    const t = week[weekdayOf(today)];
    if (t === undefined) return null;
    if (t) {
      const s = span(t);
      if (min >= s.open && (s.overnight || min < s.close)) return { open: true, closes: s.close };
      if (min < s.open) return { open: false, opens: { inDays: 0, day: weekdayOf(today), min: s.open } };
    }
  }
  for (let i = 1; i <= 7; i++) {
    const day = today + i;
    const h = week[weekdayOf(day)];
    if (h === undefined) return { open: false };
    if (isClosed(day)) continue;
    if (h) return { open: false, opens: { inDays: i, day: weekdayOf(day), min: span(h).open } };
  }
  return { open: false };
}

const DAY_NAMES: Record<Lang, Record<Weekday, string>> = {
  en: { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" },
  am: { mon: "ሰኞ", tue: "ማክሰኞ", wed: "ረቡዕ", thu: "ሐሙስ", fri: "ዓርብ", sat: "ቅዳሜ", sun: "እሑድ" },
};

/**
 * A time the short way people read it: "9:00 PM", "midnight"; in Amharic the Ethiopian clock,
 * "ከምሽቱ 3 ሰዓት" (midnight reads "ከሌሊቱ 6 ሰዓት").
 */
const clock = (min: number, lang: Lang) => {
  const m = min % (24 * 60);
  if (lang === "am") return ethiopianClock(m);
  return m === 0 ? uiText("midnight", lang) : standardClock(m);
};

/**
 * "Open now · closes 9:00 PM", "Closed · opens tomorrow 8:00 AM", "Closed · opens Monday",
 * "Closed for now". Two or more days away, the day alone: short enough for one line on a phone.
 */
export function openLine(state: OpenState, lang: Lang): string {
  if ("forNow" in state) return uiText("closedForNow", lang);
  if (state.open) return uiText("openNow", lang).replace("{t}", clock(state.closes, lang));
  if (!state.opens) return uiText("closedNow", lang);
  const { inDays, day, min } = state.opens;
  const when = inDays === 0 ? clock(min, lang) : inDays === 1 ? `${uiText("tomorrow", lang)} ${clock(min, lang)}` : DAY_NAMES[lang][day];
  return uiText("closedOpens", lang).replace("{when}", when);
}

type Shown = { line: string; open: boolean } | null;

/**
 * Keeps the line up to date for components/OpenNow.tsx: now, then each minute. Returns the
 * function that stops it.
 */
export function watchOpen(week: Week, closed: { forNow?: boolean; on?: string }, lang: Lang, set: (next: (was: Shown) => Shown) => void, now = Date.now): () => void {
  const update = () => {
    const s = openState(week, now(), closed);
    const line = s && openLine(s, lang);
    // Same words as a minute ago: keep the same object, so nothing re-renders.
    set((was) => (s && line ? (was?.line === line ? was : { line, open: s.open }) : null));
  };
  // "Closed today" only comes with the live details: on a live site, wait a moment before saying
  // "open", so the line doesn't say open and then closed. Closed can show at once.
  const wait = openState(week, now(), closed)?.open && publishMeta.dataApiUrl && publishMeta.siteKey ? setTimeout(update, 1500) : (update(), undefined);
  const id = setInterval(update, 60_000);
  return () => {
    clearTimeout(wait);
    clearInterval(id);
  };
}
