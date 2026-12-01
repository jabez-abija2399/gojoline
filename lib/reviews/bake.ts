import { addisDate } from "@/templates/site/src/lib/booking-time";
import { postDates } from "@/templates/site/src/lib/posts";
import { averageOf, cleanShown, initials, MAX_SHOWN, MIN_RATED } from "@/templates/site/src/lib/reviews";
import type { ReviewsShown } from "@/templates/site/src/lib/types";
import type { ReviewStore } from "./types";

/** The day as each language's pages show it (Ethiopian calendar in Amharic), baked so pages need no calendar code. */
const shownDates = (day: string) => ({ en: postDates(day, "en")[0]!, am: postDates(day, "am")[0]! });

/** The site has a reviews section (only then does a publish read and bake reviews). */
export const usesReviews = (siteJson: string | undefined) => /"type"\s*:\s*"reviews"/.test(siteJson ?? "");

/**
 * What a publish bakes into the site: the newest approved reviews (at most MAX_SHOWN; name or
 * initials, rating, words, the day, the owner's reply), how many are approved, and their average
 * once MIN_RATED have a rating. Never a pending, hidden or deleted review, never a contact.
 * Passed through the site's own cleaner, so what is checked is exactly what the build gets.
 */
export async function bakeReviews(store: Pick<ReviewStore, "approved">, ownerId: string, projectId: string): Promise<ReviewsShown> {
  const a = await store.approved(ownerId, projectId, MAX_SHOWN);
  const items = a.items.flatMap((r) =>
    r.name && r.text
      ? [{ name: r.initialsOnly ? initials(r.name) : r.name, text: r.text, date: addisDate(r.createdAt.getTime()), dates: shownDates(addisDate(r.createdAt.getTime())), ...(r.rating ? { rating: r.rating } : {}), ...(r.lang ? { lang: r.lang } : {}), ...(r.reply ? { reply: r.reply } : {}) }]
      : [],
  );
  const average = a.mean !== null && a.rated >= MIN_RATED ? averageOf([a.mean], 1) : null;
  return cleanShown({ items, count: a.count, rated: a.rated, average });
}
