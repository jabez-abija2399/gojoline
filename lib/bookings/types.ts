import type { BookingSettings, BookingService } from "./settings";
import type { BookingAction, BookingActor, BookingStatus, OwnerBookingAction } from "./status";

/** What a booking keeps of its service when it was made (names and prices may change later). */
export interface ServiceSnapshot {
  key: string;
  name: { en?: string; am?: string };
  durationMin: number;
  price: { amountMinor: number; currency: "ETB" | "USD" } | null;
}

/** The owner's view: everything, personal fields included (null once anonymised). */
export interface Booking {
  id: string;
  projectId: string;
  seq: number;
  number: string;
  status: BookingStatus;
  service: ServiceSnapshot;
  /** The Addis Ababa date and local start time ("HH:MM"). */
  date: string;
  time: string;
  endTime: string;
  startAt: Date;
  endAt: Date;
  people: number;
  name: string | null;
  phone: string | null;
  note: string | null;
  lang: "en" | "am" | null;
  cancelledBy: "owner" | "customer" | null;
  createdAt: Date;
  confirmedAt: Date | null;
  doneAt: Date | null;
  noShowAt: Date | null;
  cancelledAt: Date | null;
  expiredAt: Date | null;
  anonymisedAt: Date | null;
}

export interface BookingEvent {
  at: Date;
  actor: BookingActor;
  kind: "requested" | BookingAction;
  from: BookingStatus | null;
  to: BookingStatus;
}

export interface PlaceBooking {
  projectId: string;
  tokenHash: string;
  service: ServiceSnapshot;
  date: string;
  startMin: number;
  people: number;
  /** The site's capacity now: the booking is stored only if every cell it covers has room. */
  capacity: number;
  lang: "en" | "am" | null;
  contact: { name: string; phone: string; note: string | null };
}

export type BookingChange =
  | { ok: true; booking: Booking }
  | { ok: false; error: "not_found" | "not_allowed" | "wrong_status" | "too_late"; status?: BookingStatus };

export interface BookingSetup {
  settings: BookingSettings;
  services: BookingService[];
  /** Saved at least once. */
  saved: boolean;
}

/** One open booking on a day, for the owner's morning digest (all sites). */
export interface AgendaRow {
  ownerId: string;
  projectId: string;
  booking: Booking;
}

/**
 * Bookings per site. Owner calls are scoped by owner and project (through `projects.owner_id`);
 * public calls need the booking's token hash as well as its project and number. Every write is one
 * statement (Neon over HTTP has no transactions).
 */
export interface BookingStore {
  /** Owner-scoped setup (defaults, switched off, when never saved). */
  getSetup(ownerId: string, projectId: string): Promise<BookingSetup | null>;
  /** Owner-scoped: settings and the whole list of services in one statement; false when not the owner's. */
  saveSetup(ownerId: string, projectId: string, settings: BookingSettings, services: BookingService[]): Promise<boolean>;
  /** For the public API (after the site's checks): the live setup. */
  publicSetup(projectId: string): Promise<BookingSetup>;
  /** People booked per 5-minute cell, per Addis day in [from, to]. */
  load(projectId: string, from: string, to: string): Promise<Map<string, number[]>>;
  /**
   * Takes the places and the site's next number in one statement: null (nothing stored) when any
   * cell the booking covers has no room left for its people. Two requests for the last place: one wins.
   */
  place(input: PlaceBooking): Promise<Booking | null>;
  byToken(projectId: string, seq: number, tokenHash: string): Promise<Booking | null>;
  /** The customer's cancel with their link, while the start is after `cutoff`; gives the places back. */
  customerCancel(projectId: string, seq: number, tokenHash: string, cutoff: Date): Promise<BookingChange>;
  list(ownerId: string, projectId: string, opts: { statuses?: readonly BookingStatus[]; from?: Date; to?: Date; newestFirst?: boolean; limit?: number }): Promise<Booking[]>;
  get(ownerId: string, projectId: string, seq: number): Promise<{ booking: Booking; events: BookingEvent[] } | null>;
  /** The owner's confirm / done / no-show / cancel (cancel gives the places back). */
  act(ownerId: string, projectId: string, seq: number, action: OwnerBookingAction): Promise<BookingChange>;
  /** A booking number across the owner's sites (the bot). */
  findProjects(ownerId: string, seq: number): Promise<string[]>;
  /** Owner-scoped, one EXISTS: the site has had a booking. */
  hasAny(ownerId: string, projectId: string): Promise<boolean>;
  /** Requests waiting for the owner. */
  waiting(ownerId: string, projectId: string): Promise<number>;
  /** Requests whose start has passed unconfirmed become expired (all sites; the daily job and owner reads). */
  expire(now: Date, projectId?: string, limit?: number): Promise<number>;
  /** Clears personal fields of bookings that started before `before`; returns how many. */
  anonymise(before: Date, limit?: number): Promise<number>;
  /** Requested and confirmed bookings on an Addis day, every site (the morning digest). */
  agenda(day: string, limit?: number): Promise<AgendaRow[]>;
}
