import { createHash } from "node:crypto";
import { simpleEmail, type EmailSender } from "@/lib/providers/notify/email";
import type { RateLimiter } from "@/lib/rate-limit";
import type { FormDef } from "./forms";
import type { NewsletterStore } from "./newsletter-store";
import { newSecret, secretHashOf } from "./secret-token";
import type { CloudStore, PublicSite, Submission } from "./types";

/*
 * Double opt-in for a site's email list (a form whose only field is an email, like the boutique's
 * newsletter): the visitor's address gets an email with a link, and only after that link is used
 * does the address reach the owner's list (an answer in Messages, its CSV, Telegram). So nobody can
 * put someone else's address on a list. Pending sign-ups expire after 7 days; every email carries
 * an unsubscribe link that takes the address off again.
 */

export const PENDING_DAYS = 7;
const PENDING_MS = PENDING_DAYS * 86_400_000;
/** Confirmation emails: per site a day, and per address a day across all sites. */
export const LIMITS = { perSiteDay: 50, perAddressDay: 3 } as const;
const CONFIRM = "newsletter-confirm";
const LEAVE = "newsletter-leave";

/** A form that only asks for an email: a sign-up list. */
export function isSignupForm(form: Pick<FormDef, "fields">): boolean {
  return form.fields.length === 1 && form.fields[0]!.type === "email";
}

/** The site's address as people know it: its own domain, else its published address's host. */
export function siteAddress(site: Pick<PublicSite, "url" | "customDomain"> | null): string {
  if (site?.customDomain) return site.customDomain;
  try {
    return site?.url ? new URL(site.url).host : "";
  } catch {
    return "";
  }
}

export interface NewsletterDeps {
  store: NewsletterStore;
  cloud: CloudStore;
  limiter: RateLimiter;
  email: EmailSender | null;
  /** Gojoline's own address, for the links (no trailing slash). */
  appUrl: string;
  /** Tells the owner about a confirmed sign-up (the same alert as other answers). */
  notify?: (submission: Submission, form: FormDef) => Promise<void>;
  now?: () => number;
}

export type BeginResult = { ok: true } | { ok: false; error: "too_many" | "unavailable" };

/** Called by the form route for a sign-up form, after the usual checks: sends the confirmation email. */
export async function beginSignup(deps: NewsletterDeps, site: PublicSite, form: FormDef, emailRaw: string, lang: "en" | "am" | null): Promise<BeginResult> {
  if (!deps.email) return { ok: false, error: "unavailable" };
  const email = emailRaw.trim().toLowerCase();
  const address = createHash("sha256").update(`gojo-newsletter:${email}`).digest("hex").slice(0, 32);
  const [bySite, byAddress] = await Promise.all([
    deps.limiter.hit(`newsletter:site:${site.siteId}`, LIMITS.perSiteDay, 86_400_000),
    deps.limiter.hit(`newsletter:address:${address}`, LIMITS.perAddressDay, 86_400_000),
  ]);
  if (!bySite.allowed || !byAddress.allowed) return { ok: false, error: "too_many" };
  const confirm = newSecret(CONFIRM);
  const leave = newSecret(LEAVE);
  const state = await deps.store.begin({ siteId: site.siteId, projectId: site.projectId, ownerId: site.ownerId, formKey: form.id, email, lang, confirmHash: confirm.hash, unsubscribeHash: leave.hash });
  // Already on the list: the visitor sees the same answer, and the address gets no more mail.
  if (state === "listed") return { ok: true };
  const l = lang ?? "en";
  const link = (a: "confirm" | "leave", token: string) => `${deps.appUrl}/${l}/subscription?a=${a}&t=${token}`;
  const where = siteAddress(site);
  const body = simpleEmail({
    en: [`Please confirm that you want news from ${where}.`, `Confirm: ${link("confirm", confirm.token)}`, `The link works for ${PENDING_DAYS} days. If you didn't ask for this, ignore this email and you won't be added.`, `Stop at any time: ${link("leave", leave.token)}`],
    am: [`ከ${where} ዜና ማግኘት እንደሚፈልጉ እባክዎ ያረጋግጡ፦ ${link("confirm", confirm.token)}`, `ሊንኩ ለ${PENDING_DAYS} ቀናት ይሠራል። ይህን ካልጠየቁ ኢሜይሉን ይተዉት፤ አይመዘገቡም።`, `በማንኛውም ጊዜ ለማቆም፦ ${link("leave", leave.token)}`],
  });
  await deps.email.send({ to: email, subject: `Confirm your subscription · ምዝገባዎን ያረጋግጡ (${where})`, ...body });
  return { ok: true };
}

export type LinkResult = { ok: true; site: string } | { ok: false };

/** The confirmation link was used: the address joins the owner's list (an answer), once. */
export async function confirmSignup(deps: NewsletterDeps, token: unknown): Promise<LinkResult> {
  const hash = secretHashOf(CONFIRM, token);
  if (!hash) return { ok: false };
  const now = deps.now?.() ?? Date.now();
  const signup = await deps.store.confirm(hash, new Date(now - PENDING_MS));
  if (!signup) return { ok: false };
  const [form, site] = await Promise.all([deps.cloud.getForm(signup.siteId, signup.formKey), deps.cloud.publicSite(signup.projectId)]);
  const field = form && isSignupForm(form) ? form.fields[0]!.name : "email";
  const submission = await deps.cloud.addSubmission({ siteId: signup.siteId, projectId: signup.projectId, ownerId: signup.ownerId, formKey: signup.formKey, kind: form?.kind ?? "registration", data: { [field]: signup.email }, lang: signup.lang });
  await deps.store.attach(signup.id, submission.id);
  if (form && deps.notify) await deps.notify(submission, form).catch(() => undefined);
  return { ok: true, site: siteAddress(site) };
}

/** The unsubscribe link was used: the sign-up and its answer are deleted. */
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
  const signup = await deps.store.find(action === "confirm" ? "confirm" : "unsubscribe", hash);
  if (!signup) return null;
  if (action === "confirm" && (signup.status !== "pending" || signup.createdAt.getTime() <= (deps.now?.() ?? Date.now()) - PENDING_MS)) return null;
  return { site: siteAddress(await deps.cloud.publicSite(signup.projectId)) };
}

/** The daily cron: pending sign-ups older than 7 days are deleted. */
export const purgePendingSignups = (store: NewsletterStore, now = Date.now()) => store.purgePending(new Date(now - PENDING_MS));
