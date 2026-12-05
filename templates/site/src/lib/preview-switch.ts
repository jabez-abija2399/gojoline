/**
 * The live preview (dev server only) moves to the finished copy of the site when the dev server
 * says it is ready (scripts/preview-from-build.ts, event COPY_READY): at once while the page is
 * still loading (the slow-connection case it is for), otherwise only once the owner has left the
 * page alone for a few seconds, is not typing and has no dialog open, so an open menu, a form being
 * filled or a cart is never thrown away. Never part of a published site.
 */
export const COPY_READY = "gojo:copy-ready";
export const QUIET_MS = 5000;
/** A page that loaded this recently was just reloaded by the builder: no second load. */
export const FRESH_MS = 3000;

type Env = { doc: Document; now: () => number; reload: () => void; setTimeout: (fn: () => void, ms: number) => unknown };

export function busy(doc: Document): boolean {
  const el = doc.activeElement;
  if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el as HTMLElement).isContentEditable)) return true;
  return doc.querySelector("dialog[open], [aria-modal='true']") !== null;
}

/** Starts watching the owner's activity; returns what to call when the copy is ready. */
export function previewSwitch(env: Env, loadedAt = env.now()): () => void {
  let lastActive = loadedAt;
  let waiting = false;
  for (const type of ["pointerdown", "keydown", "wheel", "scroll", "touchstart"]) env.doc.addEventListener(type, () => (lastActive = env.now()), { capture: true, passive: true });
  const tryNow = () => {
    const quietFor = env.now() - lastActive;
    if (quietFor >= QUIET_MS && !busy(env.doc)) return env.reload();
    env.setTimeout(tryNow, Math.max(QUIET_MS - quietFor, 1000));
  };
  return () => {
    if (waiting) return;
    if (env.doc.readyState !== "complete") return env.reload();
    if (env.now() - loadedAt < FRESH_MS) return;
    waiting = true;
    tryNow();
  };
}

export function watchForCopy(): void {
  if (!import.meta.hot) return;
  const ready = previewSwitch({ doc: document, now: () => Date.now(), reload: () => location.reload(), setTimeout: (fn, ms) => window.setTimeout(fn, ms) });
  import.meta.hot.on(COPY_READY, ready);
}
