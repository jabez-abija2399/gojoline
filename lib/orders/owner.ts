import { NEEDS_OWNER, OPEN, ownerActions, type OrderStatus, type OwnerAction } from "./status";
import type { ChangeResult, Order, OrderEvent, OrderStore } from "./types";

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
export function ownerOrderJson(o: Order, usedOn: string[] = []) {
  return {
    /** Other orders of the site with the same transaction ID (one transfer claimed twice). */
    usedOn: usedOn.filter((n) => n !== o.number),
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
  return { at: e.at.toISOString(), actor: e.actor, kind: e.kind, from: e.from, to: e.to, ref: e.ref ?? null };
}

export type OwnerActResult = ChangeResult | { ok: false; error: "ref_reused"; usedOn: string[] };

/**
 * The owner's confirm / ready / deliver / cancel. Confirming an order whose transaction ID is also
 * claimed on another order of the site needs `reusedOk` (the owner ticked that one transfer pays
 * both): one transfer can't silently confirm two orders.
 */
export async function ownerAct(store: OrderStore, ownerId: string, projectId: string, seq: number, action: OwnerAction, reusedOk = false): Promise<OwnerActResult> {
  if (action === "confirm" && !reusedOk) {
    const got = await store.get(ownerId, projectId, seq);
    if (!got) return { ok: false, error: "not_found" };
    const usedOn = got.order.txRef ? await store.refUsedOn(projectId, got.order.txRef, seq) : [];
    if (usedOn.length) return { ok: false, error: "ref_reused", usedOn };
  }
  return store.act(ownerId, projectId, seq, action);
}
