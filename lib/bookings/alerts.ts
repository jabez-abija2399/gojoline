import type { PublicSite } from "@/lib/cloud/types";
import type { RateLimiter } from "@/lib/rate-limit";
import { addDays, addisDate, addisMinutes } from "@/templates/site/src/lib/booking-time";
import type { AgendaSite, Booking, BookingStore } from "./types";

/**
 * Customers' names, phones and notes are cleared this long after the booking's time (decision
 * 2026-12-01, as orders; Ethiopia's data-protection law needs the founder's legal check).
 */
export const BOOKING_RETENTION_DAYS = 180;

/** Lapsed holds give their places back (the hourly job); a few batches at a time. */
export async function expireLapsed(store: Pick<BookingStore, "expire">, now: number): Promise<number> {
  let expired = 0;
  for (let i = 0; i < 5; i++) {
    const n = await store.expire(new Date(now), undefined, 500);
    expired += n;
    if (n < 500) break;
  }
  return expired;
}

/** The daily job's step: clears old personal fields (and catches up on lapsed holds). */
export async function bookingHousekeeping(store: Pick<BookingStore, "expire" | "anonymise" | "prune">, now: number): Promise<{ expired: number; anonymised: number; pruned: number }> {
  const expired = await expireLapsed(store, now);
  // Yesterday is kept (a late cancel of a past booking still finds its row).
  const pruned = await store.prune(addDays(addisDate(now), -1));
  let anonymised = 0;
  const before = new Date(now - BOOKING_RETENTION_DAYS * 86_400_000);
  for (let i = 0; i < 5; i++) {
    const n = await store.anonymise(before, 1000);
    anonymised += n;
    if (n < 1000) break;
  }
  return { expired, anonymised, pruned };
}

/** More requests than this in an hour turn into one "many requests" alert instead of one each. */
export const BURST_PER_HOUR = 5;

/**
 * Alerts only on plans with Telegram alerts (as orders and forms). Runs after the customer's
 * answer. Up to 5 alerts a site an hour; past that one alert that many requests are coming in
 * (with what the owner can do), then quiet for the rest of the hour.
 */
export function bookingAlerts(deps: { entitlements: (userId: string) => Promise<{ telegramNotify: boolean }>; limiter: RateLimiter; send: (event: "requested" | "cancelled" | "burst", booking: Booking, site: PublicSite) => Promise<void> }) {
  return async (event: "requested" | "cancelled", booking: Booking, site: PublicSite): Promise<void> => {
    if (!(await deps.entitlements(site.ownerId)).telegramNotify) return;
    if ((await deps.limiter.hit(`booking:alerts:${site.projectId}`, BURST_PER_HOUR, 3_600_000)).allowed) return deps.send(event, booking, site);
    if ((await deps.limiter.hit(`booking:burst:${site.projectId}`, 1, 3_600_000)).allowed) return deps.send("burst", booking, site);
  };
}

/** Owners sent to at the same time. */
export const DIGEST_CONCURRENCY = 20;

export interface DigestDeps {
  store: Pick<BookingStore, "agenda" | "digestSent" | "markDigest">;
  entitlements: (userId: string) => Promise<{ telegramNotify: boolean }>;
  /** The owner's linked chat and language, or null. */
  chat: (ownerId: string) => Promise<{ chatId: string; locale: "en" | "am" } | null>;
  siteName: (ownerId: string, projectId: string) => Promise<string>;
  send: (chatId: string, html: string) => Promise<void>;
  text: (site: string, day: AgendaSite, lang: "en" | "am") => string;
}

/**
 * The morning digest: each owner with bookings today gets one Telegram message per site listing
 * them (plans with Telegram alerts). Only between 05:00 and 12:00 Addis time; owners are read a
 * page at a time; a site is marked sent only after its message went (one retry), so an hourly run
 * picks up what failed and never sends one twice.
 */
export async function sendMorningDigests(deps: DigestDeps, now: number, page = 50): Promise<number> {
  const hour = Math.floor(addisMinutes(now) / 60);
  if (hour < 5 || hour >= 12) return 0;
  const day = addisDate(now);
  let sent = 0;
  let after: string | undefined;
  for (let pages = 0; pages < 200; pages++) {
    const sites = await deps.store.agenda(day, { afterOwner: after, owners: page, perSite: 25 });
    if (!sites.length) break;
    const done = await deps.store.digestSent(sites.map((s) => s.projectId), day);
    const owners = [...new Set(sites.map((s) => s.ownerId))];
    const one = async (ownerId: string) => {
      try {
        const mine = sites.filter((s) => s.ownerId === ownerId && !done.has(s.projectId));
        if (!mine.length || !(await deps.entitlements(ownerId)).telegramNotify) return;
        // The chat and site names came with the agenda when the store could join them.
        const chat = mine[0]!.chat !== undefined ? mine[0]!.chat : await deps.chat(ownerId);
        if (!chat) return;
        for (const site of mine) {
          const html = deps.text(site.siteName ?? (await deps.siteName(ownerId, site.projectId)), site, chat.locale);
          try {
            await deps.send(chat.chatId, html);
          } catch {
            await deps.send(chat.chatId, html);
          }
          await deps.store.markDigest(site.projectId, day);
          sent++;
        }
      } catch {
        // One owner's failure never stops the others' digests (it is tried again next hour).
      }
    };
    // Up to 20 owners at a time.
    for (let i = 0; i < owners.length; i += DIGEST_CONCURRENCY) await Promise.all(owners.slice(i, i + DIGEST_CONCURRENCY).map(one));
    after = owners.at(-1);
    if (owners.length < page) break;
  }
  return sent;
}
