import { describe, expect, it } from "vitest";
import { previewSwitch, QUIET_MS } from "../src/lib/preview-switch";

/** A stand-in page: a clock, timers, activity listeners, focus and dialogs. */
function page(readyState = "complete") {
  let t = 100_000;
  const timers: { at: number; fn: () => void }[] = [];
  const listeners: (() => void)[] = [];
  const state = { reloads: 0, focus: null as null | { tagName: string }, dialog: false };
  const doc = {
    readyState,
    get activeElement() {
      return state.focus;
    },
    addEventListener: (_: string, fn: () => void) => listeners.push(fn),
    querySelector: () => (state.dialog ? {} : null),
  } as unknown as Document;
  const env = { doc, now: () => t, reload: () => void state.reloads++, setTimeout: (fn: () => void, ms: number) => timers.push({ at: t + ms, fn }) };
  const advance = (ms: number) => {
    const end = t + ms;
    for (let next = timers.sort((a, b) => a.at - b.at)[0]; next && next.at <= end; next = timers.sort((a, b) => a.at - b.at)[0]) {
      timers.shift();
      t = next.at;
      next.fn();
    }
    t = end;
  };
  return { env, state, advance, act: () => listeners.forEach((fn) => fn()), loadedAt: t - 10_000 };
}

describe("moving the preview to the finished copy", () => {
  it("moves at once while the page is still loading", () => {
    const p = page("loading");
    previewSwitch(p.env, p.loadedAt)();
    expect(p.state.reloads).toBe(1);
  });

  it("waits until the owner has left the page alone, and moves once", () => {
    const p = page();
    const ready = previewSwitch(p.env, p.loadedAt);
    p.act();
    ready();
    ready();
    expect(p.state.reloads).toBe(0);
    p.advance(2000);
    p.act();
    p.advance(QUIET_MS - 1);
    expect(p.state.reloads).toBe(0);
    p.advance(1000);
    expect(p.state.reloads).toBe(1);
  });

  it("never moves while a field has focus or a dialog is open", () => {
    const p = page();
    p.state.focus = { tagName: "INPUT" };
    const ready = previewSwitch(p.env, p.loadedAt);
    ready();
    p.advance(30_000);
    expect(p.state.reloads).toBe(0);
    p.state.focus = null;
    p.state.dialog = true;
    p.advance(30_000);
    expect(p.state.reloads).toBe(0);
    p.state.dialog = false;
    p.advance(2000);
    expect(p.state.reloads).toBe(1);
  });

  it("does not load a page again that the builder has just loaded, but moves it later", () => {
    const p = page();
    const ready = previewSwitch(p.env);
    p.advance(1000);
    ready();
    p.advance(QUIET_MS - 1001);
    expect(p.state.reloads).toBe(0);
    p.advance(1000);
    expect(p.state.reloads).toBe(1);
  });
});
