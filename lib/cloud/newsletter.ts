import { createHash } from "node:crypto";
import { simpleEmail, type EmailSender } from "@/lib/providers/notify/email";
import type { RateLimiter } from "@/lib/rate-limit";
import type { FormDef } from "./forms";
import type { NewsletterStore, Signup } from "./newsletter-store";
import { newSecret, secretHashOf } from "./secret-token";
import { senderBucket } from "./sender";
import type { CloudStore, PublicSite, Submission } from "./types";

/*
 * Double opt-in for a site's email list (a form whose only field is an email, like the boutique's
 * newsletter): the visitor's address gets an email with a link, and only after that link is used
 * does the address reach the owner's list (an answer in Messages, its CSV, Telegram). So nobody can
 * put someone else's address on a list. Pending sign-ups expire after 7 days; every email carries
 * an unsubscribe link that takes the address off again. The limits keep the form from being used
 * to flood an address, a mail provider or our sending reputation.
 */

export const PENDING_DAYS = 7;
const PENDING_MS = PENDING_DAYS * 86_400_000;
/** Confirmation emails a day: per site, per address, per recipient domain, per sender network, and in all. */
export const LIMITS = { perSiteDay: 50, perAddressDay: 3, perDomainDay: 300, perSenderDay: 10, allDay: 1_500 } as const;
const DAY = 86_400_000;
const CONFIRM = "newsletter-confirm";
const LEAVE = "newsletter-leave";

/** A form that only asks for an email: a sign-up list. */
export function isSignupForm(form: Pick<FormDef, "fields">): boolean {
  return form.fields.length === 1 && form.fields[0]!.type === "email";
}

/**
 * One mailbox however it is written, for the per-address limit: lower case, no "+tag", and for
 * Gmail no dots (they all reach the same inbox).
 */
export function mailbox(email: string): { address: string; domain: string } {
  const clean = email.trim().toLowerCase();
  const at = clean.lastIndexOf("@");
  let local = at > 0 ? clean.slice(0, at) : clean;
  let domain = at > 0 ? clean.slice(at + 1) : "";
  local = local.split("+")[0]!;
  if (domain === "gmail.com" || domain === "googlemail.com") {
    domain = "gmail.com";
    local = local.replace(/\./g, "");
  }
  return { address: `${local}@${domain}`, domain };
}

/** The site's address as people know it: its own (verified) domain, else its published address's host. */
export function siteAddress(site: Pick<PublicSite, "url" | "customDomain"> | null): string {
  if (site?.customDomain) return site.customDomain;
  try {
    return site?.url ? new URL(site.url).host : "";
  } catch {
    return "";
  }
}

/** Live and taking answers: published (so not taken down) and not resting. */
const takesSignups = (site: PublicSite | null): site is PublicSite => site !== null && site.status === "published" && !site.offline;

export interface NewsletterDeps {
  store: NewsletterStore;
  cloud: CloudStore;
  limiter: RateLimiter;
  email: EmailSender | null;
  /** Gojoline's own address, for the links (no trailing slash). */
  appUrl: string;
  /** Tells the owner about a confirmed sign-up (the same alert as other answers). */
  notify?: (submission: Submission, form: FormDef) => Promise<void>;
  /** Runs work after the answer is sent (the email), so a listed and a new address answer equally fast. */
  defer?: (task: () => Promise<void>) => void;
  /** Called once a day when the daily total trips (Sentry and the admins' Telegram). */
  onFlood?: () => Promise<void>;
  now?: () => number;
}

export type BeginResult = { ok: true } | { ok: false; error: "too_many" | "unavailable" };

const hashed = (label: string, value: string) => createHash("sha256").update(`gojo-newsletter:${label}:${value}`).digest("hex").slice(0, 32);

/** Called by the form route for a sign-up form, after the usual checks: sends the confirmation email. */
export async function beginSignup(deps: NewsletterDeps, site: PublicSite, form: FormDef, emailRaw: string, lang: "en" | "am" | null, ip: string): Promise<BeginResult> {
  if (!deps.email) return { ok: false, error: "unavailable" };
  const email = emailRaw.trim().toLowerCase();
  const box = mailbox(email);
  const hits = await Promise.all([
    deps.limiter.hit(`newsletter:site:${site.siteId}`, LIMITS.perSiteDay, DAY),
    deps.limiter.hit(`newsletter:address:${hashed("a", box.address)}`, LIMITS.perAddressDay, DAY),
    deps.limiter.hit(`newsletter:domain:${hashed("d", box.domain)}`, LIMITS.perDomainDay, DAY),
    deps.limiter.hit(`newsletter:ip:${hashed("ip", senderBucket(ip))}`, LIMITS.perSenderDay, DAY),
  ]);
  if (hits.some((h) => !h.allowed)) return { ok: false, error: "too_many" };
  const all = await deps.limiter.hit("newsletter:all", LIMITS.allDay, DAY);
  if (!all.allowed) {
    // Once a day, someone hears about it.
    if (deps.onFlood && (await deps.limiter.hit("newsletter:all:alerted", 1, DAY)).allowed) await deps.onFlood().catch(() => undefined);
    return { ok: false, error: "too_many" };
  }
  const confirm = newSecret(CONFIRM);
  const leave = newSecret(LEAVE);
  const state = await deps.store.begin({ siteId: site.siteId, projectId: site.projectId, ownerId: site.ownerId, formKey: form.id, email, lang, confirmHash: confirm.hash, unsubscribeHash: leave.hash });
  // Already on the list, or just asked: the visitor sees the same answer, and nothing more is sent.
  if (state === "unchanged") return { ok: true };
  const l = lang ?? "en";
  const link = (a: "confirm" | "leave", token: string) => `${deps.appUrl}/${l}/subscription?a=${a}&t=${token}`;
  const where = siteAddress(site);
  const body = simpleEmail({
    en: [`Please confirm that you want news from ${where}.`, `Confirm: ${link("confirm", confirm.token)}`, `The link works for ${PENDING_DAYS} days. If you didn't ask for this, ignore this email and you won't be added.`, `Stop at any time: ${link("leave", leave.token)}`],
    am: [`ከ${where} ዜና ማግኘት እንደሚፈልጉ እባክዎ ያረጋግጡ፦ ${link("confirm", confirm.token)}`, `ሊንኩ ለ${PENDING_DAYS} ቀናት ይሠራል። ይህን ካልጠየቁ ኢሜይሉን ይተዉት፤ አይመዘገቡም።`, `በማንኛውም ጊዜ ለማቆም፦ ${link("leave", leave.token)}`],
  });
  const send = () => deps.email!.send({ to: email, subject: `Confirm your subscription · ምዝገባዎን ያረጋግጡ (${where})`, ...body });
  if (deps.defer) deps.defer(send);
  else await send();
  return { ok: true };
}

export type LinkResult = { ok: true; site: string } | { ok: false };

/** A pending sign-up still within its 7 days, on a site that still takes sign-ups. */
async function liveConfirm(deps: Pick<NewsletterDeps, "store" | "cloud" | "now">, hash: string): Promise<{ signup: Signup; site: PublicSite } | null> {
  const signup = await deps.store.find("confirm", hash);
  if (!signup || signup.status !== "pending" || signup.createdAt.getTime() <= (deps.now?.() ?? Date.now()) - PENDING_MS) return null;
  const site = await deps.cloud.publicSite(signup.projectId);
  return takesSignups(site) && site.siteId === signup.siteId ? { signup, site } : null;
}

/** The confirmation link was used: the address joins the owner's list (an answer), once. */
export async function confirmSignup(deps: NewsletterDeps, token: unknown): Promise<LinkResult> {
  const hash = secretHashOf(CONFIRM, token);
  const live = hash ? await liveConfirm(deps, hash) : null;
  if (!hash || !live) return { ok: false };
  const signup = await deps.store.confirm(hash, new Date((deps.now?.() ?? Date.now()) - PENDING_MS));
  if (!signup) return { ok: false };
  const form = await deps.cloud.getForm(signup.siteId, signup.formKey);
  const field = form && isSignupForm(form) ? form.fields[0]!.name : "email";
  const submission = await deps.cloud.addSubmission({ siteId: signup.siteId, projectId: signup.projectId, ownerId: signup.ownerId, formKey: signup.formKey, kind: form?.kind ?? "registration", data: { [field]: signup.email }, lang: signup.lang });
  await deps.store.attach(signup.id, submission.id);
  if (form && deps.notify) {
    const tell = () => deps.notify!(submission, form).catch(() => undefined);
    if (deps.defer) deps.defer(tell);
    else await tell();
  }
  return { ok: true, site: siteAddress(live.site) };
}

/** The unsubscribe link was used: the sign-up and its answer are deleted (whatever the site's state). */
export async function leaveList(deps: Pick<NewsletterDeps, "store" | "cloud">, token: unknown): Promise<LinkResult> {
  const hash = secretHashOf(LEAVE, token);
  if (!hash) return { ok: false };
  const signup = await deps.store.remove(hash);
  if (!signup) return { ok: false };
  if (signup.submissionId) await deps.cloud.deleteSubmission(signup.ownerId, signup.projectId, signup.submissionId);
  return { ok: true, site: siteAddress(await deps.cloud.publicSite(signup.projectId)) };
}

/** What a link's page shows before anything is done: which site, or nothing when the link is dead. */
export async function describeLink(deps: Pick<NewsletterDeps, "store" | "cloud" | "now">, action: "confirm" | "leave", token: unknown): Promise<{ site: string } | null> {
  const hash = secretHashOf(action === "confirm" ? CONFIRM : LEAVE, token);
  if (!hash) return null;
  if (action === "confirm") {
    const live = await liveConfirm(deps, hash);
    return live ? { site: siteAddress(live.site) } : null;
  }
  const signup = await deps.store.find("unsubscribe", hash);
  return signup ? { site: siteAddress(await deps.cloud.publicSite(signup.projectId)) } : null;
}

/** The daily cron: pending sign-ups older than 7 days, and confirmed ones whose answer is gone, are deleted. */
export const purgePendingSignups = (store: NewsletterStore, now = Date.now()) => store.purgePending(new Date(now - PENDING_MS));
