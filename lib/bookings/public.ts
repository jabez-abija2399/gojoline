import { z } from "zod";
import { deny, publicGuard, senderBucket, type PublicInput, type PublicResult } from "@/lib/cloud/public-guard";
import { newSecret, secretHashOf } from "@/lib/cloud/secret-token";
import type { PublicSite } from "@/lib/cloud/types";
import type { RateLimiter } from "@/lib/rate-limit";
import { keywordCheck } from "@/lib/safety/keywords";
import { BOOKING_PATH, bookingFragment } from "@/templates/site/src/lib/booking";
import { addDays, addisDate, isDay, toMin } from "@/templates/site/src/lib/booking-time";
import type { BookingReadCache } from "./cache";
import { parseBookingNumber } from "./number";
import { offeredStart, openSlots } from "./slots";
import { HOLDING } from "./status";
import type { Booking, BookingStore } from "./types";

/**
 * The public booking API a published site calls: open times (worked out here from the owner's
 * setup and the booked places), a booking request, its status with the private link's secret, and
 * the customer's cancel. Same guards as orders (lib/cloud/public-guard.ts); limits count only
 * requests that passed every check.
 */
export interface PublicBookingDeps {
  store: BookingStore;
  cache: BookingReadCache;
  limiter: RateLimiter;
  site: (projectId: string) => Promise<PublicSite | null>;
  /** Monthly answer allowance and Telegram alerts by the owner's plan (bookings count as answers). */
  entitlements?: (userId: string) => Promise<{ answersPerMonth: number; telegramNotify: boolean }>;
  /** Tells the owner (after the answer; never fails the request). */
  notify?: (event: "requested" | "cancelled", booking: Booking, site: PublicSite) => void;
  /** The site's first language (served without a prefix), for the booking page's address. */
  firstLang?: (site: PublicSite) => Promise<"en" | "am">;
  limits?: { perIpPerMinute?: number; perIpPerDay?: number; perSitePerDay?: number };
  now?: () => number;
}

export const SECRET_LABEL = "gojo-booking";
const PHONE = /^[+\d][\d\s\-()]{5,20}$/;
/** Two weeks of days at most per request (the sheet's day picker). */
export const MAX_DAYS = 14;

const slotsQuery = z.object({
  key: z.string().max(64).optional(),
  service: z.string().max(64).optional(),
  from: z.string().refine(isDay).optional(),
  days: z.coerce.number().int().min(1).max(MAX_DAYS).default(MAX_DAYS),
});

const requestBody = z.object({
  service: z.string().min(1).max(64),
  date: z.string().refine(isDay),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  people: z.number().int().min(1).max(50),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().regex(PHONE),
  note: z.string().trim().max(300).optional(),
  lang: z.enum(["en", "am"]).optional(),
});

const cancelBody = z.object({ t: z.string().max(64) });

const guard = (deps: PublicBookingDeps, input: PublicInput, write: boolean) => publicGuard(deps.site, input, { write });
const clock = (deps: PublicBookingDeps) => (deps.now ?? Date.now)();

/** What the booking page shows: never the customer's name, phone or note. */
export function publicBooking(b: Booking, cancelHours: number, now: number) {
  return {
    number: b.number,
    status: b.status,
    service: { name: b.service.name, durationMin: b.service.durationMin, ...(b.service.price ? { price: b.service.price } : {}) },
    date: b.date,
    time: b.time,
    endTime: b.endTime,
    people: b.people,
    canCancel: HOLDING.includes(b.status) && b.startAt.getTime() > now + cancelHours * 3_600_000,
    cancelledBy: b.cancelledBy,
  };
}

export async function openTimes(deps: PublicBookingDeps, input: PublicInput & { query: Record<string, string> }): Promise<PublicResult> {
  const g = await guard(deps, input, true);
  if (!g.ok) return g.result;
  if (!(await deps.limiter.hit(`booking:slots:${g.site.siteId}:${senderBucket(input.ip)}`, 60, 60_000)).allowed) return deny(429, "too_many", g.allowOrigin);
  const q = slotsQuery.safeParse(input.query);
  if (!q.success) return deny(400, "invalid", g.allowOrigin);
  const setup = await deps.cache.setup(g.site.projectId);
  if (!setup.settings.enabled || setup.services.length === 0) return deny(409, "booking_off", g.allowOrigin);
  const service = setup.services.find((s) => s.key === q.data.service) ?? setup.services[0]!;
  const now = clock(deps);
  const from = q.data.from && q.data.from > addisDate(now) ? q.data.from : addisDate(now);
  const load = await deps.cache.load(g.site.projectId, from, addDays(from, q.data.days - 1));
  const days = openSlots({ settings: setup.settings, durationMin: service.durationMin, people: 1, now, from, days: q.data.days, load });
  return {
    status: 200,
    body: {
      services: setup.services.map((s) => ({ key: s.key, name: s.name, durationMin: s.durationMin, ...(s.price ? { price: s.price } : {}) })),
      service: service.key,
      maxPeople: setup.settings.maxPeople,
      days,
    },
    allowOrigin: g.allowOrigin,
  };
}

export async function requestBooking(deps: PublicBookingDeps, input: PublicInput & { body: unknown }): Promise<PublicResult> {
  const g = await guard(deps, input, true);
  if (!g.ok) return g.result;
  const { site, allowOrigin } = g;
  const body = (input.body && typeof input.body === "object" ? input.body : {}) as Record<string, unknown>;
  // Bots fill the hidden field or post at once: accepted silently, nothing stored, no number.
  const elapsed = typeof body._ms === "number" ? body._ms : 0;
  if ((typeof body._hp === "string" && body._hp !== "") || elapsed < 1500) return { status: 202, body: { ok: true }, allowOrigin };

  const ip = senderBucket(input.ip);
  const [byIp, byIpDay] = await Promise.all([
    deps.limiter.hit(`booking:ip:${site.siteId}:${ip}`, deps.limits?.perIpPerMinute ?? 5, 60_000),
    deps.limiter.hit(`booking:ipday:${site.siteId}:${ip}`, deps.limits?.perIpPerDay ?? 20, 86_400_000),
  ]);
  if (!byIp.allowed || !byIpDay.allowed) return deny(429, "too_many", allowOrigin);

  const parsed = requestBody.safeParse(body);
  if (!parsed.success) return deny(422, "invalid", allowOrigin, { field: String(parsed.error.issues[0]?.path[0] ?? "") });
  const b = parsed.data;
  if (keywordCheck([b.name, b.note ?? ""].join("\n")).length) return deny(422, "content", allowOrigin);

  const setup = await deps.store.publicSetup(site.projectId);
  if (!setup.settings.enabled) return deny(409, "booking_off", allowOrigin);
  const service = setup.services.find((s) => s.key === b.service);
  if (!service) return deny(422, "invalid", allowOrigin, { field: "service" });
  if (b.people > setup.settings.maxPeople) return deny(422, "invalid", allowOrigin, { field: "people" });
  const now = clock(deps);
  const startMin = toMin(b.time);
  // Only a time the sheet could have offered (hours, step, whole service inside a range, lead time, horizon, days off).
  if (!offeredStart(setup.settings, b.date, startMin, service.durationMin, now)) return deny(409, "not_open", allowOrigin);

  const plan = deps.entitlements ? await deps.entitlements(site.ownerId) : null;
  if (!(await deps.limiter.hit(`booking:site:${site.siteId}`, deps.limits?.perSitePerDay ?? 200, 86_400_000)).allowed) return deny(429, "too_many", allowOrigin);
  if (plan) {
    const perIpMonth = Math.max(5, Math.floor(plan.answersPerMonth / 10));
    if (!(await deps.limiter.hit(`booking:ipmonth:${site.siteId}:${ip}`, perIpMonth, 30 * 86_400_000)).allowed) return deny(429, "too_many", allowOrigin);
    if (!(await deps.limiter.hit(`booking:month:${site.siteId}`, plan.answersPerMonth, 30 * 86_400_000)).allowed) return deny(429, "plan_limit", allowOrigin);
  }

  const { token, hash } = newSecret(SECRET_LABEL);
  const booking = await deps.store.place({
    projectId: site.projectId,
    tokenHash: hash,
    service: { key: service.key, name: service.name, durationMin: service.durationMin, price: service.price },
    date: b.date,
    startMin,
    people: b.people,
    capacity: setup.settings.capacity,
    lang: b.lang ?? null,
    contact: { name: b.name, phone: b.phone, note: b.note || null },
  });
  deps.cache.forget(site.projectId);
  if (!booking) return deny(409, "full", allowOrigin);
  deps.notify?.("requested", booking, site);
  const first = deps.firstLang ? await deps.firstLang(site) : "en";
  const lang = b.lang ?? first;
  const path = `${lang === first ? "" : `/${lang}`}${BOOKING_PATH}`;
  return {
    status: 201,
    body: { token, trackUrl: `${allowOrigin}${path}${bookingFragment(booking.number, token)}`, pageUrl: `${allowOrigin}${path}`, ...publicBooking(booking, setup.settings.cancelHours, now) },
    allowOrigin,
  };
}

export async function trackBooking(deps: PublicBookingDeps, input: PublicInput & { number: string; token: unknown }): Promise<PublicResult> {
  const g = await guard(deps, input, false);
  if (!g.ok) return g.result;
  if (!(await deps.limiter.hit(`booking:track:${g.site.siteId}:${senderBucket(input.ip)}`, 60, 60_000)).allowed) return deny(429, "too_many", g.allowOrigin);
  const seq = parseBookingNumber(input.number);
  const hash = secretHashOf(SECRET_LABEL, input.token);
  // A wrong number and a wrong secret look the same.
  const booking = seq && hash ? await deps.store.byToken(g.site.projectId, seq, hash) : null;
  if (!booking) return deny(404, "not_found", g.allowOrigin);
  const setup = await deps.cache.setup(g.site.projectId);
  return { status: 200, body: publicBooking(booking, setup.settings.cancelHours, clock(deps)), allowOrigin: g.allowOrigin };
}

export async function cancelByCustomer(deps: PublicBookingDeps, input: PublicInput & { number: string; body: unknown }): Promise<PublicResult> {
  const g = await guard(deps, input, false);
  if (!g.ok) return g.result;
  if (!(await deps.limiter.hit(`booking:cancel:${g.site.siteId}:${senderBucket(input.ip)}`, 10, 60_000)).allowed) return deny(429, "too_many", g.allowOrigin);
  const parsed = cancelBody.safeParse(input.body);
  const seq = parseBookingNumber(input.number);
  const hash = parsed.success ? secretHashOf(SECRET_LABEL, parsed.data.t) : null;
  if (!seq || !hash) return deny(404, "not_found", g.allowOrigin);
  const setup = await deps.store.publicSetup(g.site.projectId);
  const now = clock(deps);
  const r = await deps.store.customerCancel(g.site.projectId, seq, hash, new Date(now + setup.settings.cancelHours * 3_600_000));
  if (!r.ok) return r.error === "not_found" ? deny(404, "not_found", g.allowOrigin) : deny(409, r.error, g.allowOrigin, { status: r.status ?? null });
  deps.cache.forget(g.site.projectId);
  deps.notify?.("cancelled", r.booking, g.site);
  return { status: 200, body: publicBooking(r.booking, setup.settings.cancelHours, now), allowOrigin: g.allowOrigin };
}
