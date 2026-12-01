import { describe, expect, it } from "vitest";
import { runAgent } from "@/lib/agent/loop";
import { ScriptedLLMProvider, textBlock, toolUseBlock } from "@/lib/providers/llm/fake";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";
import { MemoryCustomSectionLog } from "./log";
import { submit, testSite, workspace } from "./testing";
import { CUSTOM_TOOL, MIN_BUDGET_NANO_USD, customSectionTool, customToolDefinition } from "./tool";

const call = { id: "roast-steps", page: "/", request: "Show our three roasting steps; a button shows them all." };

function setup(steps: ConstructorParameters<typeof ScriptedLLMProvider>[0]) {
  const llm = new ScriptedLLMProvider(steps);
  const usage = new MemoryUsageLogger();
  const log = new MemoryCustomSectionLog();
  return { llm, usage, log, tool: customSectionTool({ llm, model: "claude-opus-5-5", usage, log, context: { userId: "u1", projectId: "p1" } }) };
}

describe("write_custom_section tool", () => {
  it("has a JSON schema without $schema, with a page default and a cached description", () => {
    expect(customToolDefinition.name).toBe(CUSTOM_TOOL);
    expect(JSON.stringify(customToolDefinition.input_schema)).not.toContain("$schema");
    expect(customToolDefinition.input_schema).toMatchObject({ required: ["id", "request"] });
    expect(customToolDefinition.description).toContain("NO section in the template guide");
  });

  it.each([
    ["a bad id", { ...call, id: "Bad Id" }],
    ["a reserved id", { ...call, id: "main" }],
    ["a short request", { ...call, request: "x" }],
    ["unknown fields", { ...call, code: "x" }],
  ])("refuses %s without calling the model", async (_name, input) => {
    const s = setup([]);
    const out = await s.tool.run(input, workspace(), { budgetLeftNanoUsd: Infinity });
    expect(out.isError).toBe(true);
    expect(s.llm.requests).toHaveLength(0);
  });

  it("refuses when the request's budget can't pay for a try", async () => {
    const s = setup([]);
    const out = await s.tool.run(call, workspace(), { budgetLeftNanoUsd: MIN_BUDGET_NANO_USD - 1 });
    expect(out).toMatchObject({ isError: true });
    expect(out.content).toContain("budget");
  });

  it("refuses to start when the request hasn't 70 s left before its 240 s deadline", async () => {
    const llm = new ScriptedLLMProvider([]);
    const tool = customSectionTool({ llm, model: "claude-opus-5-5", usage: new MemoryUsageLogger(), log: new MemoryCustomSectionLog(), context: { userId: "u1", projectId: "p1" }, startedAt: 0, now: () => 171_000 });
    const out = await tool.run(call, workspace(), { budgetLeftNanoUsd: Infinity });
    expect(out).toMatchObject({ isError: true });
    expect(out.content).toContain("Not enough time");
    expect(llm.requests).toHaveLength(0);
  });

  it("reports its cost, the files it changed and the build", async () => {
    const s = setup([submit({})]);
    const out = await s.tool.run(call, workspace(), { budgetLeftNanoUsd: Infinity });
    expect(out.isError).toBe(false);
    expect(out.costNanoUsd).toBeGreaterThan(0);
    expect(Object.keys(out.originals ?? {}).sort()).toEqual(["src/custom/roast-steps.tsx", "src/site.json"]);
    expect(out.build?.ok).toBe(true);
  });
});

describe("the builder agent with the custom-section tool", () => {
  const base = { system: [{ type: "text" as const, text: "rules" }], history: [], model: "claude-opus-5-5", context: { userId: "u1", projectId: "p1" }, userContent: "add a roast timeline" };

  it("offers the tool, counts its cost and keeps the section", async () => {
    const custom = setup([submit({})]);
    const llm = new ScriptedLLMProvider([{ content: [toolUseBlock(CUSTOM_TOOL, call)] }, { content: [textBlock("I added your roasting steps.")] }]);
    const usage = new MemoryUsageLogger();
    const ws = workspace();
    const r = await runAgent({ ...base, llm, workspace: ws, usage, extraTools: [custom.tool] });
    expect(llm.requests[0]!.tools.map((t) => t.name)).toContain(CUSTOM_TOOL);
    expect(r.status).toBe("changed");
    expect(r.changedPaths.sort()).toEqual(["src/custom/roast-steps.tsx", "src/site.json"]);
    expect(r.costNanoUsd).toBe(usage.records.reduce((n, u) => n + u.costNanoUsd, 0) + custom.usage.records[0]!.costNanoUsd);
    expect(await ws.readFile("src/custom/roast-steps.tsx")).not.toBeNull();
  });

  it("is not offered without the pilot", async () => {
    const llm = new ScriptedLLMProvider([{ content: [textBlock("Hello")] }]);
    await runAgent({ ...base, llm, workspace: workspace(), usage: new MemoryUsageLogger() });
    expect(llm.requests[0]!.tools.map((t) => t.name)).not.toContain(CUSTOM_TOOL);
  });

  it("undoes the custom section with everything else when the run ends broken", async () => {
    const custom = setup([submit({})]);
    // After the section, the agent breaks site.json and never fixes it.
    const llm = new ScriptedLLMProvider([
      { content: [toolUseBlock(CUSTOM_TOOL, call)] },
      { content: [toolUseBlock("write_file", { path: "src/site.json", content: "{ broken" }), toolUseBlock("run_build", {})] },
      ...Array.from({ length: 4 }, () => ({ content: [toolUseBlock("run_build", {})] })),
      { content: [textBlock("Sorry.")] },
    ]);
    const ws = workspace();
    const r = await runAgent({ ...base, llm, workspace: ws, usage: new MemoryUsageLogger(), extraTools: [custom.tool] });
    expect(r.status).toBe("failed");
    expect(await ws.readFile("src/site.json")).toBe(JSON.stringify(testSite, null, 2));
    expect(await ws.readFile("src/custom/roast-steps.tsx")).toBeNull();
  });
});
