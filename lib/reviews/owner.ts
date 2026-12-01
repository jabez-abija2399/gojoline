import { addisDate } from "@/templates/site/src/lib/booking-time";
import { initials } from "@/templates/site/src/lib/reviews";
import { reviewActions, type ReviewStatus } from "./status";
import type { Review, ReviewStore } from "./types";

/** The dashboard's views. */
export const REVIEW_VIEWS = ["all", "pending", "approved", "hidden"] as const;
export type ReviewView = (typeof REVIEW_VIEWS)[number];

const VIEW_STATUSES: Record<ReviewView, readonly ReviewStatus[] | undefined> = { all: undefined, pending: ["pending"], approved: ["approved"], hidden: ["hidden"] };

/** A review as the owner's dashboard reads it (the private contact included). */
export function ownerReviewJson(r: Review) {
  return {
    number: r.number,
    status: r.status,
    name: r.name,
    /** What the site shows as the name. */
    shownName: r.name ? (r.initialsOnly ? initials(r.name) : r.name) : null,
    rating: r.rating,
    text: r.text,
    lang: r.lang,
    contact: r.contact,
    reply: r.reply,
    /** YYYY-MM-DD, Addis Ababa (the date the site shows). */
    date: addisDate(r.createdAt.getTime()),
    createdAt: r.createdAt.toISOString(),
    actions: reviewActions(r.status),
  };
}
export type OwnerReviewJson = ReturnType<typeof ownerReviewJson>;

export interface OwnerReviewList {
  reviews: OwnerReviewJson[];
  /** More follow ("Show more" reads the next page). */
  more: boolean;
}

/** Reviews per page: each one's words and contact are in the page twice (HTML and its data), so few at a time. */
export const PAGE_SIZE = 25;

export async function ownerReviewList(store: ReviewStore, ownerId: string, projectId: string, view: ReviewView, offset = 0): Promise<OwnerReviewList> {
  // One more than a page says whether more follow.
  const list = await store.list(ownerId, projectId, { statuses: VIEW_STATUSES[view], limit: PAGE_SIZE + 1, offset });
  return { reviews: list.slice(0, PAGE_SIZE).map(ownerReviewJson), more: list.length > PAGE_SIZE };
}

/** The dashboard's first page (waiting ones first, one read), or null when the site has no review to show. */
export async function firstReviewPage(store: ReviewStore, ownerId: string, projectId: string): Promise<OwnerReviewList | null> {
  const page = await ownerReviewList(store, ownerId, projectId, "all");
  return page.reviews.length ? page : null;
}
