/**
 * Detail pages: on a personal site, the owner tells the story of a new project; the agent adds the
 * card with its own page (slug, facts, story parts) on the work page, inventing nothing. Content only.
 *   npx vitest run --config vitest.evals.config.mts evals/detail.eval.ts --silent=false
 * Costs real money (roughly $0.15).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runAgent } from "@/lib/agent/loop";
import { agentSystemPrompt, userTurn } from "@/lib/agent/prompt";
import { MemoryWorkspace } from "@/lib/agent/workspace";
import { AnthropicLLMProvider } from "@/lib/providers/llm/anthropic";
import { DEFAULT_MODEL, formatUsd } from "@/lib/providers/llm/pricing";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";
import { siteSchema } from "@/templates/site/src/lib/schema";
import { detailPages } from "@/templates/site/src/lib/details";
import type { Site } from "@/templates/site/src/lib/types";

const key = process.env.SAYSITE_ANTHROPIC_API_KEY;
const PERSONAL = readFileSync(new URL("../templates/site/presets/personal.json", import.meta.url), "utf8");

describe.skipIf(!key)("card detail pages", () => {
  it("adds a project with its own page from the owner's story, inventing nothing", async () => {
    const llm = new AnthropicLLMProvider(key!);
    const usage = new MemoryUsageLogger();
    const site = new MemoryWorkspace({ "src/site.json": PERSONAL }, (files) => {
      const r = siteSchema.safeParse(JSON.parse(files.get("src/site.json") ?? "{}"));
      return { ok: r.success, output: r.success ? "" : r.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("\n") };
    });
    const message =
      "Add a new project to my work with its own page: Kaldi's Corner coffee shop, a brand identity I did in 2025 over 5 weeks. " +
      "The brief: they were opening a second branch in Bole and their old logo looked dated. " +
      "What I did: a new logo based on the coffee cherry, cup sleeves, a menu board and signs in Amharic and English. " +
      "The result: the Bole branch opened on time in March with the new look.";
    const r = await runAgent({ llm, workspace: site, system: agentSystemPrompt(), history: [], userContent: userTurn(message, PERSONAL), model: process.env.AGENT_MODEL || DEFAULT_MODEL, usage, context: { userId: null, projectId: "detail" }, effort: "low" });
    console.log(`${r.status} ${formatUsd(r.costNanoUsd)}: ${r.reply.slice(0, 200)}`);
    expect(r.status).toBe("changed");
    const after = JSON.parse((await site.readFile("src/site.json")) ?? "{}") as Site;
    const pages = detailPages(after);
    console.log(JSON.stringify(pages.map((p) => ({ path: p.path, facts: p.detail?.item.detail?.facts?.length, blocks: p.detail?.item.detail?.blocks?.map((b) => b.heading?.en) }))));
    const kaldi = pages.find((p) => /kaldi/.test(p.path));
    expect(kaldi?.path).toMatch(/^\/work\/kaldi/);
    const d = kaldi!.detail!.item.detail!;
    expect(d.blocks!.length).toBeGreaterThanOrEqual(2);
    const all = JSON.stringify(d);
    expect(all).toMatch(/Bole/);
    expect(all).toMatch(/2025/);
    // Nothing the owner didn't say: no invented client quotes, percentages or money figures.
    expect(all).not.toMatch(/\d+\s?%|birr|ብር/i);
  });
});
