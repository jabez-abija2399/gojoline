import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { customSectionReviews, projectVersions } from "@/lib/db/schema";
import { reviewHash, reviewSections } from "@/lib/custom-section/review";

/**
 * Old one-tap versions (a look or blocks: a full copy of the site each, free and frequent) are
 * deleted by the daily cron so storage doesn't grow without end (docs/DECISIONS.md 2026-12-02).
 * A version is kept when it is among the project's last KEEP_LAST (the current draft is the
 * newest), was ever published, is the site's live version, isn't a look or blocks version (AI
 * changes, restores and templates are kept), or carries special sections an admin approved.
 */
export const KEEP_LAST = 30;
/** Rows looked at and deleted per batch, and batches per run (the cron has 60 s for everything). */
export const BATCH = 200;
export const MAX_BATCHES = 10;

/** Summaries the builder gives one-tap versions (lib/builder/service.ts). */
const FREE_EDIT = sql`(${projectVersions.summary} like 'look:%' or ${projectVersions.summary} like 'block:%')`;

interface Candidate {
  id: string;
  projectId: string;
  number: number;
}

/** Not the live version of the project's site (re-checked when deleting). */
// Written with the table's own name (not drizzle's column refs, which a DELETE may leave unqualified).
const NOT_LIVE = sql.raw("not exists (select 1 from sites s where s.project_id = project_versions.project_id and s.published_version = project_versions.number)");

/** One batch of versions that may go, in id order after `after`. */
async function candidates(db: Database, after: string | null): Promise<Candidate[]> {
  return db
    .select({ id: projectVersions.id, projectId: projectVersions.projectId, number: projectVersions.number })
    .from(projectVersions)
    .where(
      and(
        FREE_EDIT,
        isNull(projectVersions.publishedAt),
        sql.raw(`project_versions.number <= (select max(x.number) from project_versions x where x.project_id = project_versions.project_id) - ${KEEP_LAST}`),
        NOT_LIVE,
        after ? gt(projectVersions.id, after) : undefined,
      ),
    )
    .orderBy(asc(projectVersions.id))
    .limit(BATCH);
}

/** Candidates whose special sections an admin approved (only read for projects that have an approval). */
async function approvedOnes(db: Database, batch: Candidate[]): Promise<Set<string>> {
  const projectIds = [...new Set(batch.map((c) => c.projectId))];
  const approved = await db
    .select({ projectId: customSectionReviews.projectId, hash: customSectionReviews.hash })
    .from(customSectionReviews)
    .where(and(inArray(customSectionReviews.projectId, projectIds), eq(customSectionReviews.status, "approved")));
  if (!approved.length) return new Set();
  const hashes = new Map<string, Set<string>>();
  for (const a of approved) hashes.set(a.projectId, (hashes.get(a.projectId) ?? new Set()).add(a.hash));
  const keep = new Set<string>();
  for (const c of batch.filter((b) => hashes.has(b.projectId))) {
    const [row] = await db.select({ files: projectVersions.files }).from(projectVersions).where(eq(projectVersions.id, c.id)).limit(1);
    const sections = row ? reviewSections(row.files) : [];
    if (sections.length && hashes.get(c.projectId)!.has(reviewHash(sections))) keep.add(c.id);
  }
  return keep;
}

/** Deletes old one-tap versions in batches; returns how many went. */
export async function pruneVersions(db: Database): Promise<number> {
  let deleted = 0;
  let after: string | null = null;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const batch = await candidates(db, after);
    if (!batch.length) break;
    after = batch.at(-1)!.id;
    const keep = await approvedOnes(db, batch);
    const ids = batch.filter((c) => !keep.has(c.id)).map((c) => c.id);
    if (ids.length) {
      // Re-checked at delete time: a version published since the batch was read stays.
      const gone = await db
        .delete(projectVersions)
        .where(and(inArray(projectVersions.id, ids), isNull(projectVersions.publishedAt), NOT_LIVE))
        .returning({ id: projectVersions.id });
      deleted += gone.length;
    }
    if (batch.length < BATCH) break;
  }
  return deleted;
}
