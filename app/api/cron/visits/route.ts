import { timingSafeEqual } from "node:crypto";
import { addisDay } from "@/lib/dashboard/stats";
import { reportError } from "@/lib/observability/report";
import { services } from "@/lib/server/services";
import { rollupDay } from "@/lib/visits/stats";
import { RETENTION_DAYS } from "@/lib/feedback/types";
import { getDb } from "@/lib/db/client";
import { emailSender } from "@/lib/providers/notify/pick";
import { DbNudgeStore, sendPublishNudges } from "@/lib/nudges/publish";
import { anonymiseOldOrders } from "@/lib/orders/retention";
import { bookingHousekeeping, sendMorningDigests } from "@/lib/bookings/alerts";
import { digestText } from "@/lib/telegram/bookings";

export const maxDuration = 60;

/**
 * Daily Vercel cron (vercel.json, 00:20 Addis Ababa time): copies yesterday's and the day
 * before's live visit counts into Postgres before Redis lets them expire (3 days). The
 * dashboard also tops up recent days when it reads them, so a missed run loses nothing.
 * A second, separate step clears feedback screenshots older than 90 days (the text stays). A third
 * sends owners whose site is built but never published one reminder email (each owner once, ever).
 * A fourth clears customers' personal details from orders older than 180 days. A fifth expires
 * booking requests whose time passed unconfirmed and clears bookings' personal details 180 days
 * after their time. It also runs at 06:40 Addis (a second schedule), when a sixth step sends each
 * owner with Telegram alerts today's bookings (once per owner per day; the other steps repeat harmlessly).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || given.length !== want.length || !timingSafeEqual(given, want)) return new Response(null, { status: 401 });
  const svc = services();
  const now = Date.now();
  const out: { ok: boolean; sites?: number; screenshotsCleared?: number; reminders?: number; ordersAnonymised?: number; bookingsExpired?: number; bookingsAnonymised?: number; bookingDigests?: number } = { ok: true };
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
  // The morning run (06:40 Addis) sends owners today's bookings; the midnight run sends nothing.
  const telegram = svc.telegram;
  if (telegram) {
    try {
      out.bookingDigests = await sendMorningDigests(
        {
          store: svc.bookings,
          entitlements: svc.entitlements,
          chat: async (ownerId) => {
            const link = await telegram.store.byUser(ownerId);
            return link ? { chatId: link.chatId, locale: link.locale } : null;
          },
          siteName: async (ownerId, projectId) => (await svc.builder?.store.getProject(ownerId, projectId))?.name ?? "",
          once: async (key) => (await svc.rateLimiter.hit(key, 1, 26 * 3_600_000)).allowed,
          send: (chatId, html) => telegram.client.sendMessage(chatId, html),
          text: digestText,
        },
        now,
      );
    } catch (e) {
      reportError("booking digest failed", e);
      out.ok = false;
    }
  }
  return Response.json(out, { status: out.ok ? 200 : 500, headers: { "Cache-Control": "no-store" } });
}
