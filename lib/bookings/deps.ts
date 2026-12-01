import "server-only";
import { after } from "next/server";
import { reportError } from "@/lib/observability/report";
import { liveOrderSite } from "@/lib/orders/site";
import { services } from "@/lib/server/services";
import { TelegramBookingNotifier } from "@/lib/telegram/bookings";
import { bookingAlerts } from "./alerts";
import type { PublicBookingDeps } from "./public";

/** The public booking routes' dependencies, from the app's services; null while publishing is unavailable. */
export function publicBookingDeps(): PublicBookingDeps | null {
  const svc = services();
  const cloud = svc.cloud;
  const sites = svc.publish?.sites;
  const projects = svc.builder?.store;
  if (!cloud || !sites || !projects) return null;
  const telegram = svc.telegram;
  const notifier = telegram ? new TelegramBookingNotifier(telegram.store, telegram.client, projects) : null;
  const alerts = notifier ? bookingAlerts({ entitlements: svc.entitlements, limiter: svc.rateLimiter, send: (e, b, s) => notifier.notify(e, b, s) }) : null;
  return {
    store: svc.bookings,
    cache: svc.bookingReads,
    limiter: svc.rateLimiter,
    site: (id) => cloud.publicSite(id),
    entitlements: svc.entitlements,
    // The site's first language, from the live version (read once per version, shared with orders).
    // Production refuses to place bookings without it (public.ts senderSecretOf), never a default key.
    senderSecret: process.env.BETTER_AUTH_SECRET || undefined,
    firstLang: async (site) => (await liveOrderSite({ sites, projects }, site.ownerId, site.projectId, site.publishedVersion))?.firstLang ?? "en",
    notify: alerts ? (event, booking, site) => after(() => alerts(event, booking, site).catch((e: unknown) => reportError("booking alert failed", e, { projectId: site.projectId }))) : undefined,
  };
}
