import { describe, expect, it } from "vitest";
import { restoreVersion, sendOwnerMessage, type BuilderDeps } from "@/lib/builder/service";
import { MemoryLock } from "@/lib/lock";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { ScriptedLLMProvider, textBlock } from "@/lib/providers/llm/fake";
import { MemoryUsageLogger } from "@/lib/providers/llm/usage-log";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import { customCodeProblems, filesForEdit } from "./guard";
import { MemoryCustomSectionLog } from "./log";
import { goodCode, goodContent, testSite } from "./testing";

const withCustom = (code: string | undefined) => {
  const site = structuredClone(testSite);
  site.pages[0]!.sections.splice(1, 0, { type: "custom", id: "roast-steps", name: "Roast steps", content: goodContent } as never);
  return { "src/site.json": JSON.stringify(site), ...(code === undefined ? {} : { "src/custom/roast-steps.tsx": code }) };
};
const oldCheckerBypass = goodCode.replace("  const { text } = useSite();", '  const { text } = useSite();\n  const k = "constructor" as unknown as number;\n  void (((() => 0) as any)[k]);');

describe("special sections in restored and published versions", () => {
  it("passes a version without one, whoever the owner is", async () => {
    expect(await customCodeProblems({ "src/site.json": JSON.stringify(testSite) }, false)).toEqual([]);
  });

  it("refuses one for owners outside the pilot", async () => {
    expect((await customCodeProblems(withCustom(goodCode), false))[0]).toContain("pilot");
    expect(await customCodeProblems(withCustom(goodCode), true)).toEqual([]);
  });

  it("re-checks code saved under an older, weaker checker, and missing code", async () => {
    expect((await customCodeProblems(withCustom(oldCheckerBypass), true)).join("\n")).toContain("Type casts");
    expect((await customCodeProblems(withCustom(undefined), true))[0]).toContain("missing");
  });

  it("an edit by an owner outside the pilot starts from the standard fallback, without the code", async () => {
    const files = withCustom(goodCode);
    const site = JSON.parse(files["src/site.json"]!) as typeof testSite;
    (site.pages[0]!.sections[1] as unknown as { fallback: unknown }).fallback = { type: "steps", heading: { en: "Steps" }, items: [{ title: { en: "A" } }, { title: { en: "B" } }] };
    files["src/site.json"] = JSON.stringify(site);
    const sandboxes = new MemorySandboxProvider({ "src/site.json": JSON.stringify(testSite) });
    const store = new MemoryProjectStore();
    const deps: BuilderDeps = {
      store, sandboxes, llm: new ScriptedLLMProvider([{ content: [textBlock("Hello.")] }]), usage: new MemoryUsageLogger(), model: "claude-opus-5-5", lock: new MemoryLock(),
      customSections: { enabled: async () => false, log: new MemoryCustomSectionLog() },
    };
    const p = (await store.createProject("u", { name: "", locale: "en" })).id;
    await store.addVersion("u", { projectId: p, summary: "x", files });
    await sendOwnerMessage(deps, { ownerId: "u", projectId: p, text: "Hi", onEvent: () => undefined });
    const sb = await sandboxes.open(p, null);
    expect(await sb.readFile("src/custom/roast-steps.tsx")).toBeNull();
    const types = (JSON.parse((await sb.readFile("src/site.json"))!) as typeof testSite).pages[0]!.sections.map((s) => s.type);
    expect(types).toEqual(["hero", "steps", "form", "cta"]);
    // In the pilot, with code that passes, the edit keeps it.
    expect(await filesForEdit(files, true)).toBe(files);
  });

  it("restoreVersion refuses such a version before any build runs it", async () => {
    const sandboxes = new MemorySandboxProvider({ "src/site.json": JSON.stringify(testSite) });
    const store = new MemoryProjectStore();
    const deps: BuilderDeps = {
      store, sandboxes, llm: new ScriptedLLMProvider([]), usage: new MemoryUsageLogger(), model: "claude-opus-5-5", lock: new MemoryLock(),
      customSections: { enabled: async () => true, log: new MemoryCustomSectionLog() },
    };
    const p = (await store.createProject("u", { name: "", locale: "en" })).id;
    const bad = await store.addVersion("u", { projectId: p, summary: "x", files: withCustom(oldCheckerBypass) });
    const good = await store.addVersion("u", { projectId: p, summary: "y", files: withCustom(goodCode) });
    expect(await restoreVersion(deps, { ownerId: "u", projectId: p, number: bad.number })).toBeNull();
    expect(await restoreVersion(deps, { ownerId: "u", projectId: p, number: good.number })).not.toBeNull();
    expect(await restoreVersion({ ...deps, customSections: undefined }, { ownerId: "u", projectId: p, number: good.number })).toBeNull();
  });
});
