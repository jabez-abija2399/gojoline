/**
 * Review statuses: a customer's review waits (`pending`) until the owner approves it (shown on the
 * site from the next publish), hides it (kept, not shown) or deletes it (its words are cleared).
 * A hidden review can be approved again; a deleted one is gone.
 */
export const REVIEW_STATUSES = ["pending", "approved", "hidden", "deleted"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const REVIEW_ACTIONS = ["approve", "hide", "delete"] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

export const REVIEW_TRANSITIONS: Record<ReviewAction, { from: readonly ReviewStatus[]; to: ReviewStatus }> = {
  approve: { from: ["pending", "hidden"], to: "approved" },
  hide: { from: ["pending", "approved"], to: "hidden" },
  delete: { from: ["pending", "approved", "hidden"], to: "deleted" },
};

export const isReviewStatus = (v: unknown): v is ReviewStatus => typeof v === "string" && (REVIEW_STATUSES as readonly string[]).includes(v);

export function nextReviewStatus(from: ReviewStatus, action: ReviewAction): { ok: true; to: ReviewStatus } | { ok: false } {
  const t = REVIEW_TRANSITIONS[action];
  return t.from.includes(from) ? { ok: true, to: t.to } : { ok: false };
}

/** What the owner can do with a review now, the usual first. */
export function reviewActions(status: ReviewStatus): ReviewAction[] {
  return REVIEW_ACTIONS.filter((a) => REVIEW_TRANSITIONS[a].from.includes(status));
}

/** Short review numbers, per site: "R-1", "R-12" (orders are "A-0001", bookings "B-0001"). */
export const MAX_REVIEW_SEQ = 9_999_999;

export function formatReviewNumber(seq: number): string {
  if (!Number.isInteger(seq) || seq < 1 || seq > MAX_REVIEW_SEQ) throw new Error("review number out of range");
  return `R-${seq}`;
}

/** "R-12", "r12", "R 12" → 12; anything else → null. */
export function parseReviewNumber(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const m = /^\s*[Rr][\s-]?(\d{1,7})\s*$/.exec(raw);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= MAX_REVIEW_SEQ ? n : null;
}

/** A stored number for display: never throws. */
export const reviewLabel = (seq: number) => (Number.isInteger(seq) && seq >= 1 && seq <= MAX_REVIEW_SEQ ? formatReviewNumber(seq) : `#${seq}`);
