import type { PublicSite } from "@/lib/cloud/types";
import type { RateLimiter } from "@/lib/rate-limit";
import type { Review, ReviewStore } from "./types";

/**
 * The private contact and the sender's network hash are cleared this long after a review (as orders
 * and bookings; Ethiopia's data-protection law needs the founder's legal check). The review itself
 * stays as long as the owner keeps it (it is public once approved).
 */
export const REVIEW_RETENTION_DAYS = 180;

/** The daily job's step: clears old contacts and sender hashes (in batches). */
export async function anonymiseOldReviews(store: Pick<ReviewStore, "anonymise">, now: number, batches = 5): Promise<number> {
  const before = new Date(now - REVIEW_RETENTION_DAYS * 86_400_000);
  let total = 0;
  for (let i = 0; i < batches; i++) {
    const n = await store.anonymise(before, 1000);
    total += n;
    if (n < 1000) break;
  }
  return total;
}

/** More reviews than this in an hour turn into one "many reviews" alert instead of one each. */
export const BURST_PER_HOUR = 5;

/**
 * Alerts only on plans with Telegram alerts (as orders and bookings), after the customer's answer:
 * up to 5 a site an hour, then one alert that many reviews are coming in, then quiet for the hour.
 */
export function reviewAlerts(deps: { entitlements: (userId: string) => Promise<{ telegramNotify: boolean }>; limiter: RateLimiter; send: (event: "new" | "burst", review: Review, site: PublicSite) => Promise<void> }) {
  return async (review: Review, site: PublicSite): Promise<void> => {
    if (!(await deps.entitlements(site.ownerId)).telegramNotify) return;
    if ((await deps.limiter.hit(`review:alerts:${site.projectId}`, BURST_PER_HOUR, 3_600_000)).allowed) return deps.send("new", review, site);
    if ((await deps.limiter.hit(`review:burst:${site.projectId}`, 1, 3_600_000)).allowed) return deps.send("burst", review, site);
  };
}
