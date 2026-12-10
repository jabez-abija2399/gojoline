import { addDays, addisDate, addisMinutes, ethiopianClock, standardClock, toMin, weekdayOf, WEEKDAYS, type Weekday } from "./booking-time";
import { uiText } from "./i18n";
import type { Lang, Week } from "./types";

/*
 * Whether the business is open right now, from the weekly hours the owner set (Addis Ababa time,
 * which has no daylight saving). Worked out in the visitor's browser after the page loads, since
 * the page itself is made once at publish time. Pure, for tests: `now` is a moment in UTC ms.
 */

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
  const today = addisDate(now);
  const min = addisMinutes(now);
  const closedToday = closed?.on === today;
  if (!closedToday) {
    // Still open from last night.
    const y = week[weekdayOf(addDays(today, -1))];
    if (y && closed?.on !== addDays(today, -1)) {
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
    const day = addDays(today, i);
    const h = week[weekdayOf(day)];
    if (h === undefined) return { open: false };
    if (day === closed?.on) continue;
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

/** Whether a week has any day set (otherwise there is nothing to work out). */
export function hasWeek(week: Week | undefined): week is Week {
  return Boolean(week && WEEKDAYS.some((d) => week[d] !== undefined));
}
