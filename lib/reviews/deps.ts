import "server-only";
import { after } from "next/server";
import { reportError } from "@/lib/observability/report";
import { services } from "@/lib/server/services";
import { TelegramReviewNotifier } from "@/lib/telegram/reviews";
import { reviewAlerts } from "./alerts";
import { republishLive } from "@/lib/publish/service";
import type { PublicReviewDeps } from "./public";
import { requestTakeOff, type TakeOffDeps, type TakeOffStart } from "./republish";
import { isUserVerified } from "@/lib/auth/verified";

/**
 * Starts taking an approved review off the live site (lib/reviews/republish.ts), or undefined while
 * publishing is unavailable. The publish runs after the answer: in a request through next/server
 * `after` (`inRequest`); the Telegram webhook already runs after its answer, so there it starts at once.
 */
export function reviewTakeOff(opts: { inRequest: boolean }): ((ownerId: string, projectId: string) => Promise<TakeOffStart>) | undefined {
  const svc = services();
  const publish = svc.publish;
  if (!publish) return undefined;
  const deps: TakeOffDeps = {
    isVerified: isUserVerified,
    live: async (o, p) => {
      const site = await publish.sites.getByProject(o, p);
      if (site?.status !== "published" || site.publishedVersion == null) return null;
      const version = await publish.store.getVersion(o, p, site.publishedVersion);
      return { publishedAt: site.publishedAt ? new Date(site.publishedAt).toISOString() : null, siteJson: version?.files["src/site.json"] };
    },
    republishLive: (o, p) => republishLive(publish, o, p),
    lock: publish.lock,
    limiter: svc.rateLimiter,
    schedule: (task) => (opts.inRequest ? after(task) : void task()),
    report: (message, context) => reportError(message, new Error(message), Object.fromEntries(Object.entries(context).map(([k, v]) => [k, typeof v === "number" ? v : String(v)]))),
    published: (id) => svc.publicSites.invalidate(id),
  };
  return (ownerId, projectId) => requestTakeOff(deps, ownerId, projectId);
}

/** The public review route's dependencies, from the app's services; null while publishing is unavailable. */
export function publicReviewDeps(): PublicReviewDeps | null {
  const svc = services();
  const cloud = svc.cloud;
  const projects = svc.builder?.store;
  if (!cloud || !projects) return null;
  const telegram = svc.telegram;
  const notifier = telegram ? new TelegramReviewNotifier(telegram.store, telegram.client, projects) : null;
  const alerts = notifier ? reviewAlerts({ entitlements: svc.entitlements, limiter: svc.rateLimiter, send: (e, r, s) => notifier.notify(e, r, s) }) : null;
  return {
    store: svc.reviews,
    limiter: svc.rateLimiter,
    site: (id) => cloud.publicSite(id),
    // Production refuses to store reviews without it (lib/cloud/public-guard.ts senderSecretOf), never a default key.
    senderSecret: process.env.BETTER_AUTH_SECRET || undefined,
    // After the answer: the customer never waits for the plan lookup or Telegram.
    notify: alerts ? (review, site) => after(() => alerts(review, site).catch((e: unknown) => reportError("review alert failed", e, { projectId: site.projectId }))) : undefined,
  };
}
