import { afterEach, describe, expect, it, vi } from "vitest";
import { FAILED_MS, FRESH_MS, STALE_MS, clearLiteHomeCache, liteHome, selfOrigin, type HomeEntry } from "./render";

afterEach(clearLiteHomeCache);

describe("script-light home page cache", () => {
  it("renders once while fresh, serves a stale copy while it renders again, then waits when too old", async () => {
    let n = 0;
    const render = vi.fn(async (): Promise<HomeEntry> => ({ mode: "lite", html: `v${++n}`, at: t }));
    let t = 1_000_000;
    expect((await liteHome("en", "system", t, render)).html).toBe("v1");
    expect((await liteHome("en", "system", t + FRESH_MS - 1, render)).html).toBe("v1");
    expect(render).toHaveBeenCalledTimes(1);
    // Stale: the old copy at once, a new one behind it.
    t += FRESH_MS + 1;
    expect((await liteHome("en", "system", t, render)).html).toBe("v1");
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(2));
    expect((await liteHome("en", "system", t + 1, render)).html).toBe("v2");
    // Too old: waits for a fresh render.
    expect((await liteHome("en", "system", t + STALE_MS + 1, render)).html).toBe("v3");
  });

  it("keeps one copy per language and look, and shares a render in flight", async () => {
    const render = vi.fn(async (): Promise<HomeEntry> => ({ mode: "lite", html: "x", at: 0 }));
    await Promise.all([liteHome("am", "dark", 0, render), liteHome("am", "dark", 0, render)]);
    expect(render).toHaveBeenCalledTimes(1);
    await liteHome("am", "light", 0, render);
    expect(render).toHaveBeenCalledTimes(2);
  });

  it("after a failed render, answers at once for a while instead of trying again", async () => {
    const broken = vi.fn(async (): Promise<HomeEntry> => {
      throw new Error("down");
    });
    await expect(liteHome("en", "system", 0, broken)).rejects.toThrow("down");
    await expect(liteHome("en", "system", FAILED_MS - 1, broken)).rejects.toThrow("moments ago");
    expect(broken).toHaveBeenCalledTimes(1);
    const fixed = vi.fn(async (): Promise<HomeEntry> => ({ mode: "lite", html: "ok", at: FAILED_MS }));
    expect((await liteHome("en", "system", FAILED_MS, fixed)).html).toBe("ok");
  });

  it("reaches this server on its own port", () => {
    expect(selfOrigin({ PORT: "3200" })).toBe("http://127.0.0.1:3200");
    expect(selfOrigin({})).toBe("http://127.0.0.1:3000");
    expect(selfOrigin({ LITE_HOME_ORIGIN: "http://app:3000" })).toBe("http://app:3000");
  });
});
