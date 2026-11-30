/**
 * Posting news: an existing café site without news gets a dated post, a /news page and a short
 * list on the home page; a second post goes on top. Content only: no build.
 *   npx vitest run --config vitest.evals.config.mts evals/news.eval.ts --silent=false
 * Costs real money (roughly $0.10 per step).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runAgent } from "@/lib/agent/loop";
import { agentSystemPrompt, today, userTurn } from "@/lib/agent/prompt";
import { MemoryWorkspace } from "@/lib/agent/workspace";
import { AnthropicLLMProvider } from "@/lib/providers/llm/anthropic";
import { DEFAULT_MODEL, formatUsd } from "@/lib/providers/llm/pricing";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";
import { siteSchema } from "@/templates/site/src/lib/schema";

const key = process.env.SAYSITE_ANTHROPIC_API_KEY;
const CAFE = readFileSync(new URL("../templates/site/presets/cafe.json", import.meta.url), "utf8");

type Site = { pages: { path: string; sections: { type: string; limit?: number; from?: string; items?: { date: string; title: { en?: string } }[] }[] }[] };
const posts = (site: Site) => site.pages.flatMap((p) => p.sections.filter((s) => s.type === "posts").map((s) => ({ path: p.path, ...s })));

describe.skipIf(!key)("news posts", () => {
  it("adds a dated post, a news page and a home teaser; the next post goes on top", async () => {
    const llm = new AnthropicLLMProvider(key!);
    const usage = new MemoryUsageLogger();
    const site = new MemoryWorkspace({ "src/site.json": CAFE }, (files) => {
      const r = siteSchema.safeParse(JSON.parse(files.get("src/site.json") ?? "{}"));
      return { ok: r.success, output: r.success ? "" : r.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("\n") };
    });
    const say = async (message: string) => {
      const before = (await site.readFile("src/site.json")) ?? "";
      const r = await runAgent({ llm, workspace: site, system: agentSystemPrompt(), history: [], userContent: userTurn(message, before), model: process.env.AGENT_MODEL || DEFAULT_MODEL, usage, context: { userId: null, projectId: "news" }, effort: "low" });
      console.log(`${r.status} ${formatUsd(r.costNanoUsd)}: ${r.reply.slice(0, 160)}`);
      expect(r.status).toBe("changed");
      return JSON.parse((await site.readFile("src/site.json")) ?? "{}") as Site;
    };

    const first = await say("Post news: we now serve fresh avocado juice, 120 birr.");
    const lists = posts(first);
    console.log(JSON.stringify(lists.map((l) => ({ path: l.path, limit: l.limit, from: l.from, items: l.items?.map((i) => `${i.date} ${i.title.en}`) }))));
    expect(lists.some((l) => l.path === "/news")).toBe(true);
    // The home teaser shows the news page's posts: each post is written once.
    expect(lists.some((l) => l.path === "/" && l.from === "/news" && !l.items)).toBe(true);
    expect(lists.find((l) => l.path === "/news")!.items![0]!.date).toBe(today());

    const second = await say("Post news: we are open on Christmas day from 7 am.");
    const news = posts(second).find((l) => l.path === "/news")!;
    console.log(JSON.stringify(news.items?.map((i) => `${i.date} ${i.title.en}`)));
    expect(news.items!.length).toBe(2);
    expect(posts(second).filter((l) => l.items).length).toBe(1);
    expect(news.items![0]!.title.en).toMatch(/Christmas|Genna|open/i);
  });
});
