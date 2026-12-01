import { BASE } from "./base";
import { BOOKING_NUMBER, BOOKING_TOKEN } from "./booking";
import { linkBooking, takeEarlyBooking, takeEarlySlots } from "./booking-early";
import { publishMeta } from "./meta";
import type { Lang, Price, Text } from "./types";

/*
 * Locked: the site's link to Gojoline's booking API (loaded with the booking sheet and the booking
 * page, never with the page itself). Open times are worked out on the server from the owner's
 * hours and existing bookings; the browser only asks and shows them.
 */

/** The booking API of this site, or null (live preview, template demos: chat and call instead). */
export function bookingApi(): string | null {
  return publishMeta.dataApiUrl && publishMeta.siteId && publishMeta.siteKey ? `${publishMeta.dataApiUrl}/api/public/sites/${publishMeta.siteId}/bookings` : null;
}

export interface BookableService {
  key: string;
  name: Text;
  durationMin: number;
  price?: Price;
}

export interface OpenDay {
  date: string;
  /** Start times ("HH:MM", Addis Ababa) and how many places are left at each. */
  slots: { t: string; left: number }[];
  /** Open that day, but every time is taken. */
  full?: boolean;
  /** Open that day, but requests waiting to be confirmed already hold half of it: call the business. */
  busy?: boolean;
}

export interface OpenTimes {
  services: BookableService[];
  service: string;
  /** Most people one booking can be for (1: the sheet doesn't ask). */
  maxPeople: number;
  /** Customers can cancel on their booking page until this many hours before. */
  cancelHours: number;
  /** The last day customers can book ("Later dates" stops there). */
  lastDay: string;
  days: OpenDay[];
}

export type SlotsResult = { ok: true; data: OpenTimes } | { ok: false; kind: "off" | "down" };

export async function fetchSlots(service: string | null, from?: string): Promise<SlotsResult> {
  const api = bookingApi();
  // No booking API (live preview, template demos): online booking isn't available here.
  if (!api) return { ok: false, kind: "off" };
  const q = new URLSearchParams({ key: publishMeta.siteKey!, ...(service ? { service } : {}), ...(from ? { from } : {}), days: "14" });
  try {
    // The request the tap started (lib/booking-early.ts), else a plain GET with the key in the
    // address (no preflight); open times change, so never from the browser's cache.
    const early = from ? null : takeEarlySlots(service ?? "");
    const res = await (early ?? fetch(`${api}/slots?${q}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) }));
    if (!res) return { ok: false, kind: "down" };
    if (res.status === 409 || res.status === 404) return { ok: false, kind: "off" };
    if (!res.ok) return { ok: false, kind: "down" };
    const data = (await res.json()) as OpenTimes;
    return Array.isArray(data.services) && Array.isArray(data.days) && data.services.length ? { ok: true, data } : { ok: false, kind: "off" };
  } catch {
    return { ok: false, kind: "down" };
  }
}

export interface PlacedBooking {
  number: string;
  token: string;
  /** When the request lets its time go if the business hasn't confirmed it. */
  expiresAt: string | null;
  /** The booking page with its secret: for the customer only. */
  trackUrl: string;
  /** The booking page without the secret: safe to put in a chat message. */
  pageUrl: string;
}

export interface BookingRequest {
  service: string;
  date: string;
  time: string;
  people: number;
  name: string;
  phone: string;
  note: string;
}

export type PlaceResult = ({ ok: true } & PlacedBooking) | { ok: false; kind: "full" | "busy" | "many" | "refused" | "down" } | { ok: false; kind: "field"; field: string };

export async function placeBooking(b: BookingRequest, lang: Lang): Promise<PlaceResult> {
  const api = bookingApi();
  if (!api) return { ok: false, kind: "down" };
  try {
    const res = await fetch(api, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Site-Key": publishMeta.siteKey! },
      body: JSON.stringify({ service: b.service, date: b.date, time: b.time, people: b.people, name: b.name.trim(), phone: b.phone.trim(), ...(b.note.trim() ? { note: b.note.trim() } : {}), lang, _hp: "", _ms: Math.round(performance.now()) }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as Partial<PlacedBooking> & { error?: string; field?: string };
    if (res.status === 201 && body.number && body.token && body.trackUrl && body.pageUrl) {
      remember(body.number, body.token);
      return { ok: true, number: body.number, token: body.token, trackUrl: body.trackUrl, pageUrl: body.pageUrl, expiresAt: typeof body.expiresAt === "string" ? body.expiresAt : null };
    }
    // Taken a moment ago, or no longer open (the hours changed): choose again.
    if (res.status === 409 && (body.error === "full" || body.error === "not_open")) return { ok: false, kind: "full" };
    // Requests waiting to be confirmed already hold half that day.
    if (res.status === 409 && body.error === "busy") return { ok: false, kind: "busy" };
    // Two requests from this phone or network still wait for the business.
    if (res.status === 429 && body.error === "too_many_open") return { ok: false, kind: "many" };
    if (res.status === 409 && body.error === "refused") return { ok: false, kind: "refused" };
    if (res.status === 422 && body.error === "invalid" && typeof body.field === "string" && ["name", "phone", "people"].includes(body.field)) return { ok: false, kind: "field", field: body.field };
    if (res.status === 422 && body.error === "content") return { ok: false, kind: "field", field: "note" };
    return { ok: false, kind: "down" };
  } catch {
    return { ok: false, kind: "down" };
  }
}

const RECENT = () => `gojo-bookings:${BASE}`;

/** The last few bookings from this browser, so the booking page opens without the link. */
function remember(number: string, token: string) {
  try {
    const list = recentBookings().filter((o) => o.number !== number);
    localStorage.setItem(RECENT(), JSON.stringify([{ number, token }, ...list].slice(0, 5)));
  } catch {
    // Storage off: the link on screen still works.
  }
}

export function recentBookings(): { number: string; token: string }[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT()) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((o): o is { number: string; token: string } => typeof o?.number === "string" && typeof o?.token === "string" && BOOKING_NUMBER.test(o.number) && BOOKING_TOKEN.test(o.token)) : [];
  } catch {
    return [];
  }
}

/** The booking the page should show: the link's fragment, else the latest from this browser. */
export function bookingFromLocation(loc: Pick<Location, "hash">): { number: string; token: string } | null {
  const o = linkBooking(loc.hash);
  if (o) {
    remember(o.number, o.token);
    return o;
  }
  return recentBookings()[0] ?? null;
}

export interface TrackedBooking {
  number: string;
  status: "requested" | "confirmed" | "done" | "no_show" | "cancelled" | "expired";
  service: { name: Text; durationMin: number; price?: Price };
  date: string;
  time: string;
  endTime: string;
  people: number;
  /** The customer can still cancel here (until the shop's cut-off before the start). */
  canCancel: boolean;
  /** Who cancelled, when it is cancelled. */
  cancelledBy: "owner" | "customer" | null;
  /** The cut-off for cancelling here, in hours before the start. */
  cancelHours: number;
  /** An unconfirmed request's time goes back at this moment if it isn't confirmed. */
  expiresAt: string | null;
}

export type TrackResult = { ok: true; booking: TrackedBooking } | { ok: false; kind: "not_found" | "down" | "late" };

export async function fetchBooking(number: string, token: string): Promise<TrackResult> {
  const api = bookingApi();
  if (!api) return { ok: false, kind: "down" };
  try {
    // The request the page started early (lib/booking-early.ts), else a new one. The secret goes in
    // a header, never the address (addresses end up in logs).
    const res = await (takeEarlyBooking(number) ?? fetch(`${api}/${encodeURIComponent(number)}`, { headers: { "X-Site-Key": publishMeta.siteKey!, "X-Booking-Token": token }, cache: "no-store", signal: AbortSignal.timeout(15_000) }));
    if (!res) return { ok: false, kind: "down" };
    if (res.status === 404) return { ok: false, kind: "not_found" };
    if (!res.ok) return { ok: false, kind: "down" };
    return { ok: true, booking: (await res.json()) as TrackedBooking };
  } catch {
    return { ok: false, kind: "down" };
  }
}

export async function cancelBooking(number: string, token: string): Promise<TrackResult> {
  const api = bookingApi();
  if (!api) return { ok: false, kind: "down" };
  try {
    const res = await fetch(`${api}/${encodeURIComponent(number)}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Site-Key": publishMeta.siteKey! },
      body: JSON.stringify({ t: token }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) return { ok: true, booking: (await res.json()) as TrackedBooking };
    if (res.status === 404) return { ok: false, kind: "not_found" };
    if (res.status === 409) return { ok: false, kind: "late" };
    return { ok: false, kind: "down" };
  } catch {
    return { ok: false, kind: "down" };
  }
}
