import { addisDay } from "@/lib/dashboard/stats";
import { FILTER_STATUSES, ownerOrderJson, type OrderFilter, type OwnerOrderJson } from "./owner";
import { normRef, type OrderStore } from "./types";

export interface OwnerOrderList {
  orders: OwnerOrderJson[];
  /** Orders the site's limits refused today (a flood signal). */
  blocked: number;
}

/** One page of the owner's orders, each with the other orders that claim the same transaction ID. */
export async function ownerOrderList(store: OrderStore, ownerId: string, projectId: string, filter: OrderFilter, now = Date.now()): Promise<OwnerOrderList> {
  const [orders, reused, blocked] = await Promise.all([
    store.list(ownerId, projectId, { statuses: FILTER_STATUSES[filter], limit: 100 }),
    store.reusedRefs(ownerId, projectId),
    store.blockedOn(ownerId, projectId, addisDay(now)),
  ]);
  return { orders: orders.map((o) => ownerOrderJson(o, o.txRef ? reused.get(normRef(o.txRef)) : [])), blocked };
}

/** The dashboard's first page of orders, or null when the site has had none (one EXISTS first). */
export async function firstOrderPage(store: OrderStore, ownerId: string, projectId: string, now = Date.now()): Promise<OwnerOrderList | null> {
  return (await store.hasAny(ownerId, projectId, addisDay(now))) ? ownerOrderList(store, ownerId, projectId, "open", now) : null;
}
