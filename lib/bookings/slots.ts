import { addDays, addisDate, addisToUtc, CELL_MIN, CELLS_PER_DAY, fromMin, toMin, weekdayOf } from "@/templates/site/src/lib/booking-time";
import type { BookingSettings } from "./settings";

/**
 * Open times, worked out on the server (pure). A day is 288 cells of 5 minutes; each booking adds
 * its people to the cells it covers (its `load`). A time is open when it starts on the step grid of
 * one of the day's ranges, the whole service fits inside that range (a service never runs over a
 * lunch break or past closing), it is at least the lead time away and within the horizon, the day
 * isn't a day off, and every cell it covers has room for the party. Unconfirmed requests may hold
 * at most half of a day's capacity-minutes (a flood of requests can't close a diary); past that the
 * day is "busy". Addis Ababa has no daylight saving, so a local day is always 24 hours.
 */

/** One day's booked places: people per cell, and people × minutes held by unconfirmed requests. */
export interface DayLoad {
  cells: number[];
  held: number;
}

export interface DaySlots {
  date: string;
  slots: { t: string; left: number }[];
  /** Open that day, but every time is taken. */
  full?: true;
  /** Open that day, but unconfirmed requests already hold half of it: call the shop. */
  busy?: true;
}

/** The share of a day's capacity-minutes unconfirmed requests may hold. */
export const HOLD_SHARE = 0.5;

/** The cells [from, to) a booking at `startMin` for `durationMin` covers. */
export function cellRange(startMin: number, durationMin: number): { from: number; to: number } {
  return { from: Math.floor(startMin / CELL_MIN), to: Math.ceil((startMin + durationMin) / CELL_MIN) };
}

/** People × minutes a request holds (as counted against the day's hold share). */
export const heldBy = (startMin: number, durationMin: number, people: number) => {
  const { from, to } = cellRange(startMin, durationMin);
  return people * (to - from) * CELL_MIN;
};

/** The most people already booked in any of the cells. */
export function peak(cells: readonly number[] | undefined, from: number, to: number): number {
  let max = 0;
  for (let i = from; i < to; i++) max = Math.max(max, cells?.[i] ?? 0);
  return max;
}

export const emptyDay = () => new Array<number>(CELLS_PER_DAY).fill(0);

/** The last day customers can book (today counts as day 0). */
export const lastDay = (s: BookingSettings, now: number) => addDays(addisDate(now), s.horizonDays);

/** People × minutes unconfirmed requests may hold on a day: half its open minutes times its capacity. */
export function heldCap(s: BookingSettings, day: string): number {
  if (s.daysOff.includes(day)) return 0;
  const open = (s.hours[weekdayOf(day)] ?? []).reduce((n, r) => n + toMin(r.to) - toMin(r.from), 0);
  return Math.floor(open * s.capacity * HOLD_SHARE);
}

/** Start times (minutes) on the day's grid where the service fits inside a range, before load and lead time. */
export function gridStarts(s: BookingSettings, day: string, durationMin: number): number[] {
  if (s.daysOff.includes(day)) return [];
  const out: number[] = [];
  for (const r of s.hours[weekdayOf(day)] ?? []) {
    const end = toMin(r.to);
    for (let t = toMin(r.from); t + durationMin <= end; t += s.stepMin) out.push(t);
  }
  return out.sort((a, b) => a - b);
}

/** Whether a start is one the customer could have been offered (grid, range, lead time, horizon, day off). */
export function offeredStart(s: BookingSettings, day: string, startMin: number, durationMin: number, now: number): boolean {
  if (day < addisDate(now) || day > lastDay(s, now)) return false;
  if (addisToUtc(day, startMin) < now + s.leadHours * 3_600_000) return false;
  return gridStarts(s, day, durationMin).includes(startMin);
}

/** When an unconfirmed request lets its places go: after the hold time, or at its start minus the lead time, whichever is first. */
export function holdUntil(s: BookingSettings, startAt: number, now: number): Date {
  return new Date(Math.min(now + s.holdHours * 3_600_000, startAt - s.leadHours * 3_600_000));
}

/**
 * The open times of `days` days from `from` (never before today, never past the horizon), each with
 * how many places are left for this service's whole length (never more than one booking may take,
 * so the exact occupancy isn't shown). Days with nothing open are kept (closed, full or busy).
 */
export function openSlots(input: { settings: BookingSettings; durationMin: number; people: number; now: number; from: string; days: number; load: ReadonlyMap<string, DayLoad> }): DaySlots[] {
  const { settings: s, durationMin, people, now } = input;
  const today = addisDate(now);
  const first = input.from < today ? today : input.from;
  const last = lastDay(s, now);
  const out: DaySlots[] = [];
  const earliest = now + s.leadHours * 3_600_000;
  for (let i = 0; i < input.days; i++) {
    const day = addDays(first, i);
    if (day > last) break;
    const load = input.load.get(day);
    const slots: DaySlots["slots"] = [];
    let offered = 0;
    const busy = (load?.held ?? 0) + people * Math.ceil(durationMin / CELL_MIN) * CELL_MIN > heldCap(s, day);
    for (const t of gridStarts(s, day, durationMin)) {
      if (addisToUtc(day, t) < earliest) continue;
      offered++;
      if (busy) continue;
      const { from, to } = cellRange(t, durationMin);
      const left = s.capacity - peak(load?.cells, from, to);
      if (left >= people) slots.push({ t: fromMin(t), left: Math.min(left, s.maxPeople) });
    }
    out.push(offered > 0 && slots.length === 0 ? { date: day, slots, ...(busy ? { busy: true as const } : { full: true as const }) } : { date: day, slots });
  }
  return out;
}
