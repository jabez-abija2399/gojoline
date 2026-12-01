// Custom sections (pilot) across every site: how often each was written, how often the first try
// built, fallbacks and AI cost, with the pilot's totals. A section many sites need, or one that
// keeps passing, is a candidate for a template component (docs/ARCHITECTURE.md, "Site layers").
// Read only: one READ ONLY transaction, it changes nothing.
//   DATABASE_URL=... node --experimental-strip-types scripts/custom-sections.mts [--days 30]
//   DATABASE_URL=... node --experimental-strip-types scripts/custom-sections.mts --code <project id> <section id>
// The second form prints that section's code and content from the project's latest version, for
// a developer turning it into a component.
import { pathToFileURL } from "node:url";
import { summarize, type CustomAttempt, type CustomPilotReport } from "../lib/custom-section/log.ts";

const usd = (nano: number) => `$${(nano / 1e9).toFixed(3)}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The report as plain text lines (tab-separated rows), with each project's site address when it has one. */
export function formatReport(report: CustomPilotReport, slugs: Map<string, string>): string[] {
  const lines = [
    `runs ${report.runs}  first-try pass ${pct(report.firstTryPassRate)}  pass ${pct(report.passRate)}  cost per working section ${usd(report.costPerPassedRunNanoUsd)}`,
    `failed tries by check: ${Object.entries(report.failuresByStage).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}`,
    ["site", "project", "section", "name", "runs", "passed", "first try", "fallbacks", "tries", "cost", "last"].join("\t"),
  ];
  for (const s of report.sections) {
    lines.push([slugs.get(s.projectId) ?? "-", s.projectId, s.sectionId, s.sectionName ?? "", s.runs, s.passedRuns, s.firstTryPasses, s.fallbacks, s.attempts, usd(s.costNanoUsd), s.lastAt.toISOString().slice(0, 10)].join("\t"));
  }
  return lines;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("Set DATABASE_URL (a read-only role is enough).");
    process.exit(2);
  }
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(url);
  const code = arg("--code");
  if (code) {
    const section = process.argv[process.argv.indexOf("--code") + 2] ?? "";
    if (!/^[0-9a-f-]{36}$/.test(code) || !/^[a-z][a-z0-9-]{1,40}$/.test(section)) {
      console.error("Usage: --code <project id> <section id>");
      process.exit(2);
    }
    const [rows] = (await sql.transaction([sql`select files from project_versions where project_id = ${code} order by number desc limit 1`], { readOnly: true })) as [{ files: Record<string, string> }[]];
    const files = rows[0]?.files ?? {};
    const site = JSON.parse(files["src/site.json"] ?? "{}") as { pages?: { sections?: { type?: string; id?: string }[] }[] };
    const found = (site.pages ?? []).flatMap((p) => p.sections ?? []).find((s) => s.type === "custom" && s.id === section);
    console.log(files[`src/custom/${section}.tsx`] ?? "(no code in the latest version)");
    console.log(`\n// content\n${JSON.stringify(found ?? null, null, 2)}`);
    return;
  }
  const days = Math.max(1, Math.min(365, Number(arg("--days") ?? 30) || 30));
  const since = new Date(Date.now() - days * 86_400_000);
  const [rows, sites] = (await sql.transaction(
    [
      sql`select run_id, project_id, user_id, section_id, section_name, attempt, stage, ok, outcome, model, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_nano_usd, code_bytes, created_at
          from custom_section_attempts where created_at >= ${since.toISOString()} order by created_at limit 20000`,
      sql`select distinct s.project_id, s.slug from sites s join custom_section_attempts a on a.project_id = s.project_id where a.created_at >= ${since.toISOString()}`,
    ],
    { readOnly: true },
  )) as [Record<string, unknown>[], { project_id: string; slug: string }[]];
  const attempts: CustomAttempt[] = rows.map((r) => ({
    runId: String(r.run_id), projectId: String(r.project_id), userId: String(r.user_id), sectionId: String(r.section_id), sectionName: (r.section_name as string | null) ?? null,
    attempt: Number(r.attempt), stage: r.stage as CustomAttempt["stage"], ok: Boolean(r.ok), outcome: (r.outcome as CustomAttempt["outcome"]) ?? null, problems: null, model: String(r.model),
    inputTokens: Number(r.input_tokens), outputTokens: Number(r.output_tokens), cacheReadTokens: Number(r.cache_read_tokens), cacheWriteTokens: Number(r.cache_write_tokens),
    costNanoUsd: Number(r.cost_nano_usd), codeBytes: Number(r.code_bytes), createdAt: new Date(String(r.created_at)),
  }));
  console.log(`Custom sections, last ${days} days`);
  for (const line of formatReport(summarize(attempts), new Map(sites.map((s) => [s.project_id, s.slug])))) console.log(line);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
