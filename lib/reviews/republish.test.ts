import { beforeEach, describe, expect, it } from "vitest";
import { MemoryLock } from "@/lib/lock";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemoryPublishProvider } from "@/lib/providers/publish/memory";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import type { SandboxProvider } from "@/lib/providers/sandbox/types";
import { publishSite, republishLive, type PublishDeps, type PublishOutcome } from "@/lib/publish/service";
import { MemorySiteStore } from "@/lib/sites/memory-store";
import { bakedReviews } from "@/templates/site/src/lib/reviews";
import { bakeReviews } from "./bake";
import { MemoryReviewStore } from "./memory-store";
import { ownerAct } from "./owner-act";
import { takeOffSite, TRIES } from "./republish";

const alice = { id: "alice", verified: true };
const siteJson = (heading: string) => JSON.stringify({ name: { en: "Selam" }, pages: [{ path: "/", sections: [{ type: "reviews", heading: { en: heading } }] }] });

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

const takeOff = (sleeps: number[] = []) => ({
  isLive: async (o: string, p: string) => (await sites.getByProject(o, p))?.status === "published",
  republishLive: (o: string, p: string) => republishLive(deps, o, p),
  sleep: async (ms: number) => void sleeps.push(ms),
});

describe("taking an approved review off the live site", () => {
  it("publishes the live version again (not the newer draft) without the review, through ownerAct", async () => {
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    await projects.addVersion("alice", { projectId: p.id, summary: "v1", files: { "src/site.json": siteJson("Live heading") } });
    const r = await reviews.submit({ projectId: p.id, name: "Abebe", initialsOnly: false, rating: 5, text: "Rude words", lang: "en", contact: null, senderHash: "x", senderDay: "2026-12-01" });
    await reviews.act("alice", p.id, r.ok ? r.review.seq : 0, "approve");
    expect((await publishSite(deps, alice, p.id, "selam")).ok).toBe(true);
    expect(bakedReviews(envs[0]!.VITE_REVIEWS).items).toHaveLength(1);
    // An unpublished draft must not go live with it.
    await projects.addVersion("alice", { projectId: p.id, summary: "v2", files: { "src/site.json": siteJson("Draft heading") } });
    const res = await ownerAct({ store: reviews, checkText: async () => ({ ok: true }), takeOff: (o, id) => takeOffSite(takeOff(), o, id) }, "alice", p.id, 1, { action: "hide" });
    expect(res.body.site).toBe("done");
    expect(envs[1]!.VITE_REVIEWS).toBeUndefined();
    expect(built.at(-1)).toContain("Live heading");
  });

  it("does nothing for a site that isn't live", async () => {
    const p = await projects.createProject("alice", { name: "Selam", locale: "en" });
    let asked = 0;
    expect(await takeOffSite({ isLive: async () => false, republishLive: async () => (asked++, { ok: false, error: "failed" }) }, "alice", p.id)).toBe("not_live");
    expect(asked).toBe(0);
  });

  it("waits and tries again while another publish holds the project; says when it couldn't", async () => {
    const sleeps: number[] = [];
    const outcomes: PublishOutcome[] = [{ ok: false, error: "busy" }, { ok: true, site: {} as never }];
    let published = "";
    expect(await takeOffSite({ isLive: async () => true, republishLive: async () => outcomes.shift()!, sleep: async (ms) => void sleeps.push(ms), published: (id) => (published = id) }, "alice", "p1")).toBe("done");
    expect(sleeps).toHaveLength(1);
    expect(published).toBe("p1");
    let tries = 0;
    expect(await takeOffSite({ isLive: async () => true, republishLive: async () => (tries++, { ok: false, error: "busy" }), sleep: async () => undefined }, "alice", "p1")).toBe("failed");
    expect(tries).toBe(TRIES);
    expect(await takeOffSite({ isLive: async () => true, republishLive: async () => ({ ok: false, error: "blocked" }) }, "alice", "p1")).toBe("failed");
    expect(await takeOffSite({ isLive: async () => true, republishLive: async () => Promise.reject(new Error("down")) }, "alice", "p1")).toBe("failed");
  });
});
