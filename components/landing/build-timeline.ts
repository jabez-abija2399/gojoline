/**
 * The hero's live build as plain numbers: when each moment happens and what the screen shows at
 * a given moment. Shared by the React version (components/landing/box-live-build.tsx) and the
 * script-light home page (lib/landing/lite/client/build.ts), so both play the same build.
 */

/** When each moment of a build happens (ms from the start). */
export const TYPED = 1100;
export const THOUGHT = 1800;
export const REPLIED = 3200;
export const STEP_MS = 900;
export const STEPS = 6;
export const READY = REPLIED + STEPS * STEP_MS + 200;
export const BOOKED = READY + 700;
/** The whole build is done: what the first view (and reduced motion) shows. */
export const BUILD_DONE = BOOKED + 1;
/** A build plus a moment to look at the result, before the next business. */
export const BUILD_CYCLE_MS = BOOKED + 3400;
/** The step that checks the site on a phone: from then on the preview shows phone width. */
export const PHONE_STEP = 5;

/** Every moment the screen changes (one update per moment, not per frame: cheap on a slow phone). */
export const MOMENTS: readonly number[] = [0, TYPED, THOUGHT, REPLIED, ...Array.from({ length: STEPS }, (_, i) => REPLIED + (i + 1) * STEP_MS), READY, BOOKED, BUILD_DONE];

export interface BuildView {
  ms: number;
  done: boolean;
  stepsDone: number;
  /** The step being worked on, or -1. */
  working: number;
  /** How many sections of the site show (99: all). */
  built: number;
  /** The preview turns to phone width by itself (a live build ends on the phone check). */
  autoPhone: boolean;
  /** The toast about a booking on Telegram shows. */
  booked: boolean;
}

/** What the build shows `ms` after it started; `run` 0 is the still first view (finished). */
export function buildView(ms: number, run: number): BuildView {
  const done = ms >= READY;
  const stepsDone = Math.max(0, Math.min(STEPS, Math.floor((ms - REPLIED) / STEP_MS)));
  const working = ms >= REPLIED && !done ? stepsDone : -1;
  // A section appears as each of "home page", "prices" and "booking form" is done.
  const built = done ? 99 : Math.max(0, stepsDone - 1);
  return { ms, done, stepsDone, working, built, autoPhone: run > 0 && (working >= PHONE_STEP || done), booked: ms >= BOOKED && run > 0 };
}

export type StepState = "done" | "now" | "todo";
export const stepState = (i: number, v: BuildView): StepState => (i < v.stepsDone ? "done" : i === v.working ? "now" : "todo");
/** Phones show one step at a time: this one. */
export const compactStep = (v: BuildView) => Math.min(v.stepsDone, STEPS - 1);

/** How far the column of sections scrolls to follow the newest one (in cqw, negative is up). */
export function followOffset(ratios: number[], built: number, follow: boolean): number {
  const newest = Math.min(built, ratios.length) - 1;
  return follow && newest > 0 ? ratios.slice(0, newest).reduce((a, b) => a + b, 0) * 0.7 : 0;
}

/** Example addresses for the demo businesses (the same in both languages; addresses are Latin). */
export const EXAMPLE_SLUGS: Record<string, string> = { cafe: "bole-buna", hotel: "tana-lodge", clinic: "tena-clinic", shop: "habesha-style", personal: "hana-bekele" };
export const siteAddress = (id: string) => `${EXAMPLE_SLUGS[id] ?? "my-site"}.gojoline.site`;
