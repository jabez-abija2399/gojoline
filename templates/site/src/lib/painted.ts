/**
 * The heading the page's early script wrote into the order or booking page (lib/status-paint.ts)
 * before the page's script ran, if it did: the page starts from it, so hydrating keeps the order's
 * number on screen (Preact puts a heading's text back to what the page renders; React left it).
 * Null on the server, and when the early script hasn't written the status (yet).
 */
export function paintedHeading(shell: "order-track" | "booking-track"): string | null {
  if (typeof document === "undefined") return null;
  if (!document.querySelector(`.${shell} [data-early]`)?.childNodes.length) return null;
  return document.querySelector(`.${shell} h1`)?.textContent ?? null;
}
