import { and, asc, gt, inArray, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { projectVersions } from "@/lib/db/schema";

/**
 * Old one-tap versions (a look or blocks: a full copy of the site each, free and frequent) are
 * deleted by the daily cron so storage doesn't grow without end (docs/DECISIONS.md 2026-12-02).
 * A version is kept when it is among the project's last KEEP_LAST (the current draft is the
 * newest), was ever published, is the site's live version, isn't a look or blocks version (AI
 * changes, restores and templates are kept), or is the newest version carrying special sections an
 * admin approved (by `custom_hash`, saved with the version, so no files are read here).
 *
 * Every rule is in the query, so each batch is all deletable rows: kept versions never fill a
 * batch, and a run walks the partial index `project_versions_prunable_idx` in id order.
 */
export const KEEP_LAST = 30;
/** Rows deleted per batch, batches per run, and the run's time budget (the cron has 60 s for everything). */
export const BATCH = 500;
export const MAX_BATCHES = 40;
export const BUDGET_MS = 20_000;

// Written with the table's own name (not drizzle's column refs, which a DELETE may leave unqualified).
const PRUNABLE = sql.raw(`
  project_versions.published_at is null
  and (project_versions.summary like 'look:%' or project_versions.summary like 'block:%')
  and project_versions.number <= (select max(x.number) from project_versions x where x.project_id = project_versions.project_id) - ${KEEP_LAST}
  and not exists (select 1 from sites s where s.project_id = project_versions.project_id and s.published_version = project_versions.number)
  and (
    project_versions.custom_hash is null
    or (
      project_versions.custom_hash <> 'legacy'
      and (
        not exists (select 1 from custom_section_reviews r where r.project_id = project_versions.project_id and r.hash = project_versions.custom_hash and r.status = 'approved')
        or exists (select 1 from project_versions n where n.project_id = project_versions.project_id and n.custom_hash = project_versions.custom_hash and n.number > project_versions.number)
      )
    )
  )`);

export interface PruneResult {
  deleted: number;
  /** True when the run stopped early (batches or time) and more may be left for tomorrow. */
  more: boolean;
}

/** Deletes old one-tap versions in batches. */
export async function pruneVersions(db: Database, now: () => number = Date.now): Promise<PruneResult> {
  const started = now();
  let deleted = 0;
  let after: string | null = null;
  for (let i = 0; i < MAX_BATCHES; i++) {
    if (now() - started > BUDGET_MS) return { deleted, more: true };
    const batch = await db
      .select({ id: projectVersions.id })
      .from(projectVersions)
      .where(and(PRUNABLE, after ? gt(projectVersions.id, after) : undefined))
      .orderBy(asc(projectVersions.id))
      .limit(BATCH);
    if (!batch.length) return { deleted, more: false };
    after = batch.at(-1)!.id;
    // Re-checked at delete time: a version published since the batch was read stays.
    const gone = await db
      .delete(projectVersions)
      .where(and(inArray(projectVersions.id, batch.map((b) => b.id)), PRUNABLE))
      .returning({ id: projectVersions.id });
    deleted += gone.length;
    if (batch.length < BATCH) return { deleted, more: false };
  }
  return { deleted, more: true };
}
