import { createHmac } from "node:crypto";
import { z } from "zod";
import { deny, publicGuard, senderBucket, type PublicInput, type PublicResult } from "@/lib/cloud/public-guard";
import { newSecret, secretHashOf } from "@/lib/cloud/secret-token";
import type { PublicSite } from "@/lib/cloud/types";
import type { RateLimiter } from "@/lib/rate-limit";
import { keywordCheck } from "@/lib/safety/keywords";
import { BOOKING_PATH, bookingFragment } from "@/templates/site/src/lib/booking";
import { addDays, addisDate, addisToUtc, isDay, toMin } from "@/templates/site/src/lib/booking-time";
import type { BookingReadCache } from "./cache";
import { parseBookingNumber } from "./number";
import { cellRange, heldBy, heldCap, holdUntil, lastDay, offeredStart, openSlots, peak } from "./slots";
import { HOLDING } from "./status";
import type { Booking, BookingStore, PlaceRefusal } from "./types";

/**
 * The public booking API a published site calls: open times (worked out here from the owner's
 * setup and the booked places), a booking request, its status with the private link's secret, and
 * the customer's cancel. Same guards as orders (lib/cloud/public-guard.ts). A request holds places
 * until the owner confirms it, so floods are kept small: at most 2 open requests per sender and per
 * phone, requests may hold at most half of a day, holds lapse, and per-sender limits weigh how much
 * time a request takes. Allowances are spent only by requests that are really stored.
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
  /** The key senders' networks are hashed with (never stored in the clear). */
  senderSecret?: string;
  limits?: { perIpPerMinute?: number; perIpPerDay?: number; perSitePerDay?: number; openPerSender?: number };
  now?: () => number;
}

export const SECRET_LABEL = "gojo-booking";
const PHONE = /^[+\d][\d\s\-()]{5,20}$/;
/** A phone the caps and the block list can tell apart: at least 9 digits (Ethiopian numbers have 9 after 0 or 251). */
export const realPhone = (v: string) => PHONE.test(v) && v.replace(/\D/g, "").length >= 9;
/** Two weeks of days at most per request (the sheet's day picker; "Later dates" asks again). */
export const MAX_DAYS = 14;
/** Open (unconfirmed) requests one sender network, or one phone, may have per site. */
export const OPEN_PER_SENDER = 2;

/** A phone as compared: its last 9 digits ("+251 911 22 33 44" and "0911223344" are one phone). */
export const phoneNorm = (phone: string) => phone.replace(/\D/g, "").slice(-9);

/** The sender's network as stored: an HMAC with a server secret (IPv4, or an IPv6 /48). */
export const senderHash = (ip: string, secret: string) => createHmac("sha256", `gojo-booking-sender:${secret}`).update(senderBucket(ip)).digest("hex").slice(0, 32);

/** Per-sender limiter units: one per hour of the service per person (a day-long party costs more). */
export const units = (durationMin: number, people: number) => Math.max(1, Math.ceil(durationMin / 60)) * people;

/** The per-sender daily allowance in units; one request is charged at most all of it, so any real party fits once. */
export const UNITS_PER_DAY = 10;

/** The key senders' networks are hashed with: a server secret in production (never a default there). */
export function senderSecretOf(given: string | undefined): string {
  if (given) return given;
  // Production (not the local e2e run, which has no APP_DOMAIN) never falls back to a known key.
  const localTest = process.env.E2E === "1" && !process.env.APP_DOMAIN;
  if (process.env.NODE_ENV === "production" && !localTest) throw new Error("BETTER_AUTH_SECRET is needed to key booking senders");
  return "dev-only-booking-sender-key";
}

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
  phone: z.string().trim().refine(realPhone),
  note: z.string().trim().max(300).optional(),
  lang: z.enum(["en", "am"]).optional(),
});

const cancelBody = z.object({ t: z.string().max(64) });

const guard = (deps: PublicBookingDeps, input: PublicInput, write: boolean) => publicGuard(deps.site, input, { write });
const clock = (deps: PublicBookingDeps) => (deps.now ?? Date.now)();

/** What the booking page shows: never the customer's name, phone or note. */
export function publicBooking(b: Booking, cancelHours: number, now: number) {
  // A hold that has lapsed reads as expired even before the hourly job has marked it.
  const status = b.status === "requested" && b.expiresAt && b.expiresAt.getTime() <= now ? ("expired" as const) : b.status;
  return {
    number: b.number,
    status,
    service: { name: b.service.name, durationMin: b.service.durationMin, ...(b.service.price ? { price: b.service.price } : {}) },
    date: b.date,
    time: b.time,
    endTime: b.endTime,
    people: b.people,
    canCancel: status !== "expired" && HOLDING.includes(b.status) && b.startAt.getTime() > now + cancelHours * 3_600_000,
    cancelHours,
    cancelledBy: b.cancelledBy,
    /** An unconfirmed request's places go back at this moment if the business hasn't confirmed it. */
    expiresAt: status === "requested" ? (b.expiresAt?.toISOString() ?? null) : null,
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
  const today = addisDate(now);
  const last = lastDay(setup.settings, now);
  // Clamped to [today, last]: nothing past the horizon is read at all.
  const from = q.data.from && q.data.from > today ? q.data.from : today;
  const to = addDays(from, q.data.days - 1) < last ? addDays(from, q.data.days - 1) : last;
  const load = from > last ? new Map() : await deps.cache.load(g.site.projectId, { today, last }, from, to);
  const days = from > last ? [] : openSlots({ settings: setup.settings, durationMin: service.durationMin, people: 1, now, from, days: q.data.days, load });
  return {
    status: 200,
    body: {
      services: setup.services.map((s) => ({ key: s.key, name: s.name, durationMin: s.durationMin, ...(s.price ? { price: s.price } : {}) })),
      service: service.key,
      maxPeople: setup.settings.maxPeople,
      cancelHours: setup.settings.cancelHours,
      /** The last day customers can book ("Later dates" asks for the days after these). */
      lastDay: last,
      days,
    },
    allowOrigin: g.allowOrigin,
  };
}

/** The HTTP answer for a refusal the store gave. */
const REFUSED: Record<PlaceRefusal, [number, string]> = { full: [409, "full"], busy: [409, "busy"], sender: [429, "too_many_open"], phone: [429, "too_many_open"], blocked: [409, "refused"] };

export async function requestBooking(deps: PublicBookingDeps, input: PublicInput & { body: unknown }): Promise<PublicResult> {
  const g = await guard(deps, input, true);
  if (!g.ok) return g.result;
  const { site, allowOrigin } = g;
  const body = (input.body && typeof input.body === "object" ? input.body : {}) as Record<string, unknown>;
  // Bots fill the hidden field or post at once: accepted silently, nothing stored, no number.
  const elapsed = typeof body._ms === "number" ? body._ms : 0;
  if ((typeof body._hp === "string" && body._hp !== "") || elapsed < 1500) return { status: 202, body: { ok: true }, allowOrigin };
  const now = clock(deps);
  const day = addisDate(now);
  // The owner sees how many requests were refused today (written at most 30 times a minute per site).
  const refused = (status: number, error: string) => {
    void deps.limiter
      .hit(`booking:refusednote:${site.siteId}`, 30, 60_000)
      .then((r) => (r.allowed ? deps.store.noteRefused(site.projectId, day) : undefined))
      .catch(() => undefined);
    return deny(status, error, allowOrigin);
  };

  const ip = senderBucket(input.ip);
  // A first cheap per-sender limit before any database read.
  if (!(await deps.limiter.hit(`booking:ip:${site.siteId}:${ip}`, deps.limits?.perIpPerMinute ?? 5, 60_000)).allowed) return refused(429, "too_many");

  const parsed = requestBody.safeParse(body);
  if (!parsed.success) return deny(422, "invalid", allowOrigin, { field: String(parsed.error.issues[0]?.path[0] ?? "") });
  const b = parsed.data;
  if (keywordCheck([b.name, b.note ?? ""].join("\n")).length) return deny(422, "content", allowOrigin);

  const setup = await deps.store.publicSetup(site.projectId);
  const s = setup.settings;
  if (!s.enabled) return deny(409, "booking_off", allowOrigin);
  const service = setup.services.find((x) => x.key === b.service);
  if (!service) return deny(422, "invalid", allowOrigin, { field: "service" });
  if (b.people > s.maxPeople) return deny(422, "invalid", allowOrigin, { field: "people" });
  const startMin = toMin(b.time);
  // Only a time the sheet could have offered (hours, step, whole service inside a range, lead time, horizon, days off).
  if (!offeredStart(s, b.date, startMin, service.durationMin, now)) return deny(409, "not_open", allowOrigin);

  // Weighted by how much time it takes (a long party costs more of a sender's day), but one request
  // is charged at most the whole allowance, so a big party can always book once. These units are
  // spent before the room check (a sender probing full times uses up their own day).
  const perDay = deps.limits?.perIpPerDay ?? UNITS_PER_DAY;
  if (!(await deps.limiter.hit(`booking:ipday:${site.siteId}:${ip}`, perDay, 86_400_000, Math.min(units(service.durationMin, b.people), perDay))).allowed) return refused(429, "too_many");

  // Room next, read fresh: a time that is already taken spends none of the site's or the plan's allowance.
  const cap = heldCap(s, b.date);
  const { from, to } = cellRange(startMin, service.durationMin);
  const load = (await deps.store.load(site.projectId, b.date, b.date)).get(b.date);
  if (peak(load?.cells, from, to) + b.people > s.capacity) return refused(409, "full");
  if ((load?.held ?? 0) + heldBy(startMin, service.durationMin, b.people) > cap) return refused(409, "busy");

  // The plan's monthly allowance counted from bookings really stored (refused ones cost nothing).
  const plan = deps.entitlements ? await deps.entitlements(site.ownerId) : null;
  if (plan && (await deps.store.countSince(site.projectId, new Date(now - 30 * 86_400_000))) >= plan.answersPerMonth) return refused(429, "plan_limit");
  // One sender can use at most a tenth of the site's monthly bookings (as orders).
  if (plan && !(await deps.limiter.hit(`booking:ipmonth:${site.siteId}:${ip}`, Math.max(5, Math.floor(plan.answersPerMonth / 10)), 30 * 86_400_000)).allowed) return refused(429, "too_many");
  if (!(await deps.limiter.hit(`booking:site:${site.siteId}`, deps.limits?.perSitePerDay ?? 200, 86_400_000)).allowed) return refused(429, "too_many");

  const { token, hash } = newSecret(SECRET_LABEL);
  const placed = await deps.store.place({
    projectId: site.projectId,
    tokenHash: hash,
    service: { key: service.key, name: service.name, durationMin: service.durationMin, price: service.price },
    date: b.date,
    startMin,
    people: b.people,
    capacity: s.capacity,
    heldCap: cap,
    expiresAt: holdUntil(s, addisToUtc(b.date, startMin), now),
    sender: senderHash(input.ip, senderSecretOf(deps.senderSecret)),
    phoneNorm: phoneNorm(b.phone),
    maxOpen: deps.limits?.openPerSender ?? OPEN_PER_SENDER,
    lang: b.lang ?? null,
    contact: { name: b.name, phone: b.phone, note: b.note || null },
  });
  deps.cache.forget(site.projectId);
  if (!placed.ok) return refused(...REFUSED[placed.reason]);
  const booking = placed.booking;
  deps.notify?.("requested", booking, site);
  const first = deps.firstLang ? await deps.firstLang(site) : "en";
  const lang = b.lang ?? first;
  const path = `${lang === first ? "" : `/${lang}`}${BOOKING_PATH}`;
  return {
    status: 201,
    body: { token, trackUrl: `${allowOrigin}${path}${bookingFragment(booking.number, token)}`, pageUrl: `${allowOrigin}${path}`, ...publicBooking(booking, s.cancelHours, now) },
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
