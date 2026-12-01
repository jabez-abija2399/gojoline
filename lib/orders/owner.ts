import { NEEDS_OWNER, OPEN, ownerActions, type OrderStatus } from "./status";
import type { Order, OrderEvent } from "./types";

/** The dashboard's filters. */
export const ORDER_FILTERS = ["open", "waiting", "done", "cancelled", "all"] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];

export const FILTER_STATUSES: Record<OrderFilter, readonly OrderStatus[] | undefined> = {
  open: OPEN,
  waiting: NEEDS_OWNER,
  done: ["delivered"],
  cancelled: ["cancelled"],
  all: undefined,
};

const iso = (d: Date | null) => d?.toISOString() ?? null;

/** An order as the owner's dashboard reads it (personal fields included; null once anonymised). */
export function ownerOrderJson(o: Order) {
  return {
    number: o.number,
    status: o.status,
    lines: o.lines,
    currency: o.currency,
    totalMinor: o.totalMinor,
    lang: o.lang,
    method: o.method,
    name: o.name,
    phone: o.phone,
    address: o.address,
    note: o.note,
    txRef: o.txRef,
    txMethod: o.txMethod,
    createdAt: o.createdAt.toISOString(),
    claimedAt: iso(o.claimedAt),
    confirmedAt: iso(o.confirmedAt),
    paidAt: iso(o.paidAt),
    readyAt: iso(o.readyAt),
    deliveredAt: iso(o.deliveredAt),
    cancelledAt: iso(o.cancelledAt),
    anonymised: Boolean(o.anonymisedAt),
    actions: ownerActions(o.status),
  };
}

export type OwnerOrderJson = ReturnType<typeof ownerOrderJson>;

export function eventJson(e: OrderEvent) {
  return { at: e.at.toISOString(), actor: e.actor, kind: e.kind, from: e.from, to: e.to };
}
