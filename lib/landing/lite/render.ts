import "server-only";
import { createHash } from "node:crypto";
import type { Locale } from "@/lib/i18n/config";
import type { Theme } from "@/lib/app/theme-shared";
import { cookieName } from "@/lib/security/cookies";
import { LITE_RENDER_HEADER, LITE_SCRIPT_PATH } from "./data";
import { NONCE_PLACEHOLDER, linkWithoutScripts, pageNonce, toLiteHtml } from "./strip";

/** A rendered home page, ready but for the nonce. "full" is the React page as it is (stripping failed). */
export interface HomeEntry {
  mode: "lite" | "full";
  html: string;
  /** The React page's `Link` header (its font and logo preloads), ready but for the nonce. */
  link?: string;
  at: number;
}

/** Fresh for 5 minutes (prices and the showcase can change); a staler copy is served while a new one renders. */
export const FRESH_MS = 5 * 60_000;
export const STALE_MS = 60 * 60_000;
/** After a failed render, visitors get the React page at once for this long instead of each waiting on another try. */
export const FAILED_MS = 30_000;

/**
 * This same server, reached from inside (`next start`, `next dev` and the Docker standalone
 * server all set PORT). `LITE_HOME_ORIGIN` overrides it where the server listens elsewhere.
 */
export function selfOrigin(env: Record<string, string | undefined> = process.env): string {
  return env.LITE_HOME_ORIGIN || `http://127.0.0.1:${env.PORT || 3000}`;
}

async function fetchPage(url: string, headers: Record<string, string>): Promise<{ text: string; link: string | null }> {
  const res = await fetch(url, { headers, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(10_000) });
  if (res.status !== 200) throw new Error(`lite home: ${url} answered ${res.status}`);
  return { text: await res.text(), link: res.headers.get("link") };
}

const fetchText = async (url: string, headers: Record<string, string>) => (await fetchPage(url, headers)).text;

/** Renders the React page for a signed-out visitor and turns it into the script-light page. */
export async function renderHome(lang: Locale, theme: Theme, origin = selfOrigin()): Promise<HomeEntry> {
  const headers: Record<string, string> = { [LITE_RENDER_HEADER]: "1", accept: "text/html" };
  // The page reads the visitor's light/dark choice; everything else is the same for every signed-out visitor.
  if (theme !== "system") headers.cookie = `${cookieName("theme")}=${theme}`;
  const [page, script] = await Promise.all([fetchPage(`${origin}/${lang}`, headers), fetchText(`${origin}${LITE_SCRIPT_PATH}`, {}).catch(() => null)]);
  const full = page.text;
  const at = Date.now();
  // Next sends the Ethiopic font and the logo as preloads in this header, not in the HTML: keep them.
  const pageNonceValue = pageNonce(full);
  const kept = page.link ? linkWithoutScripts(page.link) : "";
  const link = kept ? (pageNonceValue ? kept.replaceAll(pageNonceValue, NONCE_PLACEHOLDER) : kept) : undefined;
  try {
    if (script === null) throw new Error("lite home: the script is missing (run scripts/build-lite.mjs)");
    const version = createHash("sha256").update(script).digest("hex").slice(0, 12);
    const html = toLiteHtml(full, { scriptSrc: `${LITE_SCRIPT_PATH}?v=${version}`});
    return { mode: "lite", html, link, at };
  } catch (err) {
    // Never a broken page: the React page, as rendered, with the nonce swapped per request.
    console.error("lite home: serving the full page", err);
    return { mode: "full", html: pageNonceValue ? full.replaceAll(pageNonceValue, NONCE_PLACEHOLDER) : full, link, at };
  }
}

const cache = new Map<string, HomeEntry>();
const pending = new Map<string, Promise<HomeEntry>>();
const failedAt = new Map<string, number>();

function refresh(key: string, render: () => Promise<HomeEntry>, now: number): Promise<HomeEntry> {
  let p = pending.get(key);
  if (!p) {
    p = render()
      .then((entry) => {
        cache.set(key, entry);
        failedAt.delete(key);
        return entry;
      })
      .catch((err: unknown) => {
        failedAt.set(key, now);
        throw err;
      })
      .finally(() => pending.delete(key));
    pending.set(key, p);
  }
  return p;
}

/** The home page from memory (one per language and look), rendered again when it gets old. */
export async function liteHome(lang: Locale, theme: Theme, now = Date.now(), render = () => renderHome(lang, theme)): Promise<HomeEntry> {
  const key = `${lang}:${theme}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < FRESH_MS) return hit;
  const failed = failedAt.get(key);
  const recentlyFailed = failed !== undefined && now - failed < FAILED_MS;
  if (hit && now - hit.at < STALE_MS) {
    if (!recentlyFailed) refresh(key, render, now).catch((err) => console.error("lite home: refresh failed", err));
    return hit;
  }
  if (recentlyFailed) throw new Error("lite home: the last render failed moments ago");
  return refresh(key, render, now);
}

/** Tests only. */
export const clearLiteHomeCache = () => {
  cache.clear();
  pending.clear();
  failedAt.clear();
};
