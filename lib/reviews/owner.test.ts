import { beforeEach, describe, expect, it } from "vitest";
import { MemoryReviewStore } from "./memory-store";
import { firstReviewPage, ownerReviewList, PAGE_SIZE } from "./owner";
import { ownerAct } from "./owner-act";
import type { TakeOffStart } from "./republish";

let store: MemoryReviewStore;
let clean: boolean;
let checked: string[][];
const deps = () => ({ store, checkText: async (texts: string[]) => (checked.push(texts), { ok: clean }) });
const send = (over: Partial<Parameters<MemoryReviewStore["submit"]>[0]> = {}) =>
  store.submit({ projectId: "p1", name: "Abebe Kebede", initialsOnly: true, rating: 5, text: "Great coffee.", lang: "en", contact: "0911223344", senderHash: Math.random().toString(), senderDay: "2026-12-01", ...over });

beforeEach(() => {
  store = new MemoryReviewStore(async (id) => (id === "p1" ? "alice" : null));
  clean = true;
  checked = [];
});

describe("the owner's reviews", () => {
  it("first page only once the site has a review, waiting ones first, with how the site shows the name", async () => {
    expect(await firstReviewPage(store, "alice", "p1")).toBeNull();
    await send();
    await send({ initialsOnly: false, name: "Hana" });
    await store.act("alice", "p1", 2, "approve");
    await send();
    const page = await firstReviewPage(store, "alice", "p1");
    expect(page?.reviews.map((r) => [r.number, r.status])).toEqual([["R-3", "pending"], ["R-1", "pending"], ["R-2", "approved"]]);
    expect(page?.reviews[1]).toMatchObject({ name: "Abebe Kebede", shownName: "A. K.", contact: "0911223344", actions: ["approve", "hide", "delete"] });
    expect((await ownerReviewList(store, "alice", "p1", "approved")).reviews.map((r) => r.number)).toEqual(["R-2"]);
    expect(await firstReviewPage(store, "bob", "p1")).toBeNull();
  });

  it("pages of 25 (waiting ones first), with whether more follow", async () => {
    for (let i = 0; i < 30; i++) await send();
    await store.act("alice", "p1", 3, "approve");
    const first = await ownerReviewList(store, "alice", "p1", "all");
    expect(first.reviews).toHaveLength(PAGE_SIZE);
    expect(first.more).toBe(true);
    expect(first.reviews[0]!.number).toBe("R-30");
    const next = await ownerReviewList(store, "alice", "p1", "all", PAGE_SIZE);
    expect(next.reviews.map((r) => r.number)).toEqual(["R-5", "R-4", "R-2", "R-1", "R-3"]);
    expect(next.more).toBe(false);
  });

  it("approve runs the content checks on the words that go on the site; refused words stay waiting", async () => {
    await send();
    clean = false;
    expect(await ownerAct(deps(), "alice", "p1", 1, { action: "approve" })).toEqual({ status: 422, body: { error: "content" } });
    expect((await store.get("alice", "p1", 1))?.status).toBe("pending");
    clean = true;
    const ok = await ownerAct(deps(), "alice", "p1", 1, { action: "approve" });
    expect(ok.status).toBe(200);
    expect(ok.body.review).toMatchObject({ status: "approved", actions: ["hide", "delete"] });
    expect(checked.at(-1)).toEqual(["Abebe Kebede", "Great coffee.", ""]);
    expect((await ownerAct(deps(), "alice", "p1", 1, { action: "approve" })).status).toBe(409);
  });

  it("replies are checked, capped and can be removed; hide and delete need no check", async () => {
    await send();
    clean = false;
    expect((await ownerAct(deps(), "alice", "p1", 1, { reply: "Bad words" })).status).toBe(422);
    clean = true;
    expect((await ownerAct(deps(), "alice", "p1", 1, { reply: "x".repeat(301) })).status).toBe(400);
    expect((await ownerAct(deps(), "alice", "p1", 1, { reply: "Thank you!" })).body.review).toMatchObject({ reply: "Thank you!" });
    expect((await ownerAct(deps(), "alice", "p1", 1, { reply: "  " })).body.review).toMatchObject({ reply: null });
    checked = [];
    expect((await ownerAct(deps(), "alice", "p1", 1, { action: "hide" })).status).toBe(200);
    expect((await ownerAct(deps(), "alice", "p1", 1, { action: "delete" })).body.review).toMatchObject({ status: "deleted", text: null, contact: null });
    expect(checked).toEqual([]);
    expect((await ownerAct(deps(), "alice", "p1", 1, { action: "hide" })).status).toBe(404);
  });

  it("refuses other owners, bad bodies and unknown numbers", async () => {
    await send();
    expect((await ownerAct(deps(), "bob", "p1", 1, { action: "approve" })).status).toBe(404);
    expect((await ownerAct(deps(), "alice", "p1", 9, { action: "approve" })).status).toBe(404);
    for (const bad of [null, {}, { action: "publish" }, { action: "approve", reply: "x" }, { reply: 5 }]) expect((await ownerAct(deps(), "alice", "p1", 1, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await store.get("alice", "p1", 1))?.status).toBe("pending");
  });

  it("refuses replies written like page markup", async () => {
    await send();
    expect(await ownerAct(deps(), "alice", "p1", 1, { reply: "Thanks itemprop=review" })).toEqual({ status: 422, body: { error: "content" } });
  });
});

describe("taking an approved review off the live site", () => {
  let takeOffs: string[];
  let audits: { action: string; data?: Record<string, unknown> }[];
  const withTakeOff = (start: TakeOffStart = { state: "removing", since: "2026-12-01T09:00:00.000Z" }) => ({
    ...deps(),
    takeOff: async (ownerId: string, projectId: string) => (takeOffs.push(`${ownerId}:${projectId}`), start),
    audit: async (e: { action: string; data?: Record<string, unknown> }) => void audits.push(e),
  });
  beforeEach(() => {
    takeOffs = [];
    audits = [];
  });

  it("hiding or deleting an approved review starts taking it off the live site, and says so (or why not)", async () => {
    await send();
    await send();
    await store.act("alice", "p1", 1, "approve");
    await store.act("alice", "p1", 2, "approve");
    const hidden = await ownerAct(withTakeOff(), "alice", "p1", 1, { action: "hide" });
    expect(hidden.body).toMatchObject({ site: "removing", since: "2026-12-01T09:00:00.000Z" });
    const deleted = await ownerAct(withTakeOff({ state: "anchors", where: { page: "/menu", section: "reviews" } }), "alice", "p1", 2, { action: "delete" });
    expect(deleted.body).toMatchObject({ site: "anchors", where: { page: "/menu", section: "reviews" } });
    expect(takeOffs).toEqual(["alice:p1", "alice:p1"]);
  });

  it("not for reviews that weren't on the site (waiting or hidden), nor for approving", async () => {
    await send();
    await send();
    await store.act("alice", "p1", 2, "approve");
    await store.act("alice", "p1", 2, "hide");
    expect((await ownerAct(withTakeOff(), "alice", "p1", 1, { action: "hide" })).body.site).toBeUndefined();
    expect((await ownerAct(withTakeOff(), "alice", "p1", 2, { action: "delete" })).body.site).toBeUndefined();
    await send();
    expect((await ownerAct(withTakeOff(), "alice", "p1", 3, { action: "approve" })).body.site).toBeUndefined();
    expect(takeOffs).toEqual([]);
  });

  it("every delete is recorded (who, which review, its rating and status), without the words or the contact", async () => {
    await send({ rating: 1 });
    await ownerAct(withTakeOff(), "alice", "p1", 1, { action: "delete" });
    expect(audits).toEqual([{ actorId: "alice", action: "review.deleted", targetType: "project", targetId: "p1", data: { number: "R-1", rating: 1, was: "pending" } }]);
  });
});
