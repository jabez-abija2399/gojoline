import type { BookingSettings, BookingService } from "./settings";
import type { DayLoad } from "./slots";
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
  /** An unconfirmed request lets its places go at this moment (null once it is no longer a request). */
  expiresAt: Date | null;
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
  /** People × minutes unconfirmed requests may hold that day (half its capacity-minutes). */
  heldCap: number;
  /** When the request lets its places go if the owner hasn't confirmed it. */
  expiresAt: Date;
  /** HMAC of the sender's network and the phone's last 9 digits: at most `maxOpen` open requests each. */
  sender: string;
  phoneNorm: string;
  maxOpen: number;
  lang: "en" | "am" | null;
  contact: { name: string; phone: string; note: string | null };
}

export type BookingChange =
  | { ok: true; booking: Booking }
  | { ok: false; error: "not_found" | "not_allowed" | "wrong_status" | "too_late"; status?: BookingStatus };

/** Why a request was refused by the store (all checked under the site's lock). */
export type PlaceRefusal = "full" | "busy" | "sender" | "phone" | "blocked";
export type PlaceResult = { ok: true; booking: Booking } | { ok: false; reason: PlaceRefusal };

export interface BookingSetup {
  settings: BookingSettings;
  services: BookingService[];
  /** Saved at least once. */
  saved: boolean;
}

/** One site's open bookings on a day, for the owner's morning digest: the first ones and how many in all. */
export interface AgendaSite {
  ownerId: string;
  projectId: string;
  bookings: Booking[];
  total: number;
  waiting: number;
  /** Read in the same query when the store can (the site's name, the owner's linked Telegram chat). */
  siteName?: string;
  chat?: { chatId: string; locale: "en" | "am" } | null;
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
  /** People booked per 5-minute cell and minutes held by requests, per Addis day in [from, to]. */
  load(projectId: string, from: string, to: string): Promise<Map<string, DayLoad>>;
  /**
   * One transaction under the site's lock: refused when the phone is blocked, the sender or phone
   * already has `maxOpen` open requests, a cell has no room, or requests already hold the day's
   * share; else the places, the hold and the next number are taken. Two requests for the last place: one wins.
   */
  place(input: PlaceBooking): Promise<PlaceResult>;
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
  /** Requests whose hold has lapsed unconfirmed become expired and give their places back (hourly job, owner reads). */
  expire(now: Date, projectId?: string, limit?: number): Promise<number>;
  /** Owner-scoped: cancels every open request (not confirmed ones) from this phone; how many. */
  cancelRequestsFromPhone(ownerId: string, projectId: string, phoneNorm: string): Promise<number>;
  /** Owner-scoped block list (last 9 digits); `on` adds or removes. */
  blocked(ownerId: string, projectId: string): Promise<string[]>;
  setBlocked(ownerId: string, projectId: string, phoneNorm: string, on: boolean): Promise<boolean>;
  /** Requests stored since a moment (the plan's monthly allowance, counted from what was really booked). */
  countSince(projectId: string, since: Date): Promise<number>;
  /** Drops the booked-places rows of days before this one (past days are never offered again). */
  prune(beforeDay: string): Promise<number>;
  /** Counts a refused request on this Addis day; the owner sees how many. */
  noteRefused(projectId: string, day: string): Promise<void>;
  refusedOn(ownerId: string, projectId: string, day: string): Promise<number>;
  /** Clears personal fields of bookings that started before `before`; returns how many. */
  anonymise(before: Date, limit?: number): Promise<number>;
  /** Requested and confirmed bookings on an Addis day, a page of owners at a time after `afterOwner` (the morning digest); at most `perSite` bookings each. */
  agenda(day: string, opts: { afterOwner?: string; owners?: number; perSite?: number }): Promise<AgendaSite[]>;
  /** The sites among these whose digest for this Addis day already went; and marking one as sent (after it went). */
  digestSent(projectIds: string[], day: string): Promise<Set<string>>;
  markDigest(projectId: string, day: string): Promise<void>;
}
