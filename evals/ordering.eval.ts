/**
 * Does the agent turn on Telegram ordering where it belongs? A café and a shop with a Telegram
 * should get `ordering.enabled`; a clinic and a hotel should not. Content only: no build.
 *   npx vitest run --config vitest.evals.config.mts evals/ordering.eval.ts --silent=false
 * Costs real money (roughly $0.10 per case).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runAgent } from "@/lib/agent/loop";
import { agentSystemPrompt, formatExampleWithoutLook, userTurn } from "@/lib/agent/prompt";
import { MemoryWorkspace } from "@/lib/agent/workspace";
import { AnthropicLLMProvider } from "@/lib/providers/llm/anthropic";
import { DEFAULT_MODEL, formatUsd } from "@/lib/providers/llm/pricing";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";
import { siteSchema } from "@/templates/site/src/lib/schema";

const key = process.env.SAYSITE_ANTHROPIC_API_KEY;
const STARTER = readFileSync(new URL("../templates/site/src/site.json", import.meta.url), "utf8");

const ONLY = process.env.EVAL_ONLY?.split(",");
const ALL = [
  { id: "cafe", want: true, prompt: "Selam Coffee in Piassa: buna 30 birr, macchiato 45 birr, breakfast 150 birr. We deliver nearby. Telegram @selamcoffee." },
  { id: "shop", want: true, prompt: "Meron Fashion sells habesha kemis from 4,500 birr and netela from 900 birr in Merkato. Telegram @meronfashion. We deliver in Addis." },
  { id: "clinic", want: false, prompt: "Tena Family Clinic in Hawassa: consultation 300 birr, lab tests, vaccinations. Telegram @tenaclinic." },
  { id: "hotel", want: false, prompt: "Lake View Lodge in Bahir Dar: double room 2,500 birr per night, boat trips. Telegram @lakeviewlodge." },
];
const CASES = ONLY ? ALL.filter((c) => ONLY.includes(c.id)) : ALL;

describe.skipIf(!key)("ordering", () => {
  it("is turned on for sellers with prices and a Telegram, not for services", async () => {
    const llm = new AnthropicLLMProvider(key!);
    const usage = new MemoryUsageLogger();
    const rows = await Promise.all(
      CASES.map(async (c) => {
        const site = new MemoryWorkspace({ "src/site.json": STARTER }, (files) => {
          const r = siteSchema.safeParse(JSON.parse(files.get("src/site.json") ?? "{}"));
          return { ok: r.success, output: r.success ? "" : r.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("\n") };
        });
        const r = await runAgent({
          llm,
          workspace: site,
          system: agentSystemPrompt(),
          history: [],
          userContent: userTurn(c.prompt, null, [], ["en"], formatExampleWithoutLook(STARTER)),
          model: process.env.AGENT_MODEL || DEFAULT_MODEL,
          usage,
          context: { userId: null, projectId: `ordering-${c.id}` },
          effort: "medium",
        });
        const json = JSON.parse((await site.readFile("src/site.json")) ?? "{}");
        return { id: c.id, want: c.want, got: Boolean(json.ordering?.enabled), delivery: Boolean(json.ordering?.delivery), status: r.status, cost: formatUsd(r.costNanoUsd) };
      }),
    );
    console.table(rows);
    for (const row of rows) {
      expect(row.status, row.id).toBe("changed");
      expect(row.got, row.id).toBe(row.want);
    }
  });
});
