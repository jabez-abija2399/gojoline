import { z } from "zod";
import type { RateLimiter } from "@/lib/rate-limit";
import { sameKey, siteOrigins } from "@/lib/cloud/submit";
import { addisDay } from "@/lib/dashboard/stats";
import type { PublicSite } from "@/lib/cloud/types";
import { keywordCheck } from "@/lib/safety/keywords";
import { TRACK_PATH, trackFragment } from "@/templates/site/src/lib/order";
import { parseOrderNumber } from "./number";
import { MAX_LINES, priceOrder } from "./pricing";
import type { OrderSite, PayAccount } from "./site";
import { NEEDS_OWNER, type OrderStatus } from "./status";
import { newOrderToken, tokenHashOf } from "./token";
import type { Order, OrderStore } from "./types";

/**
 * The public order API a published site calls (Data API style): only from the site's own
 * addresses, with its key, rate-limited per address and per site. Prices and the total always come
 * from the published catalogue; the browser only says which items and how many.
 */
export interface PublicOrderDeps {
  store: OrderStore;
  limiter: RateLimiter;
  /** The site as the Data API knows it (status, key, addresses, owner). */
  site: (projectId: string) => Promise<PublicSite | null>;
  /** The published version's catalogue, ordering switches and pay accounts (owner-scoped read; `version` from the site). */
  orderSite: (ownerId: string, projectId: string, version?: number | null) => Promise<OrderSite | null>;
  /** Item keys the owner marked sold out, read fresh for each order. */
  soldOut: (projectId: string) => Promise<string[]>;
  /** Monthly answer allowance and Telegram alerts by the owner's plan (orders count as answers). */
  entitlements?: (userId: string) => Promise<{ answersPerMonth: number; telegramNotify: boolean }>;
  /** Tells the owner (Telegram) about a new order or a payment to check; never fails the request. */
  /** Tells the owner (after the answer; the plan, throttling and reused-ID lookup happen there: lib/orders/alerts.ts). */
  notify?: (event: "placed" | "claimed", order: Order, site: PublicSite) => void;
  limits?: { perIpPerMinute?: number; perIpPerDay?: number; perSitePerDay?: number };
  /** The day (Addis Ababa) blocked orders are counted on; for tests. */
  now?: () => number;
}

export interface PublicInput {
  projectId: string;
  origin: string | null;
  siteKey: string | null;
  ip: string;
}

export interface PublicResult {
  status: number;
  body: Record<string, unknown>;
  allowOrigin: string | null;
}

/** Phone numbers as forms accept them ("+251 911 22 33 44", "0911223344"). */
const PHONE = /^[+\d][\d\s\-()]{5,20}$/;

const placeBody = z.object({
  lines: z.array(z.object({ item: z.unknown(), qty: z.unknown() })).min(1).max(MAX_LINES),
  method: z.enum(["pickup", "delivery"]),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().regex(PHONE),
  address: z.string().trim().max(300).optional(),
  note: z.string().trim().max(300).optional(),
  lang: z.enum(["en", "am"]).optional(),
});

/** A transfer's transaction ID as banks and Telebirr print it ("FT24123ABC12", "CHG12AB3CD"). */
export const TX_REF = /^[A-Za-z0-9][A-Za-z0-9-]{5,31}$/;
const claimBody = z.object({ t: z.string().max(64), ref: z.string().trim().transform((s) => s.replace(/\s+/g, "")).pipe(z.string().regex(TX_REF)), method: z.enum(["telebirr", "cbe", "other"]) });

/**
 * The sender, for a site's limits: an IPv4 address, or an IPv6 /48 (one home or office network can
 * hold many /64s, so a /64 bucket would let one sender look like many).
 */
export function senderBucket(ip: string): string {
  if (!ip.includes(":")) return ip;
  // Expanded to eight groups first, so every way of writing an address gives the same /48.
  const clean = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0]!;
  const [head = "", tail] = clean.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups.slice(0, 3).map((g) => (parseInt(g || "0", 16) || 0).toString(16)).join(":")}::/48`;
}

const deny = (status: number, error: string, allowOrigin: string | null = null, extra: Record<string, unknown> = {}): PublicResult => ({ status, body: { error, ...extra }, allowOrigin });

/** The site's own origin and key, a published site: the same checks as forms. */
async function guard(deps: PublicOrderDeps, input: PublicInput, opts: { write: boolean }): Promise<{ ok: true; site: PublicSite; allowOrigin: string } | { ok: false; result: PublicResult }> {
  const site = await deps.site(input.projectId);
  if (!site || site.status !== "published") return { ok: false, result: deny(404, "not_found") };
  const allowOrigin = input.origin && siteOrigins(site).includes(input.origin) ? input.origin : null;
  // A resting site takes no new orders, but its customers can still follow theirs.
  if (opts.write && site.offline) return { ok: false, result: deny(404, "offline", allowOrigin) };
  if (!allowOrigin) return { ok: false, result: deny(403, "origin") };
  if (!site.siteKey || !input.siteKey || !sameKey(input.siteKey, site.siteKey)) return { ok: false, result: deny(403, "key", allowOrigin) };
  return { ok: true, site, allowOrigin };
}

/** What the tracking page says should happen next. */
export function nextStep(status: OrderStatus, canPay: boolean): "pay" | "wait_confirm" | "wait" | "preparing" | "ready" | "done" | "cancelled" {
  if (status === "placed") return canPay ? "pay" : "wait";
  if (status === "payment_claimed") return "wait_confirm";
  if (status === "confirmed" || status === "paid") return "preparing";
  if (status === "ready") return "ready";
  if (status === "delivered") return "done";
  return "cancelled";
}

/** A transaction ID shown back on the tracking page: only its last 4 characters. */
export const maskRef = (ref: string | null) => (ref ? `••••${ref.slice(-4)}` : null);

/** What a tracking link shows: never the customer's phone, address or note. */
export function publicOrder(order: Order, pay: PayAccount[]) {
  const canPay = pay.length > 0;
  return {
    number: order.number,
    status: order.status,
    next: nextStep(order.status, canPay),
    lines: order.lines.map((l) => ({ name: l.name, qty: l.qty, unitMinor: l.unitMinor })),
    currency: order.currency,
    totalMinor: order.totalMinor,
    method: order.method,
    placedAt: order.createdAt.toISOString(),
    claimedAt: order.claimedAt?.toISOString() ?? null,
    confirmedAt: (order.confirmedAt ?? order.paidAt)?.toISOString() ?? null,
    readyAt: order.readyAt?.toISOString() ?? null,
    deliveredAt: order.deliveredAt?.toISOString() ?? null,
    cancelledAt: order.cancelledAt?.toISOString() ?? null,
    txRef: maskRef(order.txRef),
    // How to pay, while paying is still the next step.
    pay: NEEDS_OWNER.includes(order.status) ? pay : [],
  };
}

export async function placeOrder(deps: PublicOrderDeps, input: PublicInput & { body: unknown }): Promise<PublicResult> {
  const g = await guard(deps, input, { write: true });
  if (!g.ok) return g.result;
  const { site, allowOrigin } = g;
  const body = (input.body && typeof input.body === "object" ? input.body : {}) as Record<string, unknown>;
  // Bots fill the hidden field or post at once: accepted silently, nothing stored, no number.
  const elapsed = typeof body._ms === "number" ? body._ms : 0;
  if ((typeof body._hp === "string" && body._hp !== "") || elapsed < 1500) return { status: 202, body: { ok: true }, allowOrigin };

  // Per sender first (cheap, and a flood from one network can't touch the site's own allowance).
  const ip = senderBucket(input.ip);
  const blocked = (error: string) => {
    // The owner sees that orders were refused today (written at most 30 times a minute per site).
    void deps.limiter
      .hit(`order:blockednote:${site.siteId}`, 30, 60_000)
      .then((r) => (r.allowed ? deps.store.noteBlocked(site.projectId, addisDay((deps.now ?? Date.now)())) : undefined))
      .catch(() => undefined);
    return deny(429, error, allowOrigin);
  };
  const [byIp, byIpDay] = await Promise.all([
    deps.limiter.hit(`order:ip:${site.siteId}:${ip}`, deps.limits?.perIpPerMinute ?? 5, 60_000),
    deps.limiter.hit(`order:ipday:${site.siteId}:${ip}`, deps.limits?.perIpPerDay ?? 30, 86_400_000),
  ]);
  if (!byIp.allowed || !byIpDay.allowed) return blocked("too_many");

  const parsed = placeBody.safeParse(body);
  if (!parsed.success) return deny(422, "invalid", allowOrigin, { field: String(parsed.error.issues[0]?.path[0] ?? "") });
  const b = parsed.data;
  const address = b.method === "delivery" ? (b.address ?? "") : "";
  if (b.method === "delivery" && address.length < 3) return deny(422, "invalid", allowOrigin, { field: "address" });
  // Free text goes to the owner's dashboard and Telegram: the same fast checks as owners' own words.
  if (keywordCheck([b.name, address, b.note ?? ""].join("\n")).length) return deny(422, "content", allowOrigin);

  const [live, soldOut] = await Promise.all([deps.orderSite(site.ownerId, site.projectId, site.publishedVersion), deps.soldOut(site.projectId)]);
  if (!live?.ordering) return deny(409, "ordering_off", allowOrigin);
  if (b.method === "delivery" && !live.delivery) return deny(422, "invalid", allowOrigin, { field: "method" });
  const priced = priceOrder(b.lines as { item: unknown; qty: unknown }[], live.items, new Set(soldOut));
  if (!priced.ok) return priced.error === "lines" ? deny(422, "lines", allowOrigin, { lines: priced.problems }) : deny(422, priced.error, allowOrigin);

  // The site's allowances count only orders that passed every check (refused tries spend nothing).
  // Orders have their own counters, so a flood of orders can never switch off the contact forms.
  const plan = deps.entitlements ? await deps.entitlements(site.ownerId) : null;
  if (!(await deps.limiter.hit(`order:site:${site.siteId}`, deps.limits?.perSitePerDay ?? 300, 86_400_000)).allowed) return blocked("too_many");
  if (plan) {
    // One sender can use at most a tenth of the site's monthly orders.
    const perIpMonth = Math.max(5, Math.floor(plan.answersPerMonth / 10));
    if (!(await deps.limiter.hit(`order:ipmonth:${site.siteId}:${ip}`, perIpMonth, 30 * 86_400_000)).allowed) return blocked("too_many");
    if (!(await deps.limiter.hit(`order:month:${site.siteId}`, plan.answersPerMonth, 30 * 86_400_000)).allowed) return blocked("plan_limit");
  }

  const { token, hash } = newOrderToken();
  const order = await deps.store.place({
    projectId: site.projectId,
    tokenHash: hash,
    lines: priced.lines,
    currency: priced.currency,
    totalMinor: priced.totalMinor,
    lang: b.lang ?? null,
    contact: { method: b.method, name: b.name, phone: b.phone, address: address || null, note: b.note || null },
  });
  deps.notify?.("placed", order, site);
  const lang = b.lang ?? live.firstLang;
  const path = `${lang === live.firstLang ? "" : `/${lang}`}${TRACK_PATH}`;
  return {
    status: 201,
    body: {
      number: order.number,
      token,
      // The secret link (shown to the customer and kept in their browser) and the plain page (for chat messages).
      trackUrl: `${allowOrigin}${path}${trackFragment(order.number, token)}`,
      pageUrl: `${allowOrigin}${path}`,
      // What the order is, as the server priced it: the site shows and sends only this.
      currency: order.currency,
      totalMinor: order.totalMinor,
      lines: order.lines.map((l) => ({ item: l.key, name: l.name, qty: l.qty, unitMinor: l.unitMinor })),
    },
    allowOrigin,
  };
}

/** The pay accounts, read only while paying is the order's next step. */
async function payFor(deps: PublicOrderDeps, site: PublicSite, order: Order): Promise<PayAccount[]> {
  if (!NEEDS_OWNER.includes(order.status)) return [];
  return (await deps.orderSite(site.ownerId, site.projectId, site.publishedVersion))?.pay ?? [];
}

export async function trackOrder(deps: PublicOrderDeps, input: PublicInput & { number: string; token: unknown }): Promise<PublicResult> {
  const g = await guard(deps, input, { write: false });
  if (!g.ok) return g.result;
  const seq = parseOrderNumber(input.number);
  const hash = tokenHashOf(input.token);
  if (!(await deps.limiter.hit(`order:track:${g.site.siteId}:${senderBucket(input.ip)}`, 60, 60_000)).allowed) return deny(429, "too_many", g.allowOrigin);
  // A wrong number and a wrong secret look the same.
  const order = seq && hash ? await deps.store.byToken(g.site.projectId, seq, hash) : null;
  if (!order) return deny(404, "not_found", g.allowOrigin);
  return { status: 200, body: publicOrder(order, await payFor(deps, g.site, order)), allowOrigin: g.allowOrigin };
}

export async function claimPayment(deps: PublicOrderDeps, input: PublicInput & { number: string; body: unknown }): Promise<PublicResult> {
  const g = await guard(deps, input, { write: false });
  if (!g.ok) return g.result;
  if (!(await deps.limiter.hit(`order:claim:${g.site.siteId}:${senderBucket(input.ip)}`, 10, 60_000)).allowed) return deny(429, "too_many", g.allowOrigin);
  const parsed = claimBody.safeParse(input.body);
  if (!parsed.success) return deny(422, "invalid", g.allowOrigin, { field: String(parsed.error.issues[0]?.path[0] ?? "") });
  const seq = parseOrderNumber(input.number);
  const hash = tokenHashOf(parsed.data.t);
  if (!seq || !hash) return deny(404, "not_found", g.allowOrigin);
  const r = await deps.store.claim(g.site.projectId, seq, hash, parsed.data.ref, parsed.data.method);
  if (!r.ok) {
    if (r.error === "not_found") return deny(404, "not_found", g.allowOrigin);
    if (r.error === "too_many_claims") return deny(429, "too_many_claims", g.allowOrigin);
    return deny(409, "wrong_status", g.allowOrigin, { status: r.status });
  }
  deps.notify?.("claimed", r.order, g.site);
  return { status: 200, body: publicOrder(r.order, await payFor(deps, g.site, r.order)), allowOrigin: g.allowOrigin };
}
