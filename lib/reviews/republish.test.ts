import { beforeEach, describe, expect, it } from "vitest";
import { MemoryLock } from "@/lib/lock";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemoryPublishProvider } from "@/lib/providers/publish/memory";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import type { SandboxProvider } from "@/lib/providers/sandbox/types";
import { MemoryRateLimiter } from "@/lib/rate-limit";
import { publishSite, republishLive, type PublishDeps, type PublishOutcome } from "@/lib/publish/service";
import { MemorySiteStore } from "@/lib/sites/memory-store";
import { bakedReviews } from "@/templates/site/src/lib/reviews";
import { bakeReviews } from "./bake";
import { MemoryReviewStore } from "./memory-store";
import { ownerAct } from "./owner-act";
import { requestTakeOff, TAKE_OFFS_PER_HOUR, type TakeOffDeps } from "./republish";

const alice = { id: "alice", verified: true };
const siteJson = (heading: string, extra: unknown[] = []) => JSON.stringify({ name: { en: "Selam" }, pages: [{ path: "/", sections: [{ type: "reviews", heading: { en: heading } }, ...extra] }] });

let deps: PublishDeps;
let reviews: MemoryReviewStore;
let projects: MemoryProjectStore;
let sites: MemorySiteStore;
let envs: Record<string, string>[];
let built: string[];

beforeEach(() => {
  projects = new MemoryProjectStore();
  reviews = new MemoryReviewStore(async (id) => projects.ownerOf(id));
  sites = new MemorySiteStore();
  envs = [];
  built = [];
  const base = new MemorySandboxProvider({});
  const sandboxes: SandboxProvider = {
    open: async (id, files) => {
      built.push(files?.["src/site.json"] ?? "");
      const sb = await base.open(id, files);
      const build = sb.buildForPublish.bind(sb);
      sb.buildForPublish = async (env) => (envs.push(env), build(env));
      return sb;
    },
  };
  deps = { store: projects, sites, sandboxes, publisher: new MemoryPublishProvider(), lock: new MemoryLock(), appUrl: "https://gojoline.com", reviews: (o, p) => bakeReviews(reviews, o, p) };
});

/** The take-off's dependencies over the real publish; background work is collected to be awaited. */
function takeOffDeps(over: Partial<TakeOffDeps> = {}) {
  const background: Promise<void>[] = [];
  const reported: string[] = [];
  const d: TakeOffDeps = {
    isVerified: async () => true,
    live: async (o, p) => {
      const s = await sites.getByProject(o, p);
      if (s?.status !== "published" || s.publishedVersion == null) return null;
      const v = await projects.getVersion(o, p, s.publishedVersion);
      return { publishedAt: s.publishedAt?.toISOString() ?? null, siteJson: v?.files["src/site.json"] };
    },
    republishLive: (o, p) => republishLive(deps, o, p),
    lock: deps.lock,
    limiter: new MemoryRateLimiter(),
    // After the answer, as next/server `after` runs it.
    schedule: (task) => void background.push(new Promise((r) => setTimeout(r, 0)).then(task)),
    report: (message) => void reported.push(message),
    sleep: async () => undefined,
    ...over,
  };
  return { d, background, reported };
}

async function liveSite() {
  const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
  await projects.addVersion("alice", { projectId: p.id, summary: "v1", files: { "src/site.json": siteJson("Live heading") } });
  for (const text of ["Rude words", "Kind words"]) {
    const r = await reviews.submit({ projectId: p.id, name: "Abebe", initialsOnly: false, rating: 5, text, lang: "en", contact: null, senderHash: text, senderDay: "2026-12-01" });
    if (r.ok) await reviews.act("alice", p.id, r.review.seq, "approve");
  }
  expect((await publishSite(deps, alice, p.id, "selam")).ok).toBe(true);
  return p.id;
}

describe("taking an approved review off the live site", () => {
  it("answers at once, then publishes the live version (not the newer draft) again without it in the background", async () => {
    const id = await liveSite();
    await projects.addVersion("alice", { projectId: id, summary: "v2", files: { "src/site.json": siteJson("Draft heading") } });
    const { d, background } = takeOffDeps();
    const res = await ownerAct({ store: reviews, checkText: async () => ({ ok: true }), takeOff: (o, p) => requestTakeOff(d, o, p) }, "alice", id, 1, { action: "hide" });
    expect(res.body.site).toBe("removing");
    expect(typeof res.body.since).toBe("string");
    // Nothing built yet: the answer didn't wait.
    expect(envs).toHaveLength(1);
    await Promise.all(background);
    expect(envs.length).toBeGreaterThan(1);
    expect(bakedReviews(envs.at(-1)!.VITE_REVIEWS).items.map((i) => i.text)).toEqual(["Kind words"]);
    expect(built.at(-1)).toContain("Live heading");
  });

  it("coalesces: while one is queued or running, more take-offs mark it to run once more, never start another", async () => {
    const id = await liveSite();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let runs = 0;
    const { d, background } = takeOffDeps({
      republishLive: async (o, p) => {
        runs++;
        if (runs === 1) await gate;
        return republishLive(deps, o, p);
      },
    });
    const first = await requestTakeOff(d, "alice", id);
    expect(first.state).toBe("removing");
    while (runs === 0) await new Promise((r) => setTimeout(r, 1));
    // Three more while the first runs: one more run covers them all.
    for (let i = 0; i < 3; i++) expect((await requestTakeOff(d, "alice", id)).state).toBe("queued");
    release();
    await Promise.all(background);
    await first.done;
    expect(runs).toBe(2);
    // All done: the next one runs again.
    expect((await requestTakeOff(d, "alice", id)).state).toBe("removing");
    await Promise.all(background);
    expect(runs).toBe(3);
  });

  it("when another publish holds the project, runs again after it (and reports when it never could)", async () => {
    const id = await liveSite();
    const outcomes: PublishOutcome[] = [{ ok: false, error: "busy" }];
    let tries = 0;
    const { d, background, reported } = takeOffDeps({ republishLive: async (o, p) => (tries++, outcomes.shift() ?? republishLive(deps, o, p)) });
    const r = await requestTakeOff(d, "alice", id);
    await Promise.all(background);
    expect(await r.done).toBe("done");
    expect(tries).toBe(2);
    const stuck = takeOffDeps({ republishLive: async () => ({ ok: false, error: "busy" }) });
    const s = await requestTakeOff(stuck.d, "alice", id);
    await Promise.all(stuck.background);
    expect(await s.done).toBe("failed");
    expect(stuck.reported.join()).toContain("busy");
    const refused = takeOffDeps({ republishLive: async () => ({ ok: false, error: "blocked" }) });
    const f = await requestTakeOff(refused.d, "alice", id);
    await Promise.all(refused.background);
    expect(await f.done).toBe("failed");
    expect(refused.reported.join()).toContain("blocked");
    expect(reported).toEqual([]);
  });

  it(`has its own small limit (${TAKE_OFFS_PER_HOUR} an hour per owner), charged to the publish limit too`, async () => {
    const id = await liveSite();
    const limiter = new MemoryRateLimiter();
    const { d, background } = takeOffDeps({ limiter });
    const states: string[] = [];
    for (let i = 0; i < TAKE_OFFS_PER_HOUR + 1; i++) {
      states.push((await requestTakeOff(d, "alice", id)).state);
      await Promise.all(background);
    }
    expect(states.slice(0, TAKE_OFFS_PER_HOUR).every((s) => s === "removing")).toBe(true);
    expect(states.at(-1)).toBe("limited");
    // The owner's publish allowance (the publish route's 20 an hour) was spent too.
    expect((await limiter.hit("publish:o:alice", 20, 3_600_000)).remaining).toBe(20 - TAKE_OFFS_PER_HOUR - 1);
  });

  it("checks what a manual publish checks first: a verified owner, a live site, unique anchors", async () => {
    const id = await liveSite();
    let ran = 0;
    const count = { republishLive: async () => (ran++, { ok: false as const, error: "failed" as const }) };
    expect((await requestTakeOff(takeOffDeps({ ...count, isVerified: async () => false }).d, "alice", id)).state).toBe("unverified");
    expect((await requestTakeOff(takeOffDeps({ ...count, live: async () => null }).d, "alice", id)).state).toBe("not_live");
    const clash = await requestTakeOff(takeOffDeps({ ...count, live: async () => ({ publishedAt: null, siteJson: siteJson("x", [{ type: "testimonials", id: "reviews", heading: { en: "y" }, items: [] }]) }) }).d, "alice", id);
    expect(clash).toMatchObject({ state: "anchors", where: { page: "/", section: "reviews" } });
    expect(ran).toBe(0);
  });
});
