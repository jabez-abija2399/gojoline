import { describe, expect, it } from "vitest";
import { summarize } from "@/lib/custom-section/log";
import { formatReport } from "./custom-sections.mts";

describe("custom sections report", () => {
  it("prints the pilot's totals and one row per section with its site", () => {
    const base = { projectId: "p1", userId: "u1", sectionId: "roast-steps", sectionName: "Roast steps", problems: null, model: "claude-opus-5-5", inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, costNanoUsd: 40_000_000, codeBytes: 900, createdAt: new Date("2026-12-01T10:00:00Z") };
    const report = summarize([
      { ...base, runId: "r1", attempt: 1, stage: "static", ok: false, outcome: null },
      { ...base, runId: "r1", attempt: 2, stage: "passed", ok: true, outcome: "passed" },
    ]);
    const lines = formatReport(report, new Map([["p1", "selam-coffee"]]));
    expect(lines[0]).toBe("runs 1  first-try pass 0%  pass 100%  cost per working section $0.080");
    expect(lines[1]).toBe("failed tries by check: static 1");
    expect(lines[3]).toBe(["selam-coffee", "p1", "roast-steps", "Roast steps", 1, 1, 0, 0, 2, "$0.080", "2026-12-01"].join("\t"));
  });
});
