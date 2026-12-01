import type { NextRequest } from "next/server";
import { isLocale } from "@/lib/i18n/config";
import { isTheme } from "@/lib/app/theme-shared";
import { readCookie } from "@/lib/security/cookies";
import { createNonce, cspFromEnv } from "@/lib/security/csp";
import { liteHome } from "@/lib/landing/lite/render";
import { NONCE_PLACEHOLDER } from "@/lib/landing/lite/strip";

export const dynamic = "force-dynamic";

/**
 * The script-light home page (lib/landing/lite). Reached through the proxy's rewrite of a
 * signed-out visitor's /en or /am, which also sets the nonce, the CSP and the page's cookies.
 */
export async function GET(request: NextRequest, { params }: RouteContext<"/api/lite-home/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) return new Response("Not found", { status: 404 });
  const nonce = request.headers.get("x-nonce") || createNonce();
  const saved = readCookie((n) => request.cookies.get(n)?.value, "theme");
  const theme = isTheme(saved) ? saved : "system";
  let entry;
  try {
    entry = await liteHome(lang, theme);
  } catch (err) {
    // The page couldn't be rendered from here: the React page answers instead.
    console.error("lite home: render failed", err);
    const url = new URL(`/${lang}`, request.url);
    request.nextUrl.searchParams.forEach((v, k) => url.searchParams.set(k, v));
    url.searchParams.set("full", "1");
    return new Response(null, { status: 307, headers: { location: url.pathname + url.search, "cache-control": "no-store" } });
  }
  return new Response(entry.html.replaceAll(NONCE_PLACEHOLDER, nonce), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // A per-request nonce: never stored by a shared cache (the same as Next's dynamic pages).
      "cache-control": "private, no-cache, no-store, max-age=0, must-revalidate",
      "content-security-policy": cspFromEnv(nonce),
      "x-gojo-home": entry.mode,
    },
  });
}
