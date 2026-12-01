import type { PublicSite } from "@/lib/cloud/types";
import type { RateLimiter } from "@/lib/rate-limit";
import type { Order, OrderStore } from "./types";

export interface AlertDeps {
  store: Pick<OrderStore, "refUsedOn">;
  limiter: RateLimiter;
  entitlements: (userId: string) => Promise<{ telegramNotify: boolean }>;
  send: (event: "placed" | "claimed", order: Order, site: PublicSite, extra?: { usedOn: string[] }) => Promise<void>;
}

/**
 * The owner's Telegram alerts about orders, run after the customer has their answer: only on plans
 * with Telegram alerts; a payment claim at most once per order every 10 minutes (corrections don't
 * spam the owner; the dashboard shows them all), naming other orders that claim the same ID.
 */
export function orderAlerts(deps: AlertDeps) {
  return async (event: "placed" | "claimed", order: Order, site: PublicSite): Promise<void> => {
    if (!(await deps.entitlements(site.ownerId)).telegramNotify) return;
    if (event === "placed") return deps.send(event, order, site);
    if (!(await deps.limiter.hit(`order:claimalert:${order.id}`, 1, 600_000)).allowed) return;
    const usedOn = order.txRef ? await deps.store.refUsedOn(site.projectId, order.txRef, order.seq) : [];
    return deps.send(event, order, site, { usedOn });
  };
}
