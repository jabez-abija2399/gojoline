import { createHash } from "node:crypto";
import { reportError } from "@/lib/observability/report";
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
export const LIMITS = { perSiteDay: 50, perAddressDay: 3, perDomainDay: 750, perSenderDay: 10, allDay: 1_500 } as const;
/**
 * Free mail providers most visitors use: no per-domain cap for them (the daily total still applies),
 * so nobody can use up a provider's share and block its honest sign-ups for a day.
 */
export const BIG_PROVIDERS = new Set(["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "proton.me", "protonmail.com", "aol.com", "ymail.com", "mail.com", "gmx.com", "yandex.com", "zoho.com"]);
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
const takesSignups = (site: PublicSite | null): site is PublicSite => site !== null && site.status === "published" && !site.offline && !site.demo;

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
  /** The business's name in the visitor's language, from the published site (the email says who is asking). */
  siteName?: (site: PublicSite, lang: "en" | "am") => Promise<string | null>;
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
  // One at a time, narrowest first, stopping at the first refusal: a refused request never counts
  // against a bucket other people share (the site's, the provider's, the day's).
  const buckets: [string, number][] = [
    [`newsletter:ip:${hashed("ip", senderBucket(ip))}`, LIMITS.perSenderDay],
    [`newsletter:address:${hashed("a", box.address)}`, LIMITS.perAddressDay],
    [`newsletter:site:${site.siteId}`, LIMITS.perSiteDay],
    ...(BIG_PROVIDERS.has(box.domain) ? [] : ([[`newsletter:domain:${hashed("d", box.domain)}`, LIMITS.perDomainDay]] as [string, number][])),
  ];
  for (const [key, limit] of buckets) if (!(await deps.limiter.hit(key, limit, DAY)).allowed) return { ok: false, error: "too_many" };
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
  // Everything else (the site's name, the email) happens after the answer, so a new and a listed
  // address do the same work before the visitor hears back.
  const send = async () => {
    const l = lang ?? "en";
    const link = (a: "confirm" | "leave", token: string) => `${deps.appUrl}/${l}/subscription?a=${a}&t=${token}`;
    const host = siteAddress(site);
    const name = ((await deps.siteName?.(site, l).catch(() => null)) ?? "").trim().slice(0, 80) || host;
    const body = confirmationEmail({ name, host, confirmUrl: link("confirm", confirm.token), leaveUrl: link("leave", leave.token), first: l });
    const subject = l === "am" ? `ምዝገባዎን ያረጋግጡ (${name}) · Confirm your subscription` : `Confirm your subscription to ${name} · ምዝገባዎን ያረጋግጡ`;
    await deps.email!.send({ to: email, subject, ...body });
  };
  if (deps.defer) deps.defer(send);
  else await send();
  return { ok: true };
}

/** Who is asking and why, one button, and how to undo it; the visitor's language first. */
export function confirmationEmail(p: { name: string; host: string; confirmUrl: string; leaveUrl: string; first: "en" | "am" }) {
  const where = p.host && p.host !== p.name ? `${p.name} (${p.host})` : p.name;
  return simpleEmail({
    first: p.first,
    en: [`You (or someone using this address) signed up for news from ${where} on its website. Gojoline hosts ${p.name}'s website and sends this email for them.`],
    am: [`እርስዎ (ወይም ይህን አድራሻ የሚጠቀም ሰው) ከ${where} ዜና ለማግኘት በድረ-ገጹ ላይ ተመዝግበዋል። የ${p.name}ን ድረ-ገጽ የሚያስተናግደው ጎጆላይን ነው፤ ይህን ኢሜይል የሚልከውም ለእነሱ ነው።`],
    action: { href: p.confirmUrl, label: { en: "Confirm my subscription", am: "ምዝገባዬን አረጋግጥ" } },
    after: {
      en: [`The link works for ${PENDING_DAYS} days. If you do nothing, this address won't be added.`, `Didn't ask for this? Remove this address: ${p.leaveUrl}`],
      am: [`ሊንኩ ለ${PENDING_DAYS} ቀናት ይሠራል። ምንም ካላደረጉ ይህ አድራሻ አይመዘገብም።`, `ይህን አልጠየቁም? ይህን አድራሻ ያስወግዱ፦ ${p.leaveUrl}`],
    },
  });
}

/** "a•••@gmail.com": enough for the visitor to recognise their address, not to read it. */
export const maskEmail = (email: string) => {
  const at = email.lastIndexOf("@");
  return at > 0 ? `${email[0]}•••${email.slice(at)}` : "•••";
};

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
    // A failed alert is reported (by the deferred runner, or here), never silently dropped.
    const tell = () => deps.notify!(submission, form);
    if (deps.defer) deps.defer(tell);
    else await tell().catch((e: unknown) => reportError("newsletter owner alert failed", e));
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
export async function describeLink(deps: Pick<NewsletterDeps, "store" | "cloud" | "now">, action: "confirm" | "leave", token: unknown): Promise<{ site: string; email: string } | null> {
  const hash = secretHashOf(action === "confirm" ? CONFIRM : LEAVE, token);
  if (!hash) return null;
  if (action === "confirm") {
    const live = await liveConfirm(deps, hash);
    return live ? { site: siteAddress(live.site), email: maskEmail(live.signup.email) } : null;
  }
  const signup = await deps.store.find("unsubscribe", hash);
  return signup ? { site: siteAddress(await deps.cloud.publicSite(signup.projectId)), email: maskEmail(signup.email) } : null;
}

/** The daily cron: pending sign-ups older than 7 days, and confirmed ones whose answer is gone, are deleted. */
export const purgePendingSignups = (store: NewsletterStore, now = Date.now()) => store.purgePending(new Date(now - PENDING_MS));
