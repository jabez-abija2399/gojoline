import { z } from "zod";
import { serviceKey } from "@/templates/site/src/lib/booking-keys";
import { CELL_MIN, isDay, toMin, WEEKDAYS, type Weekday } from "@/templates/site/src/lib/booking-time";

/**
 * The owner's booking setup (dashboard → Business info → Bookings): when customers can book, in
 * what steps, how many at once, and what. Times are Addis Ababa local ("HH:MM", 24 h; "24:00" ends
 * a day). Checked again whenever it is read, so a bad row never reaches the slot maths.
 */

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, "time");
const fiveMinutes = (v: string) => toMin(v) % CELL_MIN === 0;

const range = z
  .object({ from: clock, to: clock })
  .strict()
  .refine((r) => fiveMinutes(r.from) && fiveMinutes(r.to), { message: "five" })
  .refine((r) => toMin(r.from) < toMin(r.to), { message: "order" });

/** Up to four ranges a day (morning and afternoon around a lunch break, say), not overlapping. */
const dayRanges = z
  .array(range)
  .max(4)
  .refine((rs) => [...rs].sort((a, b) => toMin(a.from) - toMin(b.from)).every((r, i, all) => i === 0 || toMin(all[i - 1]!.to) <= toMin(r.from)), { message: "overlap" });

export { STEPS } from "./steps";
import { STEPS } from "./steps";

export const bookingSettingsSchema = z
  .object({
    enabled: z.boolean(),
    hours: z.object(Object.fromEntries(WEEKDAYS.map((d) => [d, dayRanges])) as Record<Weekday, typeof dayRanges>).strict(),
    /** Start times every N minutes from the start of each range. */
    stepMin: z.number().int().refine((v) => (STEPS as readonly number[]).includes(v), { message: "step" }),
    /** People (chairs, tables, guides) at the same time. */
    capacity: z.number().int().min(1).max(50),
    /** Most people one booking can be for. */
    maxPeople: z.number().int().min(1).max(20),
    /** Bookings start at least this many hours from now. */
    leadHours: z.number().int().min(0).max(168),
    /** How many days ahead customers can book. */
    horizonDays: z.number().int().min(1).max(90),
    /** Customers can cancel on their booking page until this many hours before the start. */
    cancelHours: z.number().int().min(0).max(168),
    /** An unconfirmed request holds its places this many hours at most (or until its start minus the lead time). */
    holdHours: z.number().int().min(2).max(72).default(24),
    /** Days off and holidays (Addis dates). */
    daysOff: z.array(z.string().refine(isDay, "date")).max(60),
  })
  .strict()
  .refine((s) => s.maxPeople <= s.capacity, { message: "people", path: ["maxPeople"] });

export type BookingSettings = z.infer<typeof bookingSettingsSchema>;

const text = (max: number) => z.string().trim().max(max);
const name = z
  .object({ en: text(60).optional(), am: text(60).optional() })
  .strict()
  .refine((n) => Boolean(n.en || n.am), { message: "name" });

export const bookingServiceSchema = z
  .object({
    name,
    durationMin: z.number().int().min(CELL_MIN).max(480).multipleOf(CELL_MIN),
    price: z.object({ amountMinor: z.number().int().min(0).max(1_000_000_000), currency: z.enum(["ETB", "USD"]) }).strict().nullable().optional(),
    /** Kept from the site's own `id` when imported (so the page's service finds it). */
    id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(40).optional(),
  })
  .strict();

export type BookingServiceInput = z.infer<typeof bookingServiceSchema>;

export interface BookingService {
  key: string;
  name: { en?: string; am?: string };
  durationMin: number;
  price: { amountMinor: number; currency: "ETB" | "USD" } | null;
}

export const bookingSetupSchema = z
  .object({ settings: bookingSettingsSchema, services: z.array(bookingServiceSchema).max(30) })
  .strict()
  .refine((s) => !s.settings.enabled || s.services.length > 0, { message: "services", path: ["services"] });

/** A sensible start: weekdays 9 to 12 and 1 to 5, Saturday mornings, 30-minute steps, one at a time. */
export const DEFAULT_SETTINGS: BookingSettings = {
  enabled: false,
  hours: { mon: [{ from: "09:00", to: "12:00" }, { from: "13:00", to: "17:00" }], tue: [{ from: "09:00", to: "12:00" }, { from: "13:00", to: "17:00" }], wed: [{ from: "09:00", to: "12:00" }, { from: "13:00", to: "17:00" }], thu: [{ from: "09:00", to: "12:00" }, { from: "13:00", to: "17:00" }], fri: [{ from: "09:00", to: "12:00" }, { from: "13:00", to: "17:00" }], sat: [{ from: "09:00", to: "12:00" }], sun: [] },
  stepMin: 30,
  capacity: 1,
  maxPeople: 1,
  leadHours: 2,
  horizonDays: 30,
  cancelHours: 2,
  holdHours: 24,
  daysOff: [],
};

/** Stored settings, checked again (a bad row reads as the defaults, switched off). */
export function parseSettings(raw: unknown): BookingSettings {
  const r = bookingSettingsSchema.safeParse(raw);
  return r.success ? r.data : DEFAULT_SETTINGS;
}

/** Services as saved: each with its key (its id, else its name), repeats of a key get -2, -3. */
export function keyServices(input: BookingServiceInput[]): BookingService[] {
  const used = new Set<string>();
  return input.map((s) => {
    const base = serviceKey({ id: s.id, name: s.name }).slice(0, 60).replace(/-+$/, "");
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}-${n}`;
    used.add(key);
    return { key, name: { ...(s.name.en ? { en: s.name.en } : {}), ...(s.name.am ? { am: s.name.am } : {}) }, durationMin: s.durationMin, price: s.price ?? null };
  });
}
