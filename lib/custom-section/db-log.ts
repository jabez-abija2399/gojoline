import { asc, gte } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { customSectionAttempts } from "@/lib/db/schema";
import { summarize, type CustomAttempt, type CustomSectionLog } from "./log";

const MAX_PROBLEMS = 2000;
/** The report reads at most this many tries (a pilot's worth); older ones are left out. */
const MAX_REPORT_ROWS = 20_000;

/** Custom-section tries in Postgres. Recording never breaks the owner's request. */
export class DbCustomSectionLog implements CustomSectionLog {
  constructor(private db: Database) {}

  async record(a: CustomAttempt) {
    try {
      await this.db.insert(customSectionAttempts).values({ ...a, problems: a.problems?.slice(0, MAX_PROBLEMS) ?? null, sectionName: a.sectionName?.slice(0, 80) ?? null });
    } catch (error) {
      console.error("custom_section_attempts insert failed", error instanceof Error ? error.message : "unknown");
    }
  }

  async report(since: Date) {
    const rows = await this.db.select().from(customSectionAttempts).where(gte(customSectionAttempts.createdAt, since)).orderBy(asc(customSectionAttempts.createdAt)).limit(MAX_REPORT_ROWS);
    return summarize(rows.map((r) => ({ ...r, stage: r.stage as CustomAttempt["stage"], outcome: r.outcome as CustomAttempt["outcome"], costNanoUsd: Number(r.costNanoUsd) })));
  }
}
