import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { BuildResult, Workspace } from "@/lib/agent/workspace";
import type { LLMProvider, MessageParam } from "@/lib/providers/llm/types";
import { usageRecord, type UsageLogger } from "@/lib/providers/llm/usage-log";
import { normalizeText } from "@/lib/safety/guard";
import { keywordCheck } from "@/lib/safety/keywords";
import { MAX_CUSTOM_SOURCE_BYTES } from "@/templates/site/scripts/custom-rules";
import { customTexts, missingLanguages } from "@/templates/site/src/lib/custom-content";
import { MAX_CUSTOM_SECTIONS } from "@/templates/site/src/lib/schema";
import { customSectionSchema, sectionAnchor, sectionRegistry, SECTION_TYPES, type SectionType } from "@/templates/site/src/sections/registry";
import type { Section } from "@/templates/site/src/lib/types";
import type { AttemptStage, CustomAttempt, CustomSectionLog, RunOutcome } from "./log";
import { customCount, findCustom, formIds, parseSite, placeSection, siteLanguages } from "./place";
import { customSystemPrompt, SUBMIT_TOOL, submitTool } from "./prompt";

/** Tries per custom section: the first plus at most two fixes (CLAUDE.md: auto-fix retries capped at 3). */
export const MAX_CUSTOM_ATTEMPTS = 3;
/** Thinking included; the eval's largest answer was 3,700 tokens. */
const MAX_OUTPUT_TOKENS = 6_000;
/** One model call: a stuck call is cut and retried once, never left to eat the request's 300 s. */
const CALL_TIMEOUT_MS = 60_000;
/** A check build: shorter than a normal one, so tries and the fallback fit the deadline. */
export const CHECK_BUILD_TIMEOUT_MS = 120_000;
/** A new try starts only with this much time left before the deadline (a try takes 25–65 s). */
export const TRY_NEEDS_MS = 70_000;
const SITE = "src/site.json";

export interface CustomWriteDeps {
  llm: LLMProvider;
  model: string;
  usage: UsageLogger;
  log: CustomSectionLog;
  context: { userId: string; projectId: string };
}

export interface CustomWriteInput {
  id: string;
  /** What the section shows and does, with its words and facts (from the builder agent). */
  request: string;
  page: string;
  position?: number;
  /** Stop starting new tries once this much has been spent (the request's budget), nano-USD. */
  maxCostNanoUsd?: number;
  signal?: AbortSignal;
  /** When the owner's request must be done by (epoch ms): no try starts without TRY_NEEDS_MS left; the fallback comes instead. */
  deadline?: number;
  /** For tests. */
  now?: () => number;
}

export interface CustomWriteResult {
  /** When it wasn't added as asked: what to tell the owner, word for word, in each language. */
  ownerMessage?: { en: string; am: string };
  outcome: RunOutcome | "refused" | "invalid";
  /** For the builder agent: what happened and what to tell the owner. */
  message: string;
  attempts: number;
  costNanoUsd: number;
  /** Files changed and left changed, with what they held before. */
  originals: Record<string, string | null>;
  build?: BuildResult;
}

const submission = z
  .object({
    name: z.string().trim().min(2).max(60),
    code: z.string().min(1).max(MAX_CUSTOM_SOURCE_BYTES * 2),
    content: z.record(z.string(), z.unknown()),
    fallback: z.record(z.string(), z.unknown()),
  })
  .strict();
type Submission = z.infer<typeof submission>;

const codePath = (id: string) => `src/custom/${id}.tsx`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}\n[... more]` : s);
const pathText = (path: (string | number | symbol)[]) => path.map((p) => (typeof p === "number" ? `[${p}]` : `.${String(p)}`)).join("");

/** The owner's words when a special section wasn't made (fixed, so no error text ever reaches them). */
export function ownerSentence(kind: "fallback" | "failed", type?: string): { en: string; am: string } {
  if (kind === "failed") {
    return {
      en: "I couldn't make that special design this time, and nothing on your site changed. Want me to try again, or use a standard section?",
      am: "ያንን ልዩ ዲዛይን በዚህ ጊዜ መሥራት አልቻልኩም፤ በድረ-ገጽዎ ላይ ምንም አልተቀየረም። እንደገና ልሞክር ወይስ መደበኛ ክፍል ልጠቀም?",
    };
  }
  const name = type && SECTION_TYPES.includes(type as SectionType) ? sectionRegistry[type as SectionType].meta.name : { en: "standard", am: "መደበኛ" };
  return {
    en: `I couldn't make that special design this time, so I used a standard ${name.en.toLowerCase()} section with the same words. Want me to try again?`,
    am: `ያንን ልዩ ዲዛይን በዚህ ጊዜ መሥራት አልቻልኩም፤ ስለዚህ ተመሳሳይ ቃላት ያለው መደበኛ «${name.am}» ክፍል ተጠቅሜያለሁ። እንደገና ልሞክር?`,
  };
}

/** The tool's answer to the agent: the owner's sentence to pass on, and details it must never quote. */
function forAgent(owner: { en: string; am: string }, what: string, details: string): string {
  return `${what}\nTell the owner exactly this, in the language they wrote in, and nothing about errors or code:\nEN: ${owner.en}\nAM: ${owner.am}\n<details_for_you_only never_quote="true">\n${details}\n</details_for_you_only>`;
}

/** Ids a same-page link can reach on this page: its sections' anchors and the new section's own id. */
function pageAnchors(site: { pages?: { path?: unknown; sections?: { type?: unknown; id?: unknown }[] }[] }, path: string, ownId: string): Set<string> {
  const page = (site.pages ?? []).find((p) => p.path === path);
  const ids = new Set<string>([ownId, "main"]);
  for (const s of page?.sections ?? []) {
    const anchor = typeof s.type === "string" && SECTION_TYPES.includes(s.type as SectionType) ? sectionAnchor(s as Section) : undefined;
    if (anchor) ids.add(anchor);
  }
  return ids;
}

/** The standard section to use instead, if the code never builds: valid, and not custom. */
function validFallback(raw: unknown): Record<string, unknown> | null {
  const type = (raw as { type?: unknown } | null)?.type;
  if (typeof type !== "string" || type === "custom" || !SECTION_TYPES.includes(type as SectionType)) return null;
  return sectionRegistry[type as SectionType].schema.safeParse(raw).success ? (raw as Record<string, unknown>) : null;
}

/** The brief the generator gets: the request plus what it must know about this site. */
function brief(input: CustomWriteInput, site: ReturnType<typeof parseSite> & { ok: true }, current: { code: string; content: unknown } | null): string {
  const s = site.site;
  return [
    `<section_id>${input.id}</section_id>`,
    `<site_languages>${JSON.stringify(siteLanguages(s))}</site_languages>`,
    `<site_style>${typeof s.theme?.style === "string" ? s.theme.style : "warm"}</site_style>`,
    `<form_ids>${JSON.stringify(formIds(s))}</form_ids>`,
    current ? `<current_code>\n${current.code}\n</current_code>\n<current_content>\n${JSON.stringify(current.content)}\n</current_content>` : "",
    `<request>\n${input.request}\n</request>`,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Writes one custom section: the model writes code and content, then the static checks, the
 * content and language checks, the safety words check and a real build in the workspace run in
 * turn. Problems go back to the model, at most MAX_CUSTOM_ATTEMPTS tries in all. If no try builds,
 * the files are put back and the model's standard fallback section takes the place (new sections
 * only), so the owner still gets something. Every try is logged with its cost.
 */
export async function writeCustomSection(deps: CustomWriteDeps, ws: Workspace, input: CustomWriteInput): Promise<CustomWriteResult> {
  const none = { attempts: 0, costNanoUsd: 0, originals: {} };
  const siteJson = (await ws.readFile(SITE)) ?? "";
  const site = parseSite(siteJson);
  if (!site.ok) return { ...none, outcome: "invalid", message: site.reason };
  const existing = findCustom(site.site, input.id);
  if (!existing && customCount(site.site) >= MAX_CUSTOM_SECTIONS) {
    return { ...none, outcome: "invalid", message: `The site already has ${MAX_CUSTOM_SECTIONS} custom sections (the most allowed). Use a standard section, or change an existing custom section by its id.` };
  }
  if (!existing && !site.site.pages!.some((p) => p.path === input.page)) return { ...none, outcome: "invalid", message: `The site has no page "${input.page}".` };
  const languages = siteLanguages(site.site);
  const anchors = pageAnchors(site.site, existing ? String(site.site.pages![existing.page]!.path) : input.page, input.id);
  const path = codePath(input.id);
  const oldCode = await ws.readFile(path);
  const oldSection = existing ? site.site.pages![existing.page]!.sections![existing.index] : null;
  const originals: Record<string, string | null> = { [SITE]: siteJson, [path]: oldCode };
  const restore = async () => {
    for (const [p, before] of Object.entries(originals)) {
      if (before === null) await ws.deleteFile(p);
      else await ws.writeFile(p, before);
    }
  };

  const runId = randomUUID();
  const messages: MessageParam[] = [{ role: "user", content: brief(input, site, oldCode && oldSection ? { code: oldCode, content: (oldSection as { content?: unknown }).content } : null) }];
  let cost = 0;
  let attempts = 0;
  let fallback: Record<string, unknown> | null = null;
  let lastProblems = "";
  let pending: CustomAttempt | null = null;
  const record = async (a: CustomAttempt | null, outcome: RunOutcome | null) => {
    if (a) await deps.log.record({ ...a, outcome });
  };

  while (attempts < MAX_CUSTOM_ATTEMPTS && !input.signal?.aborted) {
    if (attempts > 0 && input.maxCostNanoUsd !== undefined && cost >= input.maxCostNanoUsd) break;
    if (input.deadline !== undefined && (input.now ?? Date.now)() > input.deadline - TRY_NEEDS_MS) break;
    await record(pending, null);
    pending = null;
    attempts += 1;
    const response = await deps.llm.complete({
      model: deps.model,
      system: customSystemPrompt(),
      tools: [submitTool],
      messages,
      maxTokens: MAX_OUTPUT_TOKENS,
      effort: "medium",
      signal: input.signal,
      timeoutMs: CALL_TIMEOUT_MS,
      maxRetries: 1,
      purpose: "custom_section",
    });
    cost += response.costNanoUsd;
    await deps.usage.log(usageRecord(response, { ...deps.context, purpose: "custom_section" }));
    messages.push({ role: "assistant", content: response.content });

    const call = response.content.find((b) => b.type === "tool_use" && b.name === SUBMIT_TOOL);
    const checked = await check(response.stopReason, call?.type === "tool_use" ? call.input : undefined);
    if (checked.fallback) fallback = checked.fallback;
    pending = {
      runId,
      ...deps.context,
      sectionId: input.id,
      sectionName: checked.sub?.name ?? null,
      attempt: attempts,
      stage: checked.stage,
      ok: checked.stage === "passed",
      outcome: null,
      problems: checked.problems.length ? checked.problems.join("\n") : null,
      model: response.model,
      ...response.usage,
      costNanoUsd: response.costNanoUsd,
      codeBytes: checked.sub ? Buffer.byteLength(checked.sub.code) : 0,
      createdAt: new Date(),
    };
    if (checked.stage === "passed") {
      await record(pending, "passed");
      return {
        outcome: "passed",
        message: `Added the custom section "${checked.sub!.name}" (id "${input.id}") and the site builds. Its section in site.json:\n${JSON.stringify(checked.section)}\nTo change its words later, edit its content in site.json; to change how it looks or works, call write_custom_section again with this id.`,
        attempts,
        costNanoUsd: cost,
        originals,
        build: checked.build,
      };
    }
    if (checked.stage === "safety") {
      await restore();
      await record(pending, "failed");
      return { outcome: "refused", message: "Gojoline's safety check refused these words, so nothing was added. Don't try again with the same content; tell the owner simply that this can't be added.", attempts, costNanoUsd: cost, originals: {} };
    }
    lastProblems = checked.problems.join("\n");
    const feedback = `The section didn't pass Gojoline's checks (try ${attempts} of ${MAX_CUSTOM_ATTEMPTS}). Fix exactly these problems and call ${SUBMIT_TOOL} again with the whole code and content:\n${clip(lastProblems, 6000)}`;
    messages.push({ role: "user", content: call?.type === "tool_use" ? [{ type: "tool_result", tool_use_id: call.id, content: feedback, is_error: true }] : [{ type: "text", text: feedback }] });
  }

  // No try built: the site goes back to how it was, with the standard section in place of a new one.
  await restore();
  const summary = clip(lastProblems, 1500);
  if (fallback && !existing) {
    const placed = placeSection(siteJson, fallback, { id: input.id, page: input.page, position: input.position });
    if (placed.ok) {
      await ws.writeFile(SITE, placed.json);
      const build = await ws.runBuild({ timeoutMs: CHECK_BUILD_TIMEOUT_MS });
      if (build.ok) {
        await record(pending, "fallback");
        return {
          outcome: "fallback",
          message: forAgent(ownerSentence("fallback", String(fallback.type)), `The special section couldn't be made after ${attempts} tries. A standard "${String(fallback.type)}" section with the same words was added in its place, and the site builds.`, summary),
          ownerMessage: ownerSentence("fallback", String(fallback.type)),
          attempts,
          costNanoUsd: cost,
          originals: { [SITE]: siteJson },
          build,
        };
      }
      await ws.writeFile(SITE, siteJson);
    }
  }
  await record(pending, "failed");
  return {
    outcome: "failed",
    message: forAgent(ownerSentence("failed"), `The special section couldn't be made after ${attempts} tries, and nothing was changed. ${existing ? "The section stays as it was." : "If the owner agrees, add the closest standard section yourself."}`, summary),
    ownerMessage: ownerSentence("failed"),
    attempts,
    costNanoUsd: cost,
    originals: {},
  };

  /** One try's answer through every check, ending with a real build in the workspace. */
  async function check(
    stopReason: string | null,
    raw: unknown,
  ): Promise<{ stage: AttemptStage; problems: string[]; sub?: Submission; fallback?: Record<string, unknown> | null; section?: Record<string, unknown>; build?: BuildResult }> {
    if (stopReason === "max_tokens") return { stage: "answer", problems: ["Your answer was cut off: make the code and content shorter."] };
    if (raw === undefined) return { stage: "answer", problems: [`Answer by calling ${SUBMIT_TOOL} with name, code, content and fallback.`] };
    const parsed = submission.safeParse(raw);
    if (!parsed.success) return { stage: "answer", problems: parsed.error.issues.map((i) => `${pathText(i.path)}: ${i.message}`) };
    const sub = parsed.data;
    const fb = validFallback(sub.fallback);
    // The checker loads TypeScript's parser: only when a custom section is actually written.
    const { checkCustomSource, codeAnchors, codeStrings, formatProblems } = await import("@/templates/site/scripts/custom-check");
    const staticProblems = formatProblems(path, checkCustomSource(sub.code));
    if (staticProblems.length) return { stage: "static", problems: staticProblems, sub, fallback: fb };
    // The writer's standard section travels with the code: the site shows it if the code fails in a browser.
    const section = { type: "custom", id: input.id, name: sub.name, content: sub.content, ...(fb ? { fallback: fb } : {}) };
    const shape = customSectionSchema.safeParse(section);
    const contentProblems = [
      ...(shape.success ? [] : shape.error.issues.map((i) => `${pathText(i.path).slice(1)}: ${i.message}`)),
      ...missingLanguages(sub.content, languages).map((p) => `content${pathText(p.path)}: ${p.message}`),
    ];
    if (contentProblems.length) return { stage: "content", problems: contentProblems, sub, fallback: fb };
    // Same-page links must reach something on the page.
    const missing = codeAnchors(sub.code).filter((a) => !anchors.has(a));
    if (missing.length) return { stage: "content", problems: missing.map((a) => `"#${a}": nothing on this page has that id. Ids on this page: ${[...anchors].join(", ") || "none"}.`), sub, fallback: fb };
    // Every word the code or content could show goes through the safety words check.
    // The whole source too (comments and names, camelCase split): a function turned into text would show them.
    const words = normalizeText([sub.name, ...customTexts(sub.content).flatMap((t) => Object.values(t.text)), ...codeStrings(sub.code), sub.code.replace(/([a-z])([A-Z])/g, "$1 $2")].join("\n"));
    if (keywordCheck(words).length) return { stage: "safety", problems: ["refused by the safety words check"], sub };
    const placed = placeSection(siteJson, section, { id: input.id, page: input.page, position: input.position });
    if (!placed.ok) return { stage: "content", problems: [placed.reason], sub, fallback: fb };
    await ws.writeFile(path, sub.code);
    await ws.writeFile(SITE, placed.json);
    const build = await ws.runBuild({ timeoutMs: CHECK_BUILD_TIMEOUT_MS });
    if (!build.ok) return { stage: "build", problems: [clip(build.output, 6000)], sub, fallback: fb, build };
    return { stage: "passed", problems: [], sub, fallback: fb, section, build };
  }
}
