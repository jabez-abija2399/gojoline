import { z } from "zod";
import { alertAdmins, type AdminTelegramDeps } from "@/lib/admin/telegram-alerts";
import { reportError } from "@/lib/observability/report";
import { normalizeEthiopianPhone } from "@/lib/contact";
import { simpleEmail, type EmailSender } from "@/lib/providers/notify/email";
import type { PublishProvider } from "@/lib/providers/publish/types";
import type { Lock } from "@/lib/lock";
import { setSiteOffline } from "@/lib/publish/offline";
import type { PublishDeps } from "@/lib/publish/service";
import type { SiteAdminStore } from "@/lib/sites/types";
import { demoUntilFrom } from "./env";
import type { DemoStore } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;
/** A claim's name, number and note are deleted this long after it arrived. */
export const CLAIM_RETENTION_DAYS = 90;
/** Claims the same phone number can send for one demo a day. */
export const CLAIMS_PER_PHONE = 2;
/** Claims stored per demo a day (a flood stops here; a real owner is rarely past it). */
export const CLAIMS_PER_DAY = 30;
/** Admins are told about this many claims per demo a day; later ones wait in Admin → Demos. */
const NOTICES_PER_DAY = 5;

export interface ClaimDeps {
  demos: DemoStore;
  email: EmailSender | null;
  adminEmails: string[];
  adminTelegram?: AdminTelegramDeps | null;
  appUrl: string;
  /** Runs the admin notices after the answer (the route's `after`); awaited inline when absent. */
  defer?: (task: Promise<unknown>) => void;
}

export const claimInput = z
  .object({
    slug: z.string().trim().min(3).max(40),
    name: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(7).max(20),
    note: z.string().trim().max(500).optional(),
    lang: z.enum(["en", "am"]),
  })
  .strict();

export type ClaimOutcome = { ok: true } | { ok: false; error: "not_found" | "phone" | "too_many" | "busy" };

/** "This is my business": recorded for an admin to call back. Admins are told the address only. */
export async function submitClaim(deps: ClaimDeps, input: z.infer<typeof claimInput>, now = new Date()): Promise<ClaimOutcome> {
  const found = await deps.demos.bySlug(input.slug.toLowerCase());
  if (!found) return { ok: false, error: "not_found" };
  const phone = normalizeEthiopianPhone(input.phone);
  if (!phone) return { ok: false, error: "phone" };
  const since = new Date(now.getTime() - DAY_MS);
  // Per number, so junk from others can't lock the real owner out; `too_many` reads as "we have it".
  if ((await deps.demos.recentClaims(found.site.id, since, phone)) >= CLAIMS_PER_PHONE) return { ok: false, error: "too_many" };
  const today = await deps.demos.recentClaims(found.site.id, since);
  if (today >= CLAIMS_PER_DAY) return { ok: false, error: "busy" };
  await deps.demos.addClaim({ siteId: found.site.id, name: input.name, phone, note: input.note || null, lang: input.lang });
  if (today >= NOTICES_PER_DAY) return { ok: true };
  // The caller's name and number stay in Admin → Demos (not in chats or mailboxes).
  const en = `Someone says ${found.site.slug} is their business. Call them back from Admin → Demos.`;
  const am = `አንድ ሰው ${found.site.slug} የእኔ ንግድ ነው ብሏል። ከአስተዳዳሪ → ማሳያዎች መልሰው ይደውሉ።`;
  const tasks: Promise<unknown>[] = [alertAdmins(deps.adminTelegram, { en, am, appUrl: deps.appUrl, path: "/admin?tab=demos" })];
  if (deps.email && deps.adminEmails.length) {
    const body = simpleEmail({ en: [en, `${deps.appUrl}/en/admin?tab=demos`], am: [am] });
    tasks.push(...deps.adminEmails.map((to) => deps.email!.send({ to, subject: `Demo claimed: ${found.site.slug}`, ...body })));
  }
  const sent = Promise.allSettled(tasks).then((all) => {
    for (const r of all) if (r.status === "rejected") reportError("demo claim notice failed", r.reason, { slug: found.site.slug });
  });
  if (deps.defer) deps.defer(sent);
  else await sent;
  return { ok: true };
}

type RestDeps = Pick<PublishDeps, "sites" | "publisher" | "legacy" | "lock"> & { demos: DemoStore };

/** Daily: demos whose time ran out rest (the resting page; an admin can extend them). */
export async function restExpiredDemos(deps: RestDeps & { invalidate?: (projectId: string) => void }, now = new Date(), stopAt = Infinity): Promise<number> {
  let rested = 0;
  // Oldest first; whatever is left when time runs out waits for tomorrow.
  for (const site of await deps.demos.expired(now)) {
    if (Date.now() >= stopAt) break;
    const r = await setSiteOffline(deps, site.ownerId, site.projectId, true);
    if (r.ok) {
      rested++;
      deps.invalidate?.(site.projectId);
    }
    else console.warn("demo not rested", site.slug, r.error);
  }
  return rested;
}

export type DemoAction = { ok: true } | { ok: false; error: "not_found" | "busy" | "no_account" | "unavailable" | "failed" };

type SiteById = Pick<SiteAdminStore, "byId">;

async function demoSite(siteAdmin: SiteById, siteId: string) {
  const site = await siteAdmin.byId(siteId);
  return site && site.demoUntil ? site : null;
}

/** Another week from now, back online if it was resting. */
export async function extendDemo(deps: RestDeps & { siteAdmin: SiteById }, siteId: string, now = new Date()): Promise<DemoAction> {
  const site = await demoSite(deps.siteAdmin, siteId);
  if (!site) return { ok: false, error: "not_found" };
  await deps.demos.setUntil(site.id, demoUntilFrom(now));
  if (site.offlineAt) {
    const r = await setSiteOffline(deps, site.ownerId, site.projectId, false);
    if (!r.ok) return { ok: false, error: r.error === "busy" ? "busy" : "failed" };
  }
  return { ok: true };
}

/** Rests it now (the resting page), as when its time runs out. */
export async function endDemo(deps: RestDeps & { siteAdmin: SiteById }, siteId: string, now = new Date()): Promise<DemoAction> {
  const site = await demoSite(deps.siteAdmin, siteId);
  if (!site) return { ok: false, error: "not_found" };
  await deps.demos.setUntil(site.id, now);
  const r = await setSiteOffline(deps, site.ownerId, site.projectId, true);
  return r.ok ? { ok: true } : { ok: false, error: r.error === "busy" ? "busy" : "failed" };
}

export interface GiveDeps {
  demos: DemoStore;
  siteAdmin: SiteById;
  publisher: Pick<PublishProvider, "remove">;
  lock: Lock;
  audit?: PublishDeps["audit"];
}

/**
 * Gives a demo's project to the owner's own Gojoline account (verified email or phone): the demo
 * address is removed from the host and its record goes, and the project, its versions and chat
 * become theirs. They then publish it under an address of their own, on their own plan.
 */
export async function giveDemo(deps: GiveDeps, actorId: string, siteId: string, account: string): Promise<DemoAction> {
  if (!deps.publisher.remove) return { ok: false, error: "unavailable" };
  const site = await demoSite(deps.siteAdmin, siteId);
  if (!site) return { ok: false, error: "not_found" };
  // A taken-down demo stays with its takedown (removing it from the host would wipe the notice).
  if (site.status === "taken_down") return { ok: false, error: "not_found" };
  const to = await deps.demos.findAccount(account);
  if (!to || to.id === site.ownerId) return { ok: false, error: "no_account" };
  const token = await deps.lock.acquire(`project:${site.projectId}`, 60_000);
  if (!token) return { ok: false, error: "busy" };
  try {
    // The records first (one transaction): if that fails nothing changed and the admin tries again.
    if (!(await deps.demos.giveProject(site.id, site.ownerId, to.id))) return { ok: false, error: "failed" };
    await deps.audit?.({ actorId, action: "demo.given", targetType: "project", targetId: site.projectId, data: { slug: site.slug, to: to.id } }).catch(() => undefined);
    // Then off the host. If that fails the project is already theirs; the old address is flagged
    // for removal by hand (it has no record left, so nothing can serve or renew it from here).
    try {
      await deps.publisher.remove(site.slug);
    } catch (e) {
      reportError("demo address not removed from host", e, { slug: site.slug });
    }
    return { ok: true };
  } catch (e) {
    reportError("demo give failed", e, { siteId });
    return { ok: false, error: "failed" };
  } finally {
    await deps.lock.release(`project:${site.projectId}`, token);
  }
}
