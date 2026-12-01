import { isLocale, type Locale } from "@/lib/i18n/config";
import { LITE_RENDER_HEADER } from "./data";

/** Query keys that never change the page (campaign and click tags): the script-light page serves them. */
const TAG_KEY = /^(utm_[a-z_]{1,20}|ref|fbclid|gclid|ttclid|msclkid)$/;

export interface LiteRequest {
  method: string;
  pathname: string;
  searchParams: URLSearchParams;
  headers: Headers;
  /** Names of the cookies the request carries. */
  cookieNames: string[];
}

/**
 * Which language's script-light home page answers this request, or null for the normal React page.
 * Only a signed-out visitor's plain page load of /en or /am qualifies: any session cookie (whatever
 * its prefix, so a stale or planted one just means the React page), any other query (`?full=1`,
 * `?source=app`), the React router's own requests, and the renderer's own fetch all get React.
 */
export function liteHomeLocale(req: LiteRequest, env: Record<string, string | undefined> = process.env): Locale | null {
  if (env.LITE_HOME === "off") return null;
  // On Vercel nothing listens on this server's own port, so the page can't be rendered from inside.
  if (env.VERCEL && !env.LITE_HOME_ORIGIN) return null;
  if (req.method !== "GET") return null;
  const lang = /^\/(en|am)$/.exec(req.pathname)?.[1];
  if (!lang || !isLocale(lang)) return null;
  for (const key of req.searchParams.keys()) if (!TAG_KEY.test(key)) return null;
  const h = req.headers;
  if (h.get(LITE_RENDER_HEADER) || h.get("rsc") || h.get("next-router-state-tree") || h.get("next-router-prefetch") || h.get("next-action")) return null;
  if (req.cookieNames.some((n) => n.includes("session_token"))) return null;
  return lang;
}
