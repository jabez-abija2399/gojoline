import { timingSafeEqual } from "node:crypto";
import type { RateLimiter } from "@/lib/rate-limit";
import { soldOutLines } from "@/lib/availability/public";
import { checkSubmission, ORDER_FORM } from "./forms";
import { beginSignup, isSignupForm, type NewsletterDeps } from "./newsletter";
import type { CloudStore, PublicSite, SubmissionNotifier } from "./types";

export interface SubmitDeps {
  cloud: CloudStore;
  limiter: RateLimiter;
  notifier?: SubmissionNotifier;
  /** Per IP per site per minute (default 5) and per site per day (default 300). */
  limits?: { perIpPerMinute?: number; perSitePerDay?: number };
  /** Monthly answer allowance and Telegram notifications by the owner's plan. */
  entitlements?: (userId: string) => Promise<{ answersPerMonth: number; telegramNotify: boolean }>;
  /** Item keys the owner has marked sold out (basket orders with one are flagged). */
  soldOut?: (projectId: string) => Promise<string[]>;
  /** The live site's item names by key, for the flag the owner reads. */
  itemNames?: (ownerId: string, projectId: string) => Promise<Map<string, Partial<Record<"en" | "am", string>>>>;
  /** Sign-up forms (only an email) are confirmed by the address first (lib/cloud/newsletter.ts); without it they are refused. */
  newsletter?: NewsletterDeps;
}

export interface SubmitInput {
  projectId: string;
  formKey: string;
  origin: string | null;
  siteKey: string | null;
  ip: string;
  body: unknown;
}

export interface SubmitResult {
  status: number;
  body: Record<string, unknown>;
  /** Echoed in Access-Control-Allow-Origin when the request came from the site itself. */
  allowOrigin: string | null;
}

/** Origins allowed to post: the site's published address and its own domain. */
export function siteOrigins(site: Pick<PublicSite, "url" | "customDomain">): string[] {
  const out: string[] = [];
  if (site.url) {
    try {
      out.push(new URL(site.url).origin);
    } catch {
      // ignore malformed stored URL
    }
  }
  if (site.customDomain) out.push(`https://${site.customDomain}`);
  return out;
}

/** IPv6 visitors usually control a whole /64, so they count as one. */
export function ipBucket(ip: string): string {
  if (!ip.includes(":")) return ip;
  const parts = ip.split("::")[0]!.split(":");
  return `${parts.slice(0, 4).join(":")}::/64`;
}

export function sameKey(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function handleSubmission(deps: SubmitDeps, input: SubmitInput): Promise<SubmitResult> {
  const deny = (status: number, error: string, allowOrigin: string | null = null): SubmitResult => ({ status, body: { error }, allowOrigin });
  const site = await deps.cloud.publicSite(input.projectId);
  if (!site || site.status !== "published") return deny(404, "not_found");
  const origins = siteOrigins(site);
  const allowOrigin = input.origin && origins.includes(input.origin) ? input.origin : null;
  // Resting (taken offline by its owner): the site says so, and nothing new arrives.
  // Resting, or a free demo (never the business's own: messages must not reach us in its name).
  if (site.offline || site.demo) return deny(404, "offline", allowOrigin);
  // Browsers always send Origin on cross-site POSTs; anything else isn't the site's own form.
  if (!allowOrigin) return deny(403, "origin");
  if (!site.siteKey || !input.siteKey || !sameKey(input.siteKey, site.siteKey)) return deny(403, "key", allowOrigin);

  const body = (input.body && typeof input.body === "object" ? input.body : {}) as Record<string, unknown>;
  // Bots fill the hidden field or submit instantly: accept silently, store nothing, and
  // don't let them use up the site's daily allowance.
  const elapsed = typeof body._ms === "number" ? body._ms : 0;
  if ((typeof body._hp === "string" && body._hp !== "") || elapsed < 1500) return { status: 200, body: { ok: true }, allowOrigin };

  const ip = ipBucket(input.ip);
  const perIp = deps.limits?.perIpPerMinute ?? 5;
  const perDay = deps.limits?.perSitePerDay ?? 300;
  const [byIp, byIpDay, bySite, plan] = await Promise.all([
    deps.limiter.hit(`form:ip:${site.siteId}:${ip}`, perIp, 60_000),
    deps.limiter.hit(`form:ipday:${site.siteId}:${ip}`, 30, 86_400_000),
    deps.limiter.hit(`form:site:${site.siteId}`, perDay, 86_400_000),
    deps.entitlements ? deps.entitlements(site.ownerId) : null,
  ]);
  if (!byIp.allowed || !byIpDay.allowed || !bySite.allowed) return deny(429, "too_many", allowOrigin);

  const form = await deps.cloud.getForm(site.siteId, input.formKey);
  if (!form) return deny(404, "form_not_found", allowOrigin);
  const order = form.id === ORDER_FORM.id;
  // The sold-out note is written here only, never taken from the visitor.
  const answers = order && body.answers && typeof body.answers === "object" ? { ...(body.answers as Record<string, unknown>), sold_out: undefined } : body.answers;
  const checked = checkSubmission(form, answers);
  if (!checked.ok) {
    const why = { field: checked.field, ...(checked.reason ? { reason: checked.reason, min: checked.min, max: checked.max } : {}) };
    return { status: 422, body: { error: "invalid", ...why }, allowOrigin };
  }
  if (plan) {
    // One sender can use at most a tenth of the site's monthly answers, so nobody can
    // switch off a site's forms by filling its allowance with junk.
    const perIpMonth = Math.max(5, Math.floor(plan.answersPerMonth / 10));
    const byIpMonth = await deps.limiter.hit(`form:ipmonth:${site.siteId}:${ip}`, perIpMonth, 30 * 86_400_000);
    if (!byIpMonth.allowed) return deny(429, "too_many", allowOrigin);
    if (!(await deps.limiter.hit(`form:month:${site.siteId}`, plan.answersPerMonth, 30 * 86_400_000)).allowed) return deny(429, "plan_limit", allowOrigin);
  }

  const lang = body.lang === "am" || body.lang === "en" ? body.lang : null;
  // A sign-up list: nothing reaches the owner until the address confirms from its email.
  if (isSignupForm(form)) {
    if (!deps.newsletter) return deny(503, "unavailable", allowOrigin);
    const begun = await beginSignup(deps.newsletter, site, form, checked.data[form.fields[0]!.name] ?? "", lang, input.ip);
    if (!begun.ok) return deny(begun.error === "too_many" ? 429 : 503, begun.error, allowOrigin);
    return { status: 201, body: { ok: true, confirm: true }, allowOrigin };
  }

  // A basket order with an item the owner has since marked sold out is kept (the chat message
  // has gone already) and flagged, so the owner sees it before confirming. Orders v2 will refuse.
  // Only looked up when the order names items (sites published before keys send none).
  const named = Array.isArray(body.keys) && body.keys.some((k) => typeof k === "string" && k !== "");
  const flagged = order && named && deps.soldOut ? soldOutLines(body.keys, await deps.soldOut(site.projectId)) : [];
  if (flagged.length) {
    // The owner sees their own item names (from the live site), never the visitor's words.
    const names = deps.itemNames ? await deps.itemNames(site.ownerId, site.projectId) : new Map<string, Partial<Record<"en" | "am", string>>>();
    const said = (key: string) => {
      const n = names.get(key);
      return (lang && n?.[lang]) || n?.en || n?.am || key;
    };
    checked.data.sold_out = [...new Set(flagged.map((f) => f.key))].map(said).join("\n").slice(0, 2000);
  }
  const submission = await deps.cloud.addSubmission({
    siteId: site.siteId,
    projectId: site.projectId,
    ownerId: site.ownerId,
    formKey: form.id,
    kind: form.kind,
    data: checked.data,
    lang,
  });
  // Telegram alerts only on a plan that includes them (Free: the answer waits in Messages). A
  // linked Free owner keeps the link, so alerts resume after an upgrade without relinking.
  if (plan?.telegramNotify === true) await deps.notifier?.notify(submission, form).catch((e: unknown) => console.error("notify failed", e instanceof Error ? e.message : "unknown"));
  return { status: 201, body: flagged.length ? { ok: true, soldOut: flagged.map((f) => f.key) } : { ok: true }, allowOrigin };
}
