import type { ReviewAction, ReviewStatus } from "./status";

/** A review as the owner sees it (personal fields included; null once deleted or past retention). */
export interface Review {
  id: string;
  projectId: string;
  seq: number;
  /** "R-12". */
  number: string;
  status: ReviewStatus;
  name: string | null;
  initialsOnly: boolean;
  rating: number | null;
  text: string | null;
  lang: "en" | "am" | null;
  contact: string | null;
  reply: string | null;
  createdAt: Date;
  approvedAt: Date | null;
  repliedAt: Date | null;
  anonymisedAt: Date | null;
}

export interface SubmitReview {
  projectId: string;
  name: string;
  initialsOnly: boolean;
  rating: number | null;
  text: string;
  lang: "en" | "am" | null;
  contact: string | null;
  /** HMAC of the sender's network (lib/cloud/public-guard.ts). */
  senderHash: string;
  /** The Addis day (YYYY-MM-DD): one pending review per sender per site per day. */
  senderDay: string;
}

export type SubmitResult = { ok: true; review: Review } | { ok: false; reason: "pending" };

export type ActResult = { ok: true; review: Review } | { ok: false; error: "not_found" | "wrong_status"; status?: ReviewStatus };

/** What a publish bakes: the newest approved reviews, how many are approved, and the ratings' average. */
export interface ApprovedReviews {
  items: Pick<Review, "name" | "initialsOnly" | "rating" | "text" | "lang" | "reply" | "createdAt">[];
  count: number;
  /** Ratings of approved and hidden reviews (hiding a review never changes the average; deleting is for abuse and audited). */
  rated: number;
  /** Mean of those ratings (unrounded), or null without one. */
  mean: number | null;
}

/**
 * Reviews per site. Owner calls are scoped by owner and project (through `projects.owner_id`);
 * the public call only adds a pending review to a published site the guard already checked.
 */
export interface ReviewStore {
  /** Stores a pending review with the site's next number, unless this sender already has one pending today (checked by the insert). */
  submit(input: SubmitReview): Promise<SubmitResult>;
  /**
   * Before any site allowance is spent: whether this sender already has a review waiting today, and
   * how many reviews wait on the site (counted up to `cap`).
   */
  senderCheck(projectId: string, senderHash: string, senderDay: string, cap: number): Promise<{ pendingToday: boolean; waiting: number }>;
  list(ownerId: string, projectId: string, opts?: { statuses?: readonly ReviewStatus[]; limit?: number; offset?: number }): Promise<Review[]>;
  get(ownerId: string, projectId: string, seq: number): Promise<Review | null>;
  /** Approve / hide / delete (a delete clears the words, the contact and the reply). */
  act(ownerId: string, projectId: string, seq: number, action: ReviewAction): Promise<ActResult>;
  /** Sets or clears the owner's reply (not on a deleted review). */
  setReply(ownerId: string, projectId: string, seq: number, reply: string | null): Promise<ActResult>;
  /** A review number across the owner's sites (the bot): the sites that have it. */
  findProjects(ownerId: string, seq: number): Promise<string[]>;
  /** How many reviews wait for the owner. */
  pending(ownerId: string, projectId: string): Promise<number>;
  /** Owner-scoped: what the next publish bakes. */
  approved(ownerId: string, projectId: string, limit: number): Promise<ApprovedReviews>;
  /** Clears the private contact and the sender's hash of reviews sent before `before`; returns how many. */
  anonymise(before: Date, limit?: number): Promise<number>;
}
