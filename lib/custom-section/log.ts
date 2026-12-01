/**
 * Every try at writing a custom section, kept to measure the pilot: the first-try pass rate,
 * the cost per finished section and which sections are worth turning into template components.
 */
export type AttemptStage = "answer" | "static" | "content" | "safety" | "build" | "passed";
export type RunOutcome = "passed" | "fallback" | "failed";

export interface CustomAttempt {
  runId: string;
  projectId: string;
  userId: string;
  sectionId: string;
  sectionName: string | null;
  attempt: number;
  stage: AttemptStage;
  ok: boolean;
  /** Set on a run's last try. */
  outcome: RunOutcome | null;
  problems: string | null;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costNanoUsd: number;
  codeBytes: number;
  createdAt: Date;
}

/** One custom section on one site, across every time it was written. */
export interface CustomSectionStats {
  projectId: string;
  sectionId: string;
  sectionName: string | null;
  runs: number;
  attempts: number;
  passedRuns: number;
  /** Runs whose first try built. */
  firstTryPasses: number;
  fallbacks: number;
  costNanoUsd: number;
  lastAt: Date;
}

export interface CustomPilotReport {
  sections: CustomSectionStats[];
  runs: number;
  firstTryPassRate: number;
  passRate: number;
  /** Mean AI cost of a run that ended with a working section (all its tries), nano-USD. */
  costPerPassedRunNanoUsd: number;
  /** Where failed tries stopped, by stage. */
  failuresByStage: Record<string, number>;
}

export interface CustomSectionLog {
  record(attempt: CustomAttempt): Promise<void>;
  /** Admin only (scripts/custom-sections.mts): every site's custom sections since a date. */
  report(since: Date): Promise<CustomPilotReport>;
}

/** The report from attempts (shared by the memory and database logs). */
export function summarize(attempts: CustomAttempt[]): CustomPilotReport {
  const byRun = new Map<string, CustomAttempt[]>();
  for (const a of attempts) byRun.set(a.runId, [...(byRun.get(a.runId) ?? []), a]);
  const bySection = new Map<string, CustomSectionStats>();
  const failuresByStage: Record<string, number> = {};
  let passed = 0;
  let firstTry = 0;
  let passedCost = 0;
  for (const tries of byRun.values()) {
    tries.sort((a, b) => a.attempt - b.attempt);
    const first = tries[0]!;
    const last = tries.at(-1)!;
    const cost = tries.reduce((n, t) => n + t.costNanoUsd, 0);
    const ok = tries.some((t) => t.ok);
    if (ok) {
      passed += 1;
      passedCost += cost;
    }
    if (first.ok) firstTry += 1;
    for (const t of tries) if (!t.ok) failuresByStage[t.stage] = (failuresByStage[t.stage] ?? 0) + 1;
    const key = `${first.projectId}/${first.sectionId}`;
    const s = bySection.get(key) ?? { projectId: first.projectId, sectionId: first.sectionId, sectionName: null, runs: 0, attempts: 0, passedRuns: 0, firstTryPasses: 0, fallbacks: 0, costNanoUsd: 0, lastAt: last.createdAt };
    s.runs += 1;
    s.attempts += tries.length;
    s.passedRuns += ok ? 1 : 0;
    s.firstTryPasses += first.ok ? 1 : 0;
    s.fallbacks += last.outcome === "fallback" ? 1 : 0;
    s.costNanoUsd += cost;
    if (last.createdAt >= s.lastAt) {
      s.lastAt = last.createdAt;
      s.sectionName = tries.findLast((t) => t.sectionName)?.sectionName ?? s.sectionName;
    }
    bySection.set(key, s);
  }
  const runs = byRun.size;
  return {
    sections: [...bySection.values()].sort((a, b) => b.passedRuns - a.passedRuns || b.lastAt.getTime() - a.lastAt.getTime()),
    runs,
    firstTryPassRate: runs ? firstTry / runs : 0,
    passRate: runs ? passed / runs : 0,
    costPerPassedRunNanoUsd: passed ? Math.round(passedCost / passed) : 0,
    failuresByStage,
  };
}

export class MemoryCustomSectionLog implements CustomSectionLog {
  readonly attempts: CustomAttempt[] = [];
  async record(attempt: CustomAttempt) {
    this.attempts.push(attempt);
  }
  async report(since: Date) {
    return summarize(this.attempts.filter((a) => a.createdAt >= since));
  }
}
