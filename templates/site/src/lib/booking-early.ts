import { BOOKING_NUMBER, BOOKING_TOKEN } from "./booking";
import { publishMeta } from "./meta";
import type { TrackedBooking } from "./booking-api";

/*
 * Locked: the booking page's status request, started as soon as the page's script runs (and, on
 * published sites, by the page's own tiny `booking-early.js` before that), so it doesn't wait for
 * the page's own chunk. Only sites with a booking section carry this (components/Booking.tsx).
 */

let early: { number: string; res: Promise<Response | null> } | null = null;

/** What the page's own tiny script started, and the booking it already read (and showed: lib/status-paint.ts). */
type Started = { n: string; r: Promise<Response | null>; d?: TrackedBooking };
const fromPage = (): Started | undefined => (typeof window !== "undefined" ? (window as unknown as { __gojoBooking?: Started }).__gojoBooking : undefined);

/** The booking the early script already read for this number, if it has. */
export function earlyBooking(number: string): TrackedBooking | undefined {
  const started = fromPage();
  return started?.n === number && started.d?.number === number ? started.d : undefined;
}

/** The link's #n=…&t=… (the fragment never reaches a server). */
export function linkBooking(hash: string): { number: string; token: string } | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const number = p.get("n")?.toUpperCase();
  const token = p.get("t");
  return number && token && BOOKING_NUMBER.test(number) && BOOKING_TOKEN.test(token) ? { number, token } : null;
}

/** Starts the status request for the booking in the link (once). */
export function startBookingFetch(hash: string): void {
  const b = linkBooking(hash);
  const started = fromPage();
  if (!early && b && started?.n === b.number) early = { number: b.number, res: started.r };
  if (early || !b || !publishMeta.dataApiUrl || !publishMeta.siteId || !publishMeta.siteKey) return;
  const url = `${publishMeta.dataApiUrl}/api/public/sites/${publishMeta.siteId}/bookings/${encodeURIComponent(b.number)}`;
  early = { number: b.number, res: fetch(url, { headers: { "X-Site-Key": publishMeta.siteKey, "X-Booking-Token": b.token }, cache: "no-store" }).catch(() => null) };
}

/** The early request for this booking, if one was started (handed over once). */
export function takeEarlyBooking(number: string): Promise<Response | null> | null {
  const e = early;
  early = null;
  return e && e.number === number ? e.res : null;
}

let slotsEarly: { service: string; res: Promise<Response | null> } | null = null;

/**
 * The open-times request, started by the tap that opens the booking sheet (from the page's own
 * script), so it runs while the sheet's code downloads instead of after it.
 */
export function startSlotsFetch(service: string): void {
  if (!publishMeta.dataApiUrl || !publishMeta.siteId || !publishMeta.siteKey) return;
  const q = new URLSearchParams({ key: publishMeta.siteKey, ...(service ? { service } : {}), days: "14" });
  slotsEarly = { service, res: fetch(`${publishMeta.dataApiUrl}/api/public/sites/${publishMeta.siteId}/bookings/slots?${q}`, { cache: "no-store" }).catch(() => null) };
}

/** The tap's open-times request for this service, if one was started (handed over once). */
export function takeEarlySlots(service: string): Promise<Response | null> | null {
  const e = slotsEarly;
  slotsEarly = null;
  return e && e.service === service ? e.res : null;
}
