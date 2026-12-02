/**
 * A tiny error reporter for pages without Sentry's browser SDK (the script-light home page): an
 * uncaught error or rejected promise is sent to POST /api/client-error, which forwards it to
 * Sentry from the server. Only the message, the script's path and the line are sent, never the
 * page address, query strings or anything about the visitor. Sampled, and each message once per
 * page load, at most a few per page load.
 */
export const ERROR_ENDPOINT = "/api/client-error";
const MAX_PER_PAGE = 3;

/** Text with addresses cut to their path (no query string or fragment) and clipped. */
export const scrub = (text: string, max: number) => text.replace(/[?#][^\s"')]*/g, "").slice(0, max);

export interface ErrorReport {
  /** Which page sent it (a fixed name, e.g. "lite-home"). */
  p: string;
  m: string;
  s?: string;
  l?: number;
}

/** Starts reporting; `rate` is the share of page loads that report (0 to 1). Returns the reporter for caught errors. */
export function watchErrors(page: string, rate: number, random = Math.random): (error: unknown) => void {
  const on = random() < rate;
  const seen = new Set<string>();
  const report = (error: unknown, source?: string, line?: number) => {
    const message = scrub(error instanceof Error ? `${error.name}: ${error.message}` : String(error), 300);
    // "Script error." is all a browser tells about another site's script (an extension, say): nothing to act on.
    if (!on || seen.size >= MAX_PER_PAGE || seen.has(message) || message === "Script error.") return;
    seen.add(message);
    const body: ErrorReport = { p: page, m: message, ...(source ? { s: scrub(source.replace(/^https?:\/\/[^/]+/, ""), 200) } : {}), ...(line ? { l: line } : {}) };
    try {
      navigator.sendBeacon(ERROR_ENDPOINT, new Blob([JSON.stringify(body)], { type: "application/json" }));
    } catch {
      // Nothing more to do: reporting must never break the page.
    }
  };
  addEventListener("error", (e) => report(e.error ?? e.message, e.filename, e.lineno));
  addEventListener("unhandledrejection", (e) => report(e.reason));
  return (error) => report(error);
}
