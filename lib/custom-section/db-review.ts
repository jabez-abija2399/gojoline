import { and, asc, count, eq, gte, ne, sql } from "drizzle-orm";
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
    // One open request per project: older pending ones are superseded and their previews dropped.
    await this.db
      .update(customSectionReviews)
      .set({ status: "superseded", preview: { sections: [], css: "" } })
      .where(and(eq(customSectionReviews.projectId, input.projectId), ne(customSectionReviews.hash, input.hash), eq(customSectionReviews.status, "pending")));
    const preview = input.preview as unknown as Record<string, unknown>;
    const inserted = await this.db
      .insert(customSectionReviews)
      .values({ ...input, sections: input.sections, preview })
      // A superseded request for this very hash opens again (with today's preview).
      .onConflictDoUpdate({
        target: [customSectionReviews.projectId, customSectionReviews.hash],
        set: { status: "pending", preview, sections: input.sections, slug: input.slug, note: null, reviewedBy: null, reviewedAt: null, createdAt: sql`now()` },
        setWhere: eq(customSectionReviews.status, "superseded"),
      })
      .returning();
    if (inserted[0]) return { review: toReview(inserted[0]), created: true };
    const found = await this.find(input.projectId, input.hash);
    if (!found) throw new Error("custom review vanished");
    return { review: found, created: false };
  }

  async notifiedSince(projectId: string, since: Date) {
    const [r] = await this.db.select({ id: customSectionReviews.id }).from(customSectionReviews).where(and(eq(customSectionReviews.projectId, projectId), gte(customSectionReviews.notifiedAt, since))).limit(1);
    return Boolean(r);
  }

  async markNotified(id: string, at: Date) {
    await this.db.update(customSectionReviews).set({ notifiedAt: at }).where(eq(customSectionReviews.id, id));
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
