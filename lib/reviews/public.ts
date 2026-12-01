import { z } from "zod";
import { deny, publicGuard, senderBucket, senderHmac, senderSecretOf, type PublicInput, type PublicResult } from "@/lib/cloud/public-guard";
import type { PublicSite } from "@/lib/cloud/types";
import type { RateLimiter } from "@/lib/rate-limit";
import { keywordCheck } from "@/lib/safety/keywords";
import { addisDate } from "@/templates/site/src/lib/booking-time";
import { MAX_REVIEW_NAME, MAX_REVIEW_TEXT } from "@/templates/site/src/lib/reviews";
import type { Review, ReviewStore } from "./types";
import { MARKUP_WORDS, NUMBERS } from "./words";

/**
 * The public review API a published site calls ("Write a review"). Same guards as orders and
 * bookings (lib/cloud/public-guard.ts): a published, awake site, its own address and key, the
 * honeypot and timing, a first per-sender limit before anything is read, then the checks on the
 * words, then the allowances (spent only by reviews that passed every check), and at most one
 * pending review per sender per site per day (checked by the insert itself). Stored as pending:
 * nothing reaches the site until the owner approves it and publishes. No public read: approved
 * reviews are baked into the pages.
 */
export interface PublicReviewDeps {
  store: ReviewStore;
  limiter: RateLimiter;
  site: (projectId: string) => Promise<PublicSite | null>;
  /** Tells the owner (after the answer; never fails the request). */
  notify?: (review: Review, site: PublicSite) => void;
  /** The key senders' networks are hashed with (never stored in the clear). */
  senderSecret?: string;
  limits?: { perIpPerMinute?: number; perIpPerDay?: number; perIpPerMonth?: number; perSitePerDay?: number; perSitePerMonth?: number };
  now?: () => number;
}

/** Reviews are slower to write than a form: anything sent within 3 seconds of opening is a bot. */
export const MIN_MS = 3000;
export const SENDER_LABEL = "gojo-review-sender";
const PHONE = /^[+\d][\d\s\-()]{5,20}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,100}\.[^\s@]{2,20}$/;
/** Links and web addresses: reviews are words about the business, never a way to send visitors elsewhere. */
export const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(com|net|org|et|io|co|info|biz|xyz|top|me|ly|app|site|online|shop)\b|t\.me\/|@[a-z0-9_]{5,}\b)/i;

/** More reviews than this waiting for the owner: new ones are refused until the owner reads some. */
export const MAX_WAITING = 50;

/** Text people wrote, without control characters (line breaks kept, at most two in a row). */
const clean = (s: string) => s.replace(/[\u0000-\u0009\u000b-\u001f\u007f​-‏‪-‮⁠-⁤﻿]/g, "").replace(/\n{3,}/g, "\n\n").trim();

const body = z
  .object({
    name: z.string().transform(clean).pipe(z.string().min(1).max(MAX_REVIEW_NAME)),
    initialsOnly: z.boolean().optional(),
    rating: z.number().int().min(1).max(5).optional(),
    text: z.string().transform(clean).pipe(z.string().min(2).max(MAX_REVIEW_TEXT)),
    contact: z.string().trim().max(120).refine((v) => v === "" || PHONE.test(v) || EMAIL.test(v)).optional(),
    lang: z.enum(["en", "am"]).optional(),
    _hp: z.string().max(200).optional(),
    _ms: z.number().optional(),
  })
  .strict();

const clock = (deps: PublicReviewDeps) => (deps.now ?? Date.now)();

export async function submitReview(deps: PublicReviewDeps, input: PublicInput & { body: unknown }): Promise<PublicResult> {
  const g = await publicGuard(deps.site, input, { write: true });
  if (!g.ok) return g.result;
  const { site, allowOrigin } = g;
  const raw = (input.body && typeof input.body === "object" ? input.body : {}) as Record<string, unknown>;
  // Bots fill the hidden field or post at once: accepted silently, nothing stored.
  const elapsed = typeof raw._ms === "number" ? raw._ms : 0;
  if ((typeof raw._hp === "string" && raw._hp !== "") || elapsed < MIN_MS) return { status: 202, body: { ok: true }, allowOrigin };

  // A first cheap per-sender limit before anything is read (a flood from one network stops here).
  const ip = senderBucket(input.ip);
  if (!(await deps.limiter.hit(`review:ip:${site.siteId}:${ip}`, deps.limits?.perIpPerMinute ?? 3, 60_000)).allowed) return deny(429, "too_many", allowOrigin);

  const parsed = body.safeParse(raw);
  if (!parsed.success) return deny(422, "invalid", allowOrigin, { field: String(parsed.error.issues[0]?.path[0] ?? "") });
  const b = parsed.data;
  // The words go to the owner and, once approved, onto the site: the fast checks owners' own words get, and no links.
  const words = [b.name, b.text].join("\n");
  if (LINK.test(words)) return deny(422, "links", allowOrigin);
  if (NUMBERS.test(words)) return deny(422, "numbers", allowOrigin);
  if (MARKUP_WORDS.test(words) || keywordCheck([words, b.contact ?? ""].join("\n")).length) return deny(422, "content", allowOrigin);

  // Allowances, counted only for reviews that passed every check above.
  const L = deps.limits ?? {};
  const now = clock(deps);
  const [day, month] = await Promise.all([
    deps.limiter.hit(`review:ipday:${site.siteId}:${ip}`, L.perIpPerDay ?? 3, 86_400_000),
    deps.limiter.hit(`review:ipmonth:${site.siteId}:${ip}`, L.perIpPerMonth ?? 10, 30 * 86_400_000),
  ]);
  if (!day.allowed || !month.allowed) return deny(429, "too_many", allowOrigin);

  // Before the site's allowance is spent: a sender with one waiting today, or a site whose owner
  // has many unread, is refused without using up what other customers can send.
  const senderHash = senderHmac(SENDER_LABEL, input.ip, senderSecretOf(deps.senderSecret));
  const senderDay = addisDate(now);
  const check = await deps.store.senderCheck(site.projectId, senderHash, senderDay, MAX_WAITING + 1);
  if (check.pendingToday) return deny(429, "already_pending", allowOrigin);
  if (check.waiting > MAX_WAITING) return deny(429, "full", allowOrigin);
  const [siteDay, siteMonth] = await Promise.all([
    deps.limiter.hit(`review:site:${site.siteId}`, L.perSitePerDay ?? 30, 86_400_000),
    deps.limiter.hit(`review:sitemonth:${site.siteId}`, L.perSitePerMonth ?? 300, 30 * 86_400_000),
  ]);
  if (!siteDay.allowed || !siteMonth.allowed) return deny(429, "too_many", allowOrigin);

  const r = await deps.store.submit({
    projectId: site.projectId,
    name: b.name,
    initialsOnly: b.initialsOnly ?? false,
    rating: b.rating ?? null,
    text: b.text,
    lang: b.lang ?? null,
    contact: b.contact || null,
    senderHash,
    senderDay,
  });
  // Only two tries from one sender at the same moment get here (the check above passed for both).
  if (!r.ok) return deny(429, "already_pending", allowOrigin);
  deps.notify?.(r.review, site);
  // Nothing about the stored review goes back: the site only says thank you.
  return { status: 201, body: { ok: true }, allowOrigin };
}
