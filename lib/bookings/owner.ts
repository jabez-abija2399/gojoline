import { addDays, addisDate, addisToUtc } from "@/templates/site/src/lib/booking-time";
import { HOLDING, NEEDS_OWNER, ownerBookingActions, type BookingStatus } from "./status";
import type { Booking, BookingEvent, BookingStore } from "./types";

/** The dashboard's views. */
export const BOOKING_VIEWS = ["upcoming", "today", "waiting", "past", "cancelled", "all"] as const;
export type BookingView = (typeof BOOKING_VIEWS)[number];

/** What each view reads: statuses, a time window, and the order. */
export function viewQuery(view: BookingView, now: number): { statuses?: readonly BookingStatus[]; from?: Date; to?: Date; newestFirst?: boolean } {
  const today = addisDate(now);
  switch (view) {
    case "today":
      return { from: new Date(addisToUtc(today, 0)), to: new Date(addisToUtc(addDays(today, 1), 0)) };
    case "upcoming":
      return { statuses: HOLDING, from: new Date(now) };
    case "waiting":
      return { statuses: NEEDS_OWNER, from: new Date(now) };
    case "past":
      return { to: new Date(now), newestFirst: true };
    case "cancelled":
      return { statuses: ["cancelled", "expired"], newestFirst: true };
    case "all":
      return { newestFirst: true };
  }
}

const iso = (d: Date | null) => d?.toISOString() ?? null;

/**
 * A booking as the owner's dashboard reads it (personal fields included; null once anonymised). A
 * request whose hold has lapsed reads as expired even before the hourly job has marked it.
 */
export function ownerBookingJson(b: Booking, now = Date.now()) {
  const lapsed = b.status === "requested" && b.expiresAt !== null && b.expiresAt.getTime() <= now;
  const status = lapsed ? ("expired" as const) : b.status;
  return {
    number: b.number,
    status,
    service: b.service,
    date: b.date,
    time: b.time,
    endTime: b.endTime,
    startAt: b.startAt.toISOString(),
    people: b.people,
    name: b.name,
    phone: b.phone,
    note: b.note,
    lang: b.lang,
    cancelledBy: b.cancelledBy,
    createdAt: b.createdAt.toISOString(),
    confirmedAt: iso(b.confirmedAt),
    cancelledAt: iso(b.cancelledAt),
    expiresAt: iso(b.expiresAt),
    anonymised: Boolean(b.anonymisedAt),
    actions: ownerBookingActions(status),
  };
}
export type OwnerBookingJson = ReturnType<typeof ownerBookingJson>;

export function bookingEventJson(e: BookingEvent) {
  return { at: e.at.toISOString(), actor: e.actor, kind: e.kind, to: e.to };
}

export interface OwnerBookingList {
  bookings: OwnerBookingJson[];
  /** Requests refused today (limits, full or busy days, blocked phones): a flood signal. */
  refused: number;
}

/** One page of a view (reads only: lapsed holds show as expired; the hourly job marks them). */
export async function ownerBookingList(store: BookingStore, ownerId: string, projectId: string, view: BookingView, now = Date.now()): Promise<OwnerBookingList> {
  const [list, refused] = await Promise.all([store.list(ownerId, projectId, { ...viewQuery(view, now), limit: 100 }), store.refusedOn(ownerId, projectId, addisDate(now))]);
  return { bookings: list.map((b) => ownerBookingJson(b, now)), refused };
}

/** The dashboard's first page of bookings, or null when the site has had none (the list first; EXISTS only when it is empty). */
export async function firstBookingPage(store: BookingStore, ownerId: string, projectId: string, now = Date.now()): Promise<OwnerBookingList | null> {
  const page = await ownerBookingList(store, ownerId, projectId, "upcoming", now);
  return page.bookings.length || page.refused || (await store.hasAny(ownerId, projectId)) ? page : null;
}
