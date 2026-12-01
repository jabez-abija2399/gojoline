import "server-only";
import { after } from "next/server";
import { reportError } from "@/lib/observability/report";
import { services } from "@/lib/server/services";
import { TelegramOrderNotifier } from "@/lib/telegram/orders";
import { orderAlerts } from "./alerts";
import type { PublicOrderDeps } from "./public";
import { liveOrderSite } from "./site";

/** The public order routes' dependencies, from the app's services; null while publishing is unavailable. */
export function publicOrderDeps(): PublicOrderDeps | null {
  const svc = services();
  const cloud = svc.cloud;
  const sites = svc.publish?.sites;
  const projects = svc.builder?.store;
  if (!cloud || !sites || !projects) return null;
  const telegram = svc.telegram;
  const notifier = telegram ? new TelegramOrderNotifier(telegram.store, telegram.client, projects) : null;
  const alerts = notifier ? orderAlerts({ store: svc.orders, limiter: svc.rateLimiter, entitlements: svc.entitlements, send: (e, o, s, x) => notifier.notify(e, o, s, x) }) : null;
  return {
    store: svc.orders,
    limiter: svc.rateLimiter,
    site: (id) => cloud.publicSite(id),
    orderSite: (ownerId, projectId, version) => liveOrderSite({ sites, projects }, ownerId, projectId, version),
    soldOut: (id) => svc.availability.publicSoldOut(id),
    entitlements: svc.entitlements,
    // After the answer: the customer never waits for the plan lookup or Telegram.
    notify: alerts
      ? (event, order, site) => after(() => alerts(event, order, site).catch((e: unknown) => reportError("order alert failed", e, { projectId: site.projectId })))
      : undefined,
  };
}
