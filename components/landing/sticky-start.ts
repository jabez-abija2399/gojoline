/**
 * Phones: the bottom "Build my site" button shows while the hero's box is above the screen and the
 * closing band (which has its own button) is neither on it nor above it (so it never covers the
 * footer). Plain DOM, so the React hero (hero-start.tsx) and the script-light page
 * (lib/landing/lite/client/stage.ts) share it. Returns a clean-up.
 */
export function stickyStart(form: HTMLElement | null, show: (on: boolean) => void): () => void {
  if (!form || !("IntersectionObserver" in window)) return () => undefined;
  let past = false;
  let closing = false;
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.target === form) past = !e.isIntersecting && e.boundingClientRect.bottom < 0;
      else closing = e.isIntersecting || e.boundingClientRect.top < 0;
    }
    show(past && !closing);
  });
  io.observe(form);
  // The closing band streams in after the hero: watch it as soon as it is in the page.
  const band = () => document.getElementById("final-title")?.closest("section") ?? null;
  let mo: MutationObserver | null = null;
  const found = band();
  if (found) io.observe(found);
  else {
    mo = new MutationObserver(() => {
      const el = band();
      if (!el) return;
      io.observe(el);
      mo?.disconnect();
      mo = null;
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }
  return () => {
    io.disconnect();
    mo?.disconnect();
  };
}
