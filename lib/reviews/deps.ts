import "server-only";
import { after } from "next/server";
import { reportError } from "@/lib/observability/report";
import { services } from "@/lib/server/services";
import { TelegramReviewNotifier } from "@/lib/telegram/reviews";
import { reviewAlerts } from "./alerts";
import { republishLive } from "@/lib/publish/service";
import type { PublicReviewDeps } from "./public";
import { takeOffSite, type TakeOffResult } from "./republish";

/**
 * Takes an approved review off the live site now (lib/reviews/republish.ts), or undefined while
 * publishing is unavailable. `keepAlive`: in a request, the work finishes even if the owner leaves
 * (next/server after); the Telegram webhook already runs after its answer.
 */
export function reviewTakeOff(opts: { keepAlive: boolean }): ((ownerId: string, projectId: string) => Promise<TakeOffResult>) | undefined {
  const svc = services();
  const publish = svc.publish;
  if (!publish) return undefined;
  return (ownerId, projectId) => {
    const run = takeOffSite(
      {
        isLive: async (o, p) => (await publish.sites.getByProject(o, p))?.status === "published",
        republishLive: (o, p) => republishLive(publish, o, p),
        published: (id) => svc.publicSites.invalidate(id),
      },
      ownerId,
      projectId,
    );
    if (opts.keepAlive) after(run.then(() => undefined, () => undefined));
    return run;
  };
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
