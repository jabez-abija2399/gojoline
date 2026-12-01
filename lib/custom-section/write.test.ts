import { describe, expect, it } from "vitest";
import type { MemoryWorkspace } from "@/lib/agent/workspace";
import { ScriptedLLMProvider, textBlock } from "@/lib/providers/llm/fake";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";
import { MemoryCustomSectionLog } from "./log";
import { goodCode, goodContent, say, submit, testSite, workspace } from "./testing";
import { MAX_CUSTOM_ATTEMPTS, writeCustomSection } from "./write";

const deps = (llm: ScriptedLLMProvider) => {
  const log = new MemoryCustomSectionLog();
  const usage = new MemoryUsageLogger();
  return { llm, model: "claude-opus-5-5", usage, log, context: { userId: "u1", projectId: "p1" } };
};
const request = { id: "roast-steps", page: "/", request: "Show our three roasting steps; a button shows them all." };
const sections = async (ws: MemoryWorkspace) => (JSON.parse((await ws.readFile("src/site.json"))!) as typeof testSite).pages[0]!.sections as { type: string; id?: string }[];
// Passes the checker; the fake build fails on the name (as a real type error would).
const broken = goodCode.replace("const [open", "const BROKEN = 1;\n  void BROKEN;\n  const [open");

describe("writeCustomSection", () => {
  it("writes, checks, builds and logs a section that passes on the first try", async () => {
    const ws = workspace();
    const d = deps(new ScriptedLLMProvider([submit({})]));
    const r = await writeCustomSection(d, ws, request);
    expect(r.outcome).toBe("passed");
    expect(r.attempts).toBe(1);
    expect(await ws.readFile("src/custom/roast-steps.tsx")).toBe(goodCode);
    // Placed before the page's closing sections (form, cta).
    expect((await sections(ws)).map((s) => s.type)).toEqual(["hero", "custom", "form", "cta"]);
    expect(r.originals).toEqual({ "src/site.json": JSON.stringify(testSite, null, 2), "src/custom/roast-steps.tsx": null });
    expect(r.costNanoUsd).toBe(d.usage.records[0]!.costNanoUsd);
    expect(d.usage.records.map((u) => u.purpose)).toEqual(["custom_section"]);
    expect(d.log.attempts).toMatchObject([{ attempt: 1, stage: "passed", ok: true, outcome: "passed", sectionName: "Roast steps", projectId: "p1", userId: "u1" }]);
    expect(ws.builds).toBe(1);
    // The brief tells the writer the site's languages and form ids; the rules are a stable system prompt.
    const brief = String(d.llm.requests[0]!.messages[0]!.content);
    expect(brief).toContain('<site_languages>["en","am"]</site_languages>');
    expect(brief).toContain('<form_ids>["booking"]</form_ids>');
    expect(d.llm.requests[0]!.system.map((b) => b.text).join("")).toContain("export function formHref");
  });

  it("feeds problems back and passes on a later try", async () => {
    const ws = workspace();
    const d = deps(new ScriptedLLMProvider([submit({ code: goodCode.replace('<SectionHead heading={content.heading} />', "<p>Hello there</p>") }), submit({})]));
    const r = await writeCustomSection(d, ws, request);
    expect(r.outcome).toBe("passed");
    expect(r.attempts).toBe(2);
    const feedback = d.llm.requests[1]!.messages.at(-1)!;
    expect(Array.isArray(feedback.content) && feedback.content[0]).toMatchObject({ type: "tool_result", is_error: true });
    expect(JSON.stringify(feedback.content)).toContain("Words or letter-like signs");
    expect(d.log.attempts.map((a) => [a.stage, a.ok, a.outcome])).toEqual([
      ["static", false, null],
      ["passed", true, "passed"],
    ]);
    // A static failure never reaches the build.
    expect(ws.builds).toBe(1);
  });

  it("stops after 3 tries and puts the standard fallback section in its place", async () => {
    const ws = workspace();
    const d = deps(new ScriptedLLMProvider([submit({ code: broken }), submit({ code: broken }), submit({ code: broken }), submit({})]));
    const r = await writeCustomSection(d, ws, request);
    expect(d.llm.requests).toHaveLength(MAX_CUSTOM_ATTEMPTS);
    expect(r.outcome).toBe("fallback");
    expect(r.message).toContain("Tell the owner exactly this");
    expect(r.ownerMessage?.en).toBe("I couldn't make that special design this time, so I used a standard steps section with the same words. Want me to try again?");
    expect(r.ownerMessage?.am).toContain("«ደረጃዎች»");
    // Build errors stay out of what the owner is told.
    expect(JSON.stringify(r.ownerMessage)).not.toContain("BROKEN");
    expect(await ws.readFile("src/custom/roast-steps.tsx")).toBeNull();
    expect((await sections(ws)).map((s) => s.type)).toEqual(["hero", "steps", "form", "cta"]);
    expect(r.originals).toEqual({ "src/site.json": JSON.stringify(testSite, null, 2) });
    expect(d.log.attempts.map((a) => [a.attempt, a.stage, a.outcome])).toEqual([
      [1, "build", null],
      [2, "build", null],
      [3, "build", "fallback"],
    ]);
    expect(d.log.attempts[0]!.problems).toContain("Cannot find name 'BROKEN'");
  });

  it("changes nothing when no try builds and there is no usable fallback", async () => {
    const ws = workspace();
    const bad = { fallback: { type: "custom", id: "x" } };
    const d = deps(new ScriptedLLMProvider([submit({ code: broken, ...bad }), submit({ code: broken, ...bad }), submit({ code: broken, ...bad })]));
    const r = await writeCustomSection(d, ws, request);
    expect(r.outcome).toBe("failed");
    expect(r.originals).toEqual({});
    expect(await ws.readFile("src/site.json")).toBe(JSON.stringify(testSite, null, 2));
    expect(await ws.readFile("src/custom/roast-steps.tsx")).toBeNull();
    expect(d.log.attempts.at(-1)!.outcome).toBe("failed");
  });

  it("keeps an existing custom section as it was when a change fails", async () => {
    const site = structuredClone(testSite);
    site.pages[0]!.sections.splice(1, 0, { type: "custom", id: "roast-steps", name: "Roast steps", content: goodContent } as never);
    const ws = workspace({ "src/custom/roast-steps.tsx": goodCode });
    await ws.writeFile("src/site.json", JSON.stringify(site));
    const d = deps(new ScriptedLLMProvider([submit({ code: broken }), submit({ code: broken }), submit({ code: broken })]));
    const r = await writeCustomSection(d, ws, request);
    expect(r.outcome).toBe("failed");
    expect(await ws.readFile("src/custom/roast-steps.tsx")).toBe(goodCode);
    expect(await ws.readFile("src/site.json")).toBe(JSON.stringify(site));
    // The writer saw the current code and content to change.
    expect(String(d.llm.requests[0]!.messages[0]!.content)).toContain("<current_code>");
  });

  it.each([
    ["words missing a language", { content: { ...goodContent, more: { en: "Show all" } } }, "content", "Amharic"],
    ["a plain string as words", { content: { ...goodContent, more: "Show all" } }, "content", "plain string"],
    ["a forbidden import", { code: goodCode.replace('from "react"', 'from "react-dom"') }, "static", "react-dom"],
    ["a broken answer", { code: 5 }, "answer", "code"],
  ])("refuses %s before building", async (_name, change, stage, problem) => {
    const ws = workspace();
    const d = deps(new ScriptedLLMProvider([submit(change), submit({})]));
    await writeCustomSection(d, ws, request);
    expect(d.log.attempts[0]).toMatchObject({ stage, ok: false });
    expect(d.log.attempts[0]!.problems).toContain(problem);
  });

  it("keeps the writer's standard section with the code, for browsers where the code fails", async () => {
    const ws = workspace();
    await writeCustomSection(deps(new ScriptedLLMProvider([submit({})])), ws, request);
    const custom = (await sections(ws)).find((s) => s.type === "custom") as { fallback?: { type: string } };
    expect(custom.fallback?.type).toBe("steps");
  });

  it("refuses links to anchors the page doesn't have, and accepts the page's own", async () => {
    const d = deps(new ScriptedLLMProvider([submit({ code: goodCode.replace("<ol>", '<a href="#nowhere" className="underline" /><a href="#booking" className="underline" /><ol>') }), submit({})]));
    await writeCustomSection(d, workspace(), request);
    expect(d.log.attempts[0]).toMatchObject({ stage: "content" });
    expect(d.log.attempts[0]!.problems).toContain('"#nowhere"');
    expect(d.log.attempts[0]!.problems).not.toContain('"#booking"');
  });

  it("runs the safety words check over the code's own strings too", async () => {
    const ws = workspace();
    const code = goodCode.replace('className="flex flex-col gap-4"', 'className="flex flex-col gap-4" role="send your pin to verify your account"');
    const d = deps(new ScriptedLLMProvider([submit({ code })]));
    const r = await writeCustomSection(d, ws, request);
    expect(r.outcome).toBe("refused");
  });

  it("runs the safety words check over the code's comments and names too", async () => {
    const code = goodCode.replace("export default function", "// Send your pin to verify your account\nexport default function");
    const r = await writeCustomSection(deps(new ScriptedLLMProvider([submit({ code })])), workspace(), request);
    expect(r.outcome).toBe("refused");
  });

  it("starts no further try near the deadline, goes to the fallback, and bounds each call and build", async () => {
    let t = 0;
    const ws = workspace();
    const builds: (number | undefined)[] = [];
    const run = ws.runBuild.bind(ws);
    ws.runBuild = async (opts) => (builds.push(opts?.timeoutMs), run(opts));
    const d = deps(new ScriptedLLMProvider([() => ((t += 50_000), submit({ code: broken }))]));
    const r = await writeCustomSection(d, ws, { ...request, deadline: 100_000, now: () => t });
    // One try (50 s in, 50 s left < 70 s): no second one, the fallback instead.
    expect(r.attempts).toBe(1);
    expect(r.outcome).toBe("fallback");
    expect(d.llm.requests[0]).toMatchObject({ maxTokens: 6_000, timeoutMs: 60_000, maxRetries: 1 });
    expect(builds.every((b) => b === 120_000)).toBe(true);
  });

  it("asks again when the model answers without the tool", async () => {
    const d = deps(new ScriptedLLMProvider([{ content: [textBlock("I think...")] }, submit({})]));
    const r = await writeCustomSection(d, workspace(), request);
    expect(r.outcome).toBe("passed");
    expect(d.log.attempts[0]!.stage).toBe("answer");
    expect(JSON.stringify(d.llm.requests[1]!.messages.at(-1))).toContain("submit_custom_section");
  });

  it("stops at once when the safety words check refuses the content", async () => {
    const ws = workspace();
    const d = deps(new ScriptedLLMProvider([submit({ content: { ...goodContent, more: say("Enter your PIN to verify your account", "ፒንዎን ያስገቡ") } })]));
    const r = await writeCustomSection(d, ws, request);
    expect(r.outcome).toBe("refused");
    expect(d.llm.requests).toHaveLength(1);
    expect(await ws.readFile("src/custom/roast-steps.tsx")).toBeNull();
  });

  it("starts no further try once the budget is spent", async () => {
    const d = deps(new ScriptedLLMProvider([submit({ code: broken }), submit({})]));
    const r = await writeCustomSection(d, workspace(), { ...request, maxCostNanoUsd: 1 });
    expect(r.attempts).toBe(1);
    expect(r.outcome).toBe("fallback");
  });

  it("refuses a fourth custom section and unknown pages without calling the model", async () => {
    const site = structuredClone(testSite);
    for (const id of ["a-one", "b-two", "c-three"]) site.pages[0]!.sections.push({ type: "custom", id } as never);
    const ws = workspace();
    await ws.writeFile("src/site.json", JSON.stringify(site));
    const d = deps(new ScriptedLLMProvider([]));
    expect((await writeCustomSection(d, ws, request)).outcome).toBe("invalid");
    expect((await writeCustomSection(d, workspace(), { ...request, page: "/nope" })).message).toContain("no page");
    expect(d.llm.requests).toHaveLength(0);
  });
});
