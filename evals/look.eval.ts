/**
 * Do new sites get a look that fits the business? First builds for different kinds of business,
 * checking that each sets theme.style and that they don't all come out alike (the café starter's
 * brown look used to be copied into every site), that two cafés given different variations
 * (lib/agent/variation.ts) differ, and that a signature band lands only where the guide allows it.
 * Content only: the site is not built.
 *   npx vitest run --config vitest.evals.config.mts evals/look.eval.ts
 * Costs real money (roughly $0.10 per case).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runAgent } from "@/lib/agent/loop";
import { agentSystemPrompt, formatExampleWithoutLook, userTurn } from "@/lib/agent/prompt";
import { lookVariation, variationBlock } from "@/lib/agent/variation";
import { MemoryWorkspace } from "@/lib/agent/workspace";
import { AnthropicLLMProvider } from "@/lib/providers/llm/anthropic";
import { DEFAULT_MODEL, formatUsd } from "@/lib/providers/llm/pricing";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";
import { siteSchema } from "@/templates/site/src/lib/schema";

const key = process.env.SAYSITE_ANTHROPIC_API_KEY;
const STARTER = readFileSync(new URL("../templates/site/src/site.json", import.meta.url), "utf8");

const CASES = [
  { id: "clinic", prompt: "Tena Family Clinic in Hawassa offers general consultations, child vaccinations and lab tests. Phone 0462 123 456." },
  { id: "gym", prompt: "Iron House Gym in Bole: weights, boxing classes and a women-only hour every morning. Call 0911 444 555." },
  { id: "photo-studio", prompt: "Alfa Photo Studio: wedding, graduation and portrait photography in Addis. Telegram @alfastudio." },
  { id: "software", prompt: "PayLink is an app that lets small shops in Ethiopia take Telebirr payments and see daily sales." },
  { id: "garage", prompt: "Kality Auto Service: engine repair, oil change and tyre fitting for all cars. 0911 000 111." },
  { id: "cafe", prompt: "Selam Coffee in Piassa: traditional buna, macchiato and pastries. Open 7am to 8pm. 0911 223 344." },
  { id: "cafe-2", prompt: "Abol Coffee in Bole: jebena buna, macchiato and breakfast every day from 6:30am. 0911 555 666." },
];

/** The styles that show a band (templates/site/src/signature.css). */
const BANDED = new Set(["warm", "editorial", "bold", "clean", "bento", "organic", "cinematic", "brutal", "kinetic"]);

describe.skipIf(!key)("look variety", () => {
  it("gives each kind of business its own look", async () => {
    const llm = new AnthropicLLMProvider(key!);
    const usage = new MemoryUsageLogger();
    const rows = await Promise.all(
      CASES.map(async (c) => {
        const site = new MemoryWorkspace({ "src/site.json": STARTER }, (files) => {
          const ok = siteSchema.safeParse(JSON.parse(files.get("src/site.json") ?? "{}")).success;
          return { ok, output: ok ? "" : "src/site.json does not match the schema" };
        });
        const r = await runAgent({
          llm,
          workspace: site,
          system: agentSystemPrompt(),
          history: [],
          userContent: userTurn(c.prompt, null, [], ["en"], formatExampleWithoutLook(STARTER), "", variationBlock(`look-${c.id}`)),
          model: process.env.AGENT_MODEL || DEFAULT_MODEL,
          usage,
          context: { userId: null, projectId: `look-${c.id}` },
          effort: "medium",
        });
        const theme = JSON.parse((await site.readFile("src/site.json")) ?? "{}").theme ?? {};
        return { id: c.id, asked: lookVariation(`look-${c.id}`).signature, signature: theme.signature as string | undefined, status: r.status, style: theme.style, font: theme.font, radius: theme.radius, primary: theme.primary, cost: formatUsd(r.costNanoUsd) };
      }),
    );
    console.table(rows);
    for (const row of rows) {
      expect(row.status, row.id).toBe("changed");
      expect(row.style, `${row.id} sets theme.style`).toBeTruthy();
    }
    // Different businesses, different looks: at least four styles across six kinds.
    expect(new Set(rows.map((r) => r.style)).size).toBeGreaterThanOrEqual(4);
    // The starter's brown is for a café only.
    expect(rows.filter((r) => !r.id.startsWith("cafe") && r.primary?.toUpperCase() === "#8A4B24")).toEqual([]);
    // Two cafés with different variations don't come out the same.
    const [a, b] = ["cafe", "cafe-2"].map((id) => rows.find((r) => r.id === id)!);
    expect(lookVariation("look-cafe")).not.toEqual(lookVariation("look-cafe-2"));
    expect([a!.style, a!.font, a!.primary?.toUpperCase(), a!.signature]).not.toEqual([b!.style, b!.font, b!.primary?.toUpperCase(), b!.signature]);
    // A band only where the guide allows one: never for a clinic or software, never on a style that ignores it.
    for (const row of rows.filter((r) => r.signature)) {
      expect(["clinic", "software"], row.id).not.toContain(row.id);
      expect(BANDED.has(row.style ?? "warm"), `${row.id}: ${row.signature} on ${row.style}`).toBe(true);
    }
  });
});
