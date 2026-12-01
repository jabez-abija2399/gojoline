import { describe, expect, it } from "vitest";
import { liteHomeLocale, type LiteRequest } from "./eligible";

const req = (url: string, over: Partial<LiteRequest> = {}): LiteRequest => {
  const u = new URL(url, "https://gojoline.example");
  return { method: "GET", pathname: u.pathname, searchParams: u.searchParams, headers: new Headers(), cookieNames: [], ...over };
};

describe("who gets the script-light home page", () => {
  it("signed-out plain visits to /en and /am, with campaign tags", () => {
    expect(liteHomeLocale(req("/en"), {})).toBe("en");
    expect(liteHomeLocale(req("/am?utm_source=telegram&utm_campaign=post-2026-12-01&ref=u_abc"), {})).toBe("am");
    expect(liteHomeLocale(req("/en", { cookieNames: ["__Host-gojo_lang", "__Host-gojo_theme"] }), {})).toBe("en");
  });

  it("everyone else gets the React page", () => {
    expect(liteHomeLocale(req("/en/pricing"), {})).toBeNull();
    expect(liteHomeLocale(req("/en?full=1"), {})).toBeNull();
    expect(liteHomeLocale(req("/en?source=app"), {})).toBeNull();
    expect(liteHomeLocale(req("/en?_rsc=1"), {})).toBeNull();
    expect(liteHomeLocale(req("/en", { method: "POST" }), {})).toBeNull();
    // Any session cookie, whatever its prefix: signed in (or was).
    expect(liteHomeLocale(req("/en", { cookieNames: ["__Host-gojo.session_token"] }), {})).toBeNull();
    expect(liteHomeLocale(req("/en", { cookieNames: ["gojo.session_token"] }), {})).toBeNull();
    // React's router and the renderer's own fetch.
    expect(liteHomeLocale(req("/en", { headers: new Headers({ rsc: "1" }) }), {})).toBeNull();
    expect(liteHomeLocale(req("/en", { headers: new Headers({ "x-gojo-lite-render": "1" }) }), {})).toBeNull();
    // Switched off.
    expect(liteHomeLocale(req("/en"), { LITE_HOME: "off" })).toBeNull();
    // Vercel: no server of its own to render from, unless told where one is.
    expect(liteHomeLocale(req("/en"), { VERCEL: "1" })).toBeNull();
    expect(liteHomeLocale(req("/en"), { VERCEL: "1", LITE_HOME_ORIGIN: "https://app.example" })).toBe("en");
  });
});
