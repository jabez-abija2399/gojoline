import { timingSafeEqual } from "node:crypto";
import { addisDay } from "@/lib/dashboard/stats";
import { reportError } from "@/lib/observability/report";
import { services } from "@/lib/server/services";
import { invalidateShowcase } from "@/lib/growth/showcase-cache";
import { rollupDay } from "@/lib/visits/stats";
import { RETENTION_DAYS } from "@/lib/feedback/types";
import { getDb } from "@/lib/db/client";
import { emailSender } from "@/lib/providers/notify/pick";
import { DbNudgeStore, sendPublishNudges } from "@/lib/nudges/publish";
import { anonymiseOldOrders } from "@/lib/orders/retention";
import { bookingHousekeeping } from "@/lib/bookings/alerts";
import { anonymiseOldReviews } from "@/lib/reviews/alerts";
import { pruneVersions } from "@/lib/projects/prune";
import { purgePendingSignups } from "@/lib/cloud/newsletter";
import { CLAIM_RETENTION_DAYS, restExpiredDemos } from "@/lib/demos/service";

export const maxDuration = 60;

/**
 * Daily Vercel cron (vercel.json, 00:20 Addis Ababa time): copies yesterday's and the day
 * before's live visit counts into Postgres before Redis lets them expire (3 days). The
 * dashboard also tops up recent days when it reads them, so a missed run loses nothing.
 * A second, separate step clears feedback screenshots older than 90 days (the text stays). A third
 * sends owners whose site is built but never published one reminder email (each owner once, ever).
 * A fourth clears customers' personal details from orders older than 180 days. A fifth clears
 * bookings' personal details 180 days after their time (lapsed holds expire hourly: /api/cron/bookings).
 * A sixth deletes old one-tap versions (looks, blocks) beyond each project's last 30 (lib/projects/prune.ts).
 * A seventh deletes email-list sign-ups never confirmed within 7 days (lib/cloud/newsletter.ts).
 * An eighth rests free demos whose 7 days ran out and deletes demo claims older than 90 days (lib/demos/service.ts).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || given.length !== want.length || !timingSafeEqual(given, want)) return new Response(null, { status: 401 });
  const svc = services();
  const now = Date.now();
  const out: { ok: boolean; sites?: number; screenshotsCleared?: number; reminders?: number; ordersAnonymised?: number; bookingsExpired?: number; bookingsAnonymised?: number; reviewsAnonymised?: number; versionsPruned?: number; versionsBacklog?: boolean; signupsExpired?: number; demosRested?: number; claimsDeleted?: number } = { ok: true };
  try {
    let sites = 0;
    for (const back of [1, 2]) sites += await rollupDay(svc.visits, addisDay(now - back * 86_400_000));
    out.sites = sites;
  } catch (e) {
    reportError("visits rollup failed", e);
    out.ok = false;
  }
  // Separate step: a failed rollup never keeps old screenshots, and the reverse.
  try {
    out.screenshotsCleared = await svc.feedback.purgeScreenshots(new Date(now - RETENTION_DAYS * 86_400_000));
  } catch (e) {
    reportError("feedback screenshot retention failed", e);
    out.ok = false;
  }
  try {
    const db = getDb(process.env);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (db && appUrl) out.reminders = await sendPublishNudges({ store: new DbNudgeStore(db), email: emailSender(), appUrl }, new Date(now));
  } catch (e) {
    reportError("publish reminders failed", e);
    out.ok = false;
  }
  try {
    out.ordersAnonymised = await anonymiseOldOrders(svc.orders, now);
  } catch (e) {
    reportError("order retention failed", e);
    out.ok = false;
  }
  try {
    const b = await bookingHousekeeping(svc.bookings, now);
    out.bookingsExpired = b.expired;
    out.bookingsAnonymised = b.anonymised;
  } catch (e) {
    reportError("booking retention failed", e);
    out.ok = false;
  }
  try {
    out.reviewsAnonymised = await anonymiseOldReviews(svc.reviews, now);
  } catch (e) {
    reportError("review retention failed", e);
    out.ok = false;
  }
  try {
    const db = getDb(process.env);
    if (db) {
      const pruned = await pruneVersions(db);
      out.versionsPruned = pruned.deleted;
      out.versionsBacklog = pruned.more;
      console.info("versions pruned", pruned.deleted, pruned.more ? "(more left for tomorrow)" : "(none left)");
    }
  } catch (e) {
    reportError("version pruning failed", e);
    out.ok = false;
  }
  try {
    out.signupsExpired = await purgePendingSignups(svc.newsletter, now);
  } catch (e) {
    reportError("newsletter sign-up retention failed", e);
    out.ok = false;
  }
  try {
    if (svc.publish && svc.demos) {
      // The public site data says a site is resting: cleared for each rested demo.
      // Stops 10 s before the route's time limit; the rest wait for tomorrow.
      out.demosRested = await restExpiredDemos({ ...svc.publish, demos: svc.demos, invalidate: (id) => {
          svc.publicSites.invalidate(id);
          invalidateShowcase();
        } }, new Date(now), now + (maxDuration - 10) * 1000);
      out.claimsDeleted = await svc.demos.purgeClaims(new Date(now - CLAIM_RETENTION_DAYS * 86_400_000));
    }
  } catch (e) {
    reportError("demo expiry failed", e);
    out.ok = false;
  }
  return Response.json(out, { status: out.ok ? 200 : 500, headers: { "Cache-Control": "no-store" } });
}
