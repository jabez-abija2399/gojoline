import { timingSafeEqual } from "node:crypto";
import { expireLapsed, sendMorningDigests } from "@/lib/bookings/alerts";
import { reportError } from "@/lib/observability/report";
import { services } from "@/lib/server/services";
import { digestText } from "@/lib/telegram/bookings";

export const maxDuration = 60;

/**
 * Hourly job (vercel.json; deploy/server/gojoline-bookings.timer), with the cron secret: booking
 * requests whose hold lapsed unconfirmed expire and give their places back; in the morning (05:00
 * to 12:00 Addis) owners with Telegram alerts get today's bookings once per site (a site is marked
 * only after its message went, so a failed one is sent on the next run).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || given.length !== want.length || !timingSafeEqual(given, want)) return new Response(null, { status: 401 });
  const svc = services();
  const now = Date.now();
  const out: { ok: boolean; expired?: number; digests?: number } = { ok: true };
  try {
    out.expired = await expireLapsed(svc.bookings, now);
  } catch (e) {
    reportError("booking expiry failed", e);
    out.ok = false;
  }
  const telegram = svc.telegram;
  if (telegram) {
    try {
      out.digests = await sendMorningDigests(
        {
          store: svc.bookings,
          entitlements: svc.entitlements,
          chat: async (ownerId) => {
            const link = await telegram.store.byUser(ownerId);
            return link ? { chatId: link.chatId, locale: link.locale } : null;
          },
          siteName: async (ownerId, projectId) => (await svc.builder?.store.getProject(ownerId, projectId))?.name ?? "",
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
