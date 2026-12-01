/**
 * An order's life (pure; the stores apply it in one statement each).
 *
 *   placed ──claim (customer)──▶ payment_claimed ──confirm (owner)──▶ confirmed ──ready──▶ ready ──deliver──▶ delivered
 *     │                              │                                   │
 *     └──────── cancel (owner) ──────┴───────────────────────────────────┘──▶ cancelled
 *
 * A customer's claim (a transfer's transaction ID) never makes an order paid or confirmed: the
 * owner confirms after checking their own statement. `paid` is reserved for a payment provider's
 * verified webhook (Chapa, postponed): it is never reachable from a customer or the owner.
 */
export const ORDER_STATUSES = ["placed", "payment_claimed", "confirmed", "paid", "ready", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_ACTIONS = ["claim", "confirm", "ready", "deliver", "cancel", "paid"] as const;
export type OrderAction = (typeof ORDER_ACTIONS)[number];

/** Who asks: the customer (with the order's secret link), the owner (dashboard or bot), or a payment provider. */
export type OrderActor = "customer" | "owner" | "provider";

/** Each action: who may take it, from which statuses, and where it leads. */
export const TRANSITIONS: Record<OrderAction, { actor: OrderActor; from: readonly OrderStatus[]; to: OrderStatus }> = {
  // A second claim while still unconfirmed corrects a mistyped transaction ID.
  claim: { actor: "customer", from: ["placed", "payment_claimed"], to: "payment_claimed" },
  // The owner may confirm without a claim too (paid in person, or the customer didn't type the ID).
  confirm: { actor: "owner", from: ["placed", "payment_claimed"], to: "confirmed" },
  ready: { actor: "owner", from: ["confirmed", "paid"], to: "ready" },
  // Handed over straight from confirmed is fine (a counter sale needs no "ready" step).
  deliver: { actor: "owner", from: ["confirmed", "paid", "ready"], to: "delivered" },
  // Once ready or paid by a provider, cancelling would need a refund flow (not built).
  cancel: { actor: "owner", from: ["placed", "payment_claimed", "confirmed"], to: "cancelled" },
  // Reserved: a verified payment provider webhook only.
  paid: { actor: "provider", from: ["placed", "payment_claimed"], to: "paid" },
};

export type TransitionResult = { ok: true; to: OrderStatus } | { ok: false; error: "not_allowed" | "wrong_status" };

/** Where `action` by `actor` takes an order in `status`, or why it can't. */
export function nextStatus(status: OrderStatus, action: OrderAction, actor: OrderActor): TransitionResult {
  const t = TRANSITIONS[action];
  if (t.actor !== actor) return { ok: false, error: "not_allowed" };
  if (!t.from.includes(status)) return { ok: false, error: "wrong_status" };
  return { ok: true, to: t.to };
}

export type OwnerAction = "confirm" | "ready" | "deliver" | "cancel";
/** The owner's buttons for an order in this status (in the order they are shown). */
export function ownerActions(status: OrderStatus): OwnerAction[] {
  return (["confirm", "ready", "deliver", "cancel"] as const).filter((a) => TRANSITIONS[a].from.includes(status));
}

/** Waiting for the owner: a new order, or a payment to check. */
export const NEEDS_OWNER: readonly OrderStatus[] = ["placed", "payment_claimed"];
/** Still going (not delivered or cancelled). */
export const OPEN: readonly OrderStatus[] = ["placed", "payment_claimed", "confirmed", "paid", "ready"];

/** The column each status stamps when it is reached. */
export const STAMP: Record<OrderStatus, "createdAt" | "claimedAt" | "confirmedAt" | "paidAt" | "readyAt" | "deliveredAt" | "cancelledAt"> = {
  placed: "createdAt",
  payment_claimed: "claimedAt",
  confirmed: "confirmedAt",
  paid: "paidAt",
  ready: "readyAt",
  delivered: "deliveredAt",
  cancelled: "cancelledAt",
};

export const isStatus = (v: unknown): v is OrderStatus => typeof v === "string" && (ORDER_STATUSES as readonly string[]).includes(v);
