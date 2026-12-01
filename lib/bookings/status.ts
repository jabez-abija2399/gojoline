/**
 * A booking's life (pure; the stores apply it in one statement each).
 *
 *   requested ──confirm (owner)──▶ confirmed ──done (owner)──▶ done
 *     │    │                          │    └────no_show (owner)──▶ no_show
 *     │    └── expire (system, its start passed unconfirmed) ──▶ expired
 *     └──────── cancel (owner, or the customer with their link until the cut-off) ──▶ cancelled
 *
 * A request holds its time (counts against the capacity) until it is confirmed, cancelled or
 * expires, so two customers can't both get the last place while the owner hasn't looked yet.
 */
export const BOOKING_STATUSES = ["requested", "confirmed", "done", "no_show", "cancelled", "expired"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_ACTIONS = ["confirm", "done", "no_show", "cancel", "customer_cancel", "expire"] as const;
export type BookingAction = (typeof BOOKING_ACTIONS)[number];

export type BookingActor = "customer" | "owner" | "system";

export const BOOKING_TRANSITIONS: Record<BookingAction, { actor: BookingActor; from: readonly BookingStatus[]; to: BookingStatus }> = {
  confirm: { actor: "owner", from: ["requested"], to: "confirmed" },
  done: { actor: "owner", from: ["confirmed"], to: "done" },
  no_show: { actor: "owner", from: ["confirmed"], to: "no_show" },
  cancel: { actor: "owner", from: ["requested", "confirmed"], to: "cancelled" },
  // The customer, with their booking's secret link, until the shop's cut-off before the start (checked by the store).
  customer_cancel: { actor: "customer", from: ["requested", "confirmed"], to: "cancelled" },
  expire: { actor: "system", from: ["requested"], to: "expired" },
};

/** Still taking a place at its time. */
export const HOLDING: readonly BookingStatus[] = ["requested", "confirmed"];
/** Waiting for the owner. */
export const NEEDS_OWNER: readonly BookingStatus[] = ["requested"];
/** Statuses that give the place back. */
export const RELEASES: readonly BookingStatus[] = ["cancelled", "expired"];

export type TransitionResult = { ok: true; to: BookingStatus } | { ok: false; error: "not_allowed" | "wrong_status" };

export function nextBookingStatus(status: BookingStatus, action: BookingAction, actor: BookingActor): TransitionResult {
  const t = BOOKING_TRANSITIONS[action];
  if (t.actor !== actor) return { ok: false, error: "not_allowed" };
  if (!t.from.includes(status)) return { ok: false, error: "wrong_status" };
  return { ok: true, to: t.to };
}

export type OwnerBookingAction = "confirm" | "done" | "no_show" | "cancel";
export const OWNER_BOOKING_ACTIONS: readonly OwnerBookingAction[] = ["confirm", "done", "no_show", "cancel"];

/** The owner's buttons for a booking in this status (in the order shown). */
export function ownerBookingActions(status: BookingStatus): OwnerBookingAction[] {
  return OWNER_BOOKING_ACTIONS.filter((a) => BOOKING_TRANSITIONS[a].from.includes(status));
}

export const STAMP: Record<BookingStatus, "createdAt" | "confirmedAt" | "doneAt" | "noShowAt" | "cancelledAt" | "expiredAt"> = {
  requested: "createdAt",
  confirmed: "confirmedAt",
  done: "doneAt",
  no_show: "noShowAt",
  cancelled: "cancelledAt",
  expired: "expiredAt",
};

export const isBookingStatus = (v: unknown): v is BookingStatus => typeof v === "string" && (BOOKING_STATUSES as readonly string[]).includes(v);
