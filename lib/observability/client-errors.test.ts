import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { forwardClientError, PER_HOUR, type ClientError } from "./client-errors";
import { ERROR_ENDPOINT, scrub, watchErrors } from "./error-beacon";

describe("forwardClientError", () => {
  const setup = () => {
    const sent: ClientError[] = [];
    return { sent, deps: { limiter: new MemoryRateLimiter(), capture: (e: ClientError) => void sent.push(e) } };
  };
  const body = (over: Record<string, unknown> = {}) => JSON.stringify({ p: "lite-home", m: "TypeError: x is undefined", s: "/landing/home.js", l: 12, ...over });

  it("passes a report on, once per message in 10 minutes", async () => {
    const { sent, deps } = setup();
    expect(await forwardClientError(deps, body())).toBe(true);
    expect(await forwardClientError(deps, body())).toBe(false);
    expect(await forwardClientError(deps, body({ m: "RangeError: y" }))).toBe(true);
    expect(sent).toEqual([
      { page: "lite-home", message: "TypeError: x is undefined", source: "/landing/home.js", line: 12 },
      { page: "lite-home", message: "RangeError: y", source: "/landing/home.js", line: 12 },
    ]);
  });

  it("keeps no query strings or other sites' addresses", async () => {
    const { sent, deps } = setup();
    await forwardClientError(deps, body({ m: "Failed to load /api/x?token=secret#frag now", s: "/landing/home.js?v=1" }));
    await forwardClientError(deps, body({ m: "other", s: "https://evil.example/x.js" }));
    expect(sent[0]).toMatchObject({ message: "Failed to load /api/x now", source: "/landing/home.js" });
    expect(sent[1]!.source).toBeNull();
  });

  it("refuses anything that isn't a report from a known page", async () => {
    const { sent, deps } = setup();
    for (const raw of ["{", "null", body({ p: "admin" }), body({ m: "" }), body({ extra: 1 }), body({ m: "x".repeat(301) }), body({ l: -1 })]) {
      expect(await forwardClientError(deps, raw)).toBe(false);
    }
    expect(sent).toEqual([]);
  });

  it("stops after an hourly cap for all messages together", async () => {
    const { sent, deps } = setup();
    for (let i = 0; i < PER_HOUR + 5; i++) await forwardClientError(deps, body({ m: `Error ${i}` }));
    expect(sent).toHaveLength(PER_HOUR);
  });
});

describe("watchErrors (the browser side)", () => {
  afterEach(() => vi.unstubAllGlobals());

  function browser() {
    const listeners: Record<string, ((e: unknown) => void)[]> = {};
    const beacons: { url: string; body: Blob }[] = [];
    vi.stubGlobal("addEventListener", (type: string, fn: (e: unknown) => void) => void (listeners[type] ??= []).push(fn));
    vi.stubGlobal("navigator", { sendBeacon: (url: string, body: Blob) => (beacons.push({ url, body }), true) });
    const fire = (type: string, e: unknown) => listeners[type]?.forEach((fn) => fn(e));
    return { beacons, fire };
  }

  it("sends uncaught errors and rejections, each message once, at most 3 per page", async () => {
    const { beacons, fire } = browser();
    watchErrors("lite-home", 1, () => 0);
    fire("error", { error: new TypeError("a is null"), filename: "https://gojoline.afridea.et/landing/home.js?x=1", lineno: 3 });
    fire("error", { error: new TypeError("a is null"), filename: "https://gojoline.afridea.et/landing/home.js", lineno: 3 });
    fire("unhandledrejection", { reason: "offline" });
    fire("error", { message: "Script error.", filename: "", lineno: 0 });
    fire("unhandledrejection", { reason: new Error("third") });
    fire("unhandledrejection", { reason: new Error("fourth") });
    expect(beacons.map((b) => b.url)).toEqual([ERROR_ENDPOINT, ERROR_ENDPOINT, ERROR_ENDPOINT]);
    expect(JSON.parse(await beacons[0]!.body.text())).toEqual({ p: "lite-home", m: "TypeError: a is null", s: "/landing/home.js", l: 3 });
    expect(JSON.parse(await beacons[1]!.body.text())).toEqual({ p: "lite-home", m: "offline" });
  });

  it("sends nothing on a page load left out of the sample", () => {
    const { beacons, fire } = browser();
    const report = watchErrors("lite-home", 0.5, () => 0.7);
    fire("error", { error: new Error("x") });
    report(new Error("caught"));
    expect(beacons).toEqual([]);
  });

  it("scrubs addresses down to their path", () => {
    expect(scrub("GET /a?b=c failed (see #x)", 100)).toBe("GET /a failed (see )");
  });
});
