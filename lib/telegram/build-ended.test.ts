import { describe, expect, it } from "vitest";
import { FREE, type Entitlements } from "@/lib/billing/entitlements";
import type { BuilderEvent } from "@/lib/builder/service";
import { buildOutcome, tellBuildEnded } from "./build-ended";
import { MemoryTelegramClient } from "./client";
import { MemoryTelegramStore } from "./store";

const done = (versionNumber: number | null, status: "changed" | "answered" | "failed" = versionNumber ? "changed" : "answered"): BuilderEvent => ({ type: "done", message: { id: "m", role: "assistant", text: "Done", versionNumber, status } as never, previewUrl: "https://p" });

async function setup(opts: { linked?: boolean; alerts?: boolean; locale?: "en" | "am" } = {}) {
  const store = new MemoryTelegramStore();
  const client = new MemoryTelegramClient();
  if (opts.linked !== false) await store.link({ userId: "u1", chatId: "42", username: "abebe", locale: opts.locale ?? "en" });
  const plan: Entitlements = { ...FREE, telegramNotify: opts.alerts !== false };
  const deps = { store, client, entitlements: async () => plan, appUrl: "https://gojoline.example" };
  return { deps, sent: () => (client as unknown as { sent: { chatId: string; html: string }[] }).sent };
}

describe("buildOutcome", () => {
  it("reads a saved version, a reply, a failed run, and runs that never started", () => {
    expect(buildOutcome(done(3))).toEqual({ kind: "ready", version: 3 });
    // A question or an answer changed nothing on purpose: not a failure.
    expect(buildOutcome(done(null))).toEqual({ kind: "reply" });
    expect(buildOutcome(done(null, "failed"))).toEqual({ kind: "failed" });
    expect(buildOutcome({ type: "error", code: "failed" })).toEqual({ kind: "failed" });
    expect(buildOutcome({ type: "error", code: "busy" })).toBeNull();
    expect(buildOutcome({ type: "needs_confirm", size: "medium", cost: 2, credits: 5 })).toBeNull();
    expect(buildOutcome(null)).toBeNull();
  });
});

describe("tellBuildEnded", () => {
  it("tells a linked owner the change is ready, with a link back to the builder", async () => {
    const { deps, sent } = await setup();
    expect(await tellBuildEnded(deps, { ownerId: "u1", projectId: "p1", siteName: "Bole <Bakery>", last: done(2) })).toBe(true);
    expect(sent()).toEqual([{ chatId: "42", html: "Ready: “Bole &lt;Bakery&gt;” is saved as version 2. Have a look and publish it here: https://gojoline.example/en/build/p1" }]);
  });

  it("says so when it didn't work, in the chat's language, and names an unnamed site plainly", async () => {
    const { deps, sent } = await setup({ locale: "am" });
    await tellBuildEnded(deps, { ownerId: "u1", projectId: "p1", siteName: "", last: { type: "error", code: "failed" } });
    expect(sent()[0]!.html).toBe("ያንን ለውጥ ማድረግ አልቻልኩም፤ ድረ-ገጽዎ አልተቀየረም። እዚህ እንደገና ይሞክሩ፦ https://gojoline.example/am/build/p1");
  });

  it("a reply that changed nothing says a reply is waiting, not that it failed", async () => {
    const { deps, sent } = await setup();
    await tellBuildEnded(deps, { ownerId: "u1", projectId: "p1", siteName: "Bole Buna", last: done(null) });
    expect(sent()[0]!.html).toBe("There's a reply waiting for you about “Bole Buna”: nothing was changed yet. See it here: https://gojoline.example/en/build/p1");
  });

  it("sends nothing without a link, on a plan without alerts, or when nothing ran", async () => {
    for (const [opts, last] of [
      [{ linked: false }, done(2)],
      [{ alerts: false }, done(2)],
      [{}, { type: "error", code: "no_credits" } as BuilderEvent],
    ] as const) {
      const { deps, sent } = await setup(opts);
      expect(await tellBuildEnded(deps, { ownerId: "u1", projectId: "p1", siteName: "X", last })).toBe(false);
      expect(sent()).toEqual([]);
    }
  });

  it("never throws: a Telegram failure doesn't touch the saved change", async () => {
    const { deps } = await setup();
    deps.client.sendMessage = async () => {
      throw new Error("Telegram down");
    };
    expect(await tellBuildEnded(deps, { ownerId: "u1", projectId: "p1", siteName: "X", last: done(2) })).toBe(false);
  });
});
