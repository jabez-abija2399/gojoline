import { and, asc, count, eq } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { customSectionReviews } from "@/lib/db/schema";
import type { CustomReview, CustomReviewStore, DecideResult, ReviewPreview, ReviewRequest, ReviewSection, ReviewStatus } from "./review";

type Row = typeof customSectionReviews.$inferSelect;

const toReview = (r: Row): CustomReview => ({
  ...r,
  status: r.status as ReviewStatus,
  sections: r.sections as ReviewSection[],
  preview: r.preview as unknown as ReviewPreview,
});

/** Special-section reviews in Postgres (one row per project and hash). */
export class DbCustomReviewStore implements CustomReviewStore {
  constructor(private db: Database) {}

  async find(projectId: string, hash: string) {
    const [r] = await this.db.select().from(customSectionReviews).where(and(eq(customSectionReviews.projectId, projectId), eq(customSectionReviews.hash, hash))).limit(1);
    return r ? toReview(r) : null;
  }

  async request(input: ReviewRequest) {
    const inserted = await this.db
      .insert(customSectionReviews)
      .values({ ...input, sections: input.sections, preview: input.preview as unknown as Record<string, unknown> })
      .onConflictDoNothing({ target: [customSectionReviews.projectId, customSectionReviews.hash] })
      .returning();
    if (inserted[0]) return { review: toReview(inserted[0]), created: true };
    const found = await this.find(input.projectId, input.hash);
    if (!found) throw new Error("custom review vanished");
    return { review: found, created: false };
  }

  async get(id: string) {
    const [r] = await this.db.select().from(customSectionReviews).where(eq(customSectionReviews.id, id)).limit(1);
    return r ? toReview(r) : null;
  }

  async pending(limit: number) {
    const rows = await this.db.select().from(customSectionReviews).where(eq(customSectionReviews.status, "pending")).orderBy(asc(customSectionReviews.createdAt)).limit(limit);
    return rows.map(toReview);
  }

  async countPending() {
    const [r] = await this.db.select({ n: count() }).from(customSectionReviews).where(eq(customSectionReviews.status, "pending"));
    return Number(r?.n ?? 0);
  }

  async decide(id: string, status: "approved" | "rejected", adminId: string, note: string | null): Promise<DecideResult> {
    // Only a pending request changes (two admins at once: the second is told it's done).
    const done = await this.db
      .update(customSectionReviews)
      .set({ status, reviewedBy: adminId, reviewedAt: new Date(), note })
      .where(and(eq(customSectionReviews.id, id), eq(customSectionReviews.status, "pending")))
      .returning({ id: customSectionReviews.id });
    if (done.length) return "ok";
    return (await this.get(id)) ? "already_reviewed" : "not_found";
  }
}
