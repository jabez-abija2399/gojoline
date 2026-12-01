import { SECTION_TYPES, type SectionType } from "@/lib/agent/progress";

/** The build timeline's state: pure, so the builder can track it without loading the timeline's UI. */
export type TimelineKey = "understand" | "plan" | "write" | "special" | "check" | "fix" | "finish" | "save" | "ready";
export interface Timeline {
  steps: { key: TimelineKey; done: boolean }[];
  edits: number;
  /** Site sections the AI is writing, in order (from the streamed tool input). */
  sections: SectionType[];
  startedAt: number;
}

/** A fresh timeline for a request sent now. */
export const startTimeline = (now: number): Timeline => ({ steps: [{ key: "understand", done: false }], edits: 0, sections: [], startedAt: now });

export const SLOW_STEP_MS = 15_000;
export const isSlowStep = (msOnStep: number) => msOnStep >= SLOW_STEP_MS;

type ProgressEvent = { type: string; name?: string; ok?: boolean };
const KNOWN_SECTIONS = new Set<string>(SECTION_TYPES);
/** Only the template's section types become names on screen; anything else is dropped. */
const isSection = (name?: string): name is SectionType => typeof name === "string" && KNOWN_SECTIONS.has(name);
const isEdit = (name?: string) => name === "write_file" || name === "search_replace";
/** The special-section tool (pilot): writes, checks and builds one section in about a minute. */
const SPECIAL = "write_custom_section";

/**
 * Advances the timeline from the agent's real progress events (no timers): understanding until
 * the model starts, planning while it thinks or writes text first, writing (with the sections
 * it is writing) from the moment a file edit starts streaming, checking while the site builds,
 * fixing after a failed build, finishing up when the budget is nearly used, saving, ready.
 */
export function nextTimeline(tl: Timeline, event: ProgressEvent): Timeline {
  const steps = tl.steps.map((s) => ({ ...s }));
  const has = (key: TimelineKey) => steps.some((s) => s.key === key);
  const open = (key: TimelineKey) => steps.some((s) => s.key === key && !s.done);
  const finish = (...keys: TimelineKey[]) => steps.forEach((s) => keys.includes(s.key) && (s.done = true));
  const start = (key: TimelineKey) => {
    if (!open(key)) steps.push({ key, done: false });
  };
  let { edits, sections } = tl;
  switch (event.type) {
    case "plan":
      finish("understand");
      // Only before any work: the closing reply is not planning.
      if (!has("write") && !has("check")) start("plan");
      break;
    case "tool_start":
      finish("understand", "plan");
      if (event.name === SPECIAL) {
        finish("write", "fix");
        start("special");
      } else if (event.name === "run_build") {
        finish("write", "fix");
        start("check");
      } else if (isEdit(event.name) && !open("fix") && !open("finish") && !open("check")) start("write");
      break;
    case "section":
      if (!isSection(event.name)) break;
      finish("understand", "plan");
      if (!sections.includes(event.name)) sections = [...sections, event.name];
      if (!open("fix") && !open("finish") && !open("check")) start("write");
      break;
    case "tool":
      // The call already ran; its step started when it began streaming.
      finish("understand", "plan");
      if (event.name === SPECIAL) {
        edits += 1;
        finish("special");
      } else if (isEdit(event.name)) {
        edits += 1;
        if (!has("write")) start("write");
      } else if (event.name === "run_build" && !open("check")) {
        finish("write", "fix");
        start("check");
      }
      break;
    case "build":
      finish("check");
      if (!event.ok) start("fix");
      break;
    case "wrap_up":
      finish("understand", "plan", "write");
      start("finish");
      break;
    case "saving":
      steps.forEach((s) => (s.done = true));
      start("save");
      break;
    case "done":
      steps.forEach((s) => (s.done = true));
      if (edits > 0) steps.push({ key: "ready", done: true });
      break;
  }
  // Nothing visible changed (most streamed text): the same object, so memoized views skip a render.
  const same = edits === tl.edits && sections === tl.sections && steps.length === tl.steps.length && steps.every((s, i) => s.key === tl.steps[i]!.key && s.done === tl.steps[i]!.done);
  return same ? tl : { ...tl, steps, edits, sections };
}
