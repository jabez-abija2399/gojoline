import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { projects } from "@/lib/db/schema";
import { makeUser, testDb } from "@/test/db";
import { DbCustomSectionLog } from "./db-log";
import { MemoryCustomSectionLog, summarize, type CustomAttempt } from "./log";

const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 10, n));
function attempt(runId: string, n: number, ok: boolean, extra: Partial<CustomAttempt> = {}): CustomAttempt {
  return {
    runId, projectId: "p1", userId: "u1", sectionId: "roast-steps", sectionName: "Roast steps", attempt: n, stage: ok ? "passed" : "build", ok, outcome: null, problems: ok ? null : "error",
    model: "claude-opus-5-5", inputTokens: 3000, outputTokens: 2000, cacheReadTokens: 0, cacheWriteTokens: 0, costNanoUsd: 50_000_000, codeBytes: 1800, createdAt: at(n), ...extra,
  };
}

describe("custom section pilot report", () => {
  it("measures first-try passes, passes, fallbacks and cost per finished section", () => {
    const report = summarize([
      attempt("r1", 1, true, { outcome: "passed" }),
      attempt("r2", 1, false, { stage: "static" }),
      attempt("r2", 2, true, { outcome: "passed" }),
      attempt("r3", 1, false, { sectionId: "size-guide" }),
      attempt("r3", 2, false, { sectionId: "size-guide" }),
      attempt("r3", 3, false, { outcome: "fallback", sectionId: "size-guide" }),
    ]);
    expect(report.runs).toBe(3);
    expect(report.firstTryPassRate).toBeCloseTo(1 / 3);
    expect(report.passRate).toBeCloseTo(2 / 3);
    // r1 cost one try, r2 two: 1.5 tries on average.
    expect(report.costPerPassedRunNanoUsd).toBe(75_000_000);
    expect(report.failuresByStage).toEqual({ static: 1, build: 3 });
    expect(report.sections[0]).toMatchObject({ sectionId: "roast-steps", runs: 2, passedRuns: 2, firstTryPasses: 1, attempts: 3 });
    expect(report.sections.find((s) => s.sectionId === "size-guide")).toMatchObject({ runs: 1, passedRuns: 0, fallbacks: 1, costNanoUsd: 150_000_000 });
  });

  it("is empty with no tries", () => {
    expect(summarize([])).toMatchObject({ runs: 0, firstTryPassRate: 0, passRate: 0, costPerPassedRunNanoUsd: 0, sections: [] });
  });

  it("memory log filters by date", async () => {
    const log = new MemoryCustomSectionLog();
    await log.record(attempt("r1", 1, true, { outcome: "passed" }));
    expect((await log.report(at(30))).runs).toBe(0);
    expect((await log.report(at(0))).runs).toBe(1);
  });

  it("stores tries in Postgres with integer cost and clipped problems", async () => {
    const db = await testDb();
    await makeUser(db, "u1");
    const [p] = await db.insert(projects).values({ ownerId: "u1", name: "Selam", locale: "en" }).returning();
    const log = new DbCustomSectionLog(db);
    const runId = randomUUID();
    await log.record(attempt(runId, 1, false, { projectId: p!.id, problems: "x".repeat(5000), createdAt: new Date() }));
    await log.record(attempt(runId, 2, true, { projectId: p!.id, outcome: "passed", createdAt: new Date() }));
    const report = await log.report(new Date(Date.now() - 60_000));
    expect(report).toMatchObject({ runs: 1, passRate: 1, firstTryPassRate: 0, costPerPassedRunNanoUsd: 100_000_000 });
    expect(report.sections[0]!.projectId).toBe(p!.id);
  }, 30_000);
});
