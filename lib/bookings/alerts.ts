import type { PublicSite } from "@/lib/cloud/types";
import { addisDate, addisMinutes } from "@/templates/site/src/lib/booking-time";
import type { Booking, BookingStore } from "./types";

/**
 * Customers' names, phones and notes are cleared this long after the booking's time (decision
 * 2026-12-01, as orders; Ethiopia's data-protection law needs the founder's legal check).
 */
export const BOOKING_RETENTION_DAYS = 180;

/** The daily job's step: expires unconfirmed requests past their time, clears old personal fields. */
export async function bookingHousekeeping(store: Pick<BookingStore, "expire" | "anonymise">, now: number): Promise<{ expired: number; anonymised: number }> {
  let expired = 0;
  let anonymised = 0;
  for (let i = 0; i < 5; i++) {
    const n = await store.expire(new Date(now), undefined, 1000);
    expired += n;
    if (n < 1000) break;
  }
  const before = new Date(now - BOOKING_RETENTION_DAYS * 86_400_000);
  for (let i = 0; i < 5; i++) {
    const n = await store.anonymise(before, 1000);
    anonymised += n;
    if (n < 1000) break;
  }
  return { expired, anonymised };
}

/** Alerts only on plans with Telegram alerts (as orders and forms). Runs after the customer's answer. */
export function bookingAlerts(deps: { entitlements: (userId: string) => Promise<{ telegramNotify: boolean }>; send: (event: "requested" | "cancelled", booking: Booking, site: PublicSite) => Promise<void> }) {
  return async (event: "requested" | "cancelled", booking: Booking, site: PublicSite): Promise<void> => {
    if (!(await deps.entitlements(site.ownerId)).telegramNotify) return;
    await deps.send(event, booking, site);
  };
}

export interface DigestDeps {
  store: Pick<BookingStore, "agenda">;
  entitlements: (userId: string) => Promise<{ telegramNotify: boolean }>;
  /** The owner's linked chat and language, or null. */
  chat: (ownerId: string) => Promise<{ chatId: string; locale: "en" | "am" } | null>;
  siteName: (ownerId: string, projectId: string) => Promise<string>;
  /** True the first time for this owner and day (the daily job may run more than once). */
  once: (key: string) => Promise<boolean>;
  send: (chatId: string, html: string) => Promise<void>;
  text: (site: string, list: Booking[], lang: "en" | "am") => string;
}

/**
 * The morning digest: each owner with bookings today gets one Telegram message per site listing
 * them (plans with Telegram alerts). Only between 05:00 and 12:00 Addis time, once per owner per
 * day, so the job's midnight run sends nothing and a repeated morning run sends nothing twice.
 */
export async function sendMorningDigests(deps: DigestDeps, now: number): Promise<number> {
  const hour = Math.floor(addisMinutes(now) / 60);
  if (hour < 5 || hour >= 12) return 0;
  const day = addisDate(now);
  const rows = await deps.store.agenda(day);
  const byOwner = new Map<string, Map<string, Booking[]>>();
  for (const r of rows) {
    const sites = byOwner.get(r.ownerId) ?? new Map<string, Booking[]>();
    sites.set(r.projectId, [...(sites.get(r.projectId) ?? []), r.booking]);
    byOwner.set(r.ownerId, sites);
  }
  let sent = 0;
  for (const [ownerId, sites] of byOwner) {
    try {
      if (!(await deps.entitlements(ownerId)).telegramNotify) continue;
      const chat = await deps.chat(ownerId);
      if (!chat || !(await deps.once(`booking:digest:${ownerId}:${day}`))) continue;
      for (const [projectId, list] of sites) {
        await deps.send(chat.chatId, deps.text(await deps.siteName(ownerId, projectId), list, chat.locale));
        sent++;
      }
    } catch {
      // One owner's failure never stops the others' digests.
    }
  }
  return sent;
}
