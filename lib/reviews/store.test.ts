import { describe, expect, it } from "vitest";
import { DbProjectStore } from "@/lib/projects/db-store";
import { makeUser, testDb } from "@/test/db";
import { anonymiseOldReviews, REVIEW_RETENTION_DAYS } from "./alerts";
import { bakeReviews } from "./bake";
import { DbReviewStore } from "./db-store";
import { MemoryReviewStore } from "./memory-store";
import { formatReviewNumber, parseReviewNumber, reviewActions } from "./status";
import type { ReviewStore, SubmitReview } from "./types";

const DAY = 86_400_000;

function input(projectId: string, over: Partial<SubmitReview> = {}): SubmitReview {
  return { projectId, name: "Abebe Kebede", initialsOnly: false, rating: 5, text: "Great coffee.", lang: "en", contact: "0911223344", senderHash: "sender-a", senderDay: "2026-12-01", ...over };
}

/** Both stores, each with alice's and bob's sites. */
async function stores(): Promise<{ name: string; store: ReviewStore; alice: string; bob: string; age: (seq: number, projectId: string, at: Date) => Promise<void>; raw: (sql: string) => Promise<unknown[]>; drop?: (projectId: string) => Promise<void> }[]> {
  const db = await testDb();
  await makeUser(db, "alice");
  await makeUser(db, "bob");
  const projects = new DbProjectStore(db);
  const alice = (await projects.createProject("alice", { name: "Selam", locale: "en" })).id;
  const bob = (await projects.createProject("bob", { name: "Bob's", locale: "en" })).id;
  const owners = new Map([
    [alice, "alice"],
    [bob, "bob"],
  ]);
  const memory = new MemoryReviewStore(async (id) => owners.get(id) ?? null);
  const { sql } = await import("drizzle-orm");
  const rows = (r: unknown) => (Array.isArray(r) ? r : ((r as { rows?: unknown[] }).rows ?? []));
  return [
    {
      name: "db",
      store: new DbReviewStore(db),
      alice,
      bob,
      age: async (seq, projectId, at) => void (await db.execute(sql`update reviews set created_at = ${at.toISOString()} where project_id = ${projectId} and seq = ${seq}`)),
      raw: async (q) => rows(await db.execute(sql.raw(q))),
      drop: async (projectId) => void (await db.execute(sql`delete from projects where id = ${projectId}`)),
    },
    { name: "memory", store: memory, alice, bob, age: async (seq, projectId, at) => memory.age(seq, projectId, at), raw: async () => [] },
  ];
}

describe("review numbers and statuses", () => {
  it("read and write R-12", () => {
    expect(formatReviewNumber(12)).toBe("R-12");
    expect(parseReviewNumber("R-12")).toBe(12);
    expect(parseReviewNumber("r12")).toBe(12);
    expect(parseReviewNumber(" R 7 ")).toBe(7);
    expect(parseReviewNumber("B-12")).toBeNull();
    expect(parseReviewNumber("R-0")).toBeNull();
    expect(parseReviewNumber(12)).toBeNull();
  });

  it("pending → approved / hidden / deleted; hidden can be approved again; deleted is final", () => {
    expect(reviewActions("pending")).toEqual(["approve", "hide", "delete"]);
    expect(reviewActions("approved")).toEqual(["hide", "delete"]);
    expect(reviewActions("hidden")).toEqual(["approve", "delete"]);
    expect(reviewActions("deleted")).toEqual([]);
  });
});

describe("review stores", () => {
  it("number each site's reviews 1, 2, 3 … even when they arrive at once", async () => {
    for (const { name, store, alice, bob } of await stores()) {
      const sent = await Promise.all(Array.from({ length: 20 }, (_, i) => store.submit(input(alice, { senderHash: `s${i}` }))));
      const seqs = sent.map((r) => (r.ok ? r.review.seq : 0)).sort((a, b) => a - b);
      expect(seqs, name).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
      const other = await store.submit(input(bob));
      expect(other.ok && other.review.number, name).toBe("R-1");
    }
  }, 60_000);

  it("keep at most one pending review per sender per site per day, even when sent at once", async () => {
    for (const { name, store, alice, bob } of await stores()) {
      const at = await Promise.all(Array.from({ length: 5 }, () => store.submit(input(alice))));
      expect(at.filter((r) => r.ok).length, name).toBe(1);
      expect(at.filter((r) => !r.ok && r.reason === "pending").length, name).toBe(4);
      // Another site, another day, or once it is approved: fine.
      expect((await store.submit(input(bob))).ok, name).toBe(true);
      expect((await store.submit(input(alice, { senderDay: "2026-12-02" }))).ok, name).toBe(true);
      const first = (await store.list("alice", alice)).find((r) => r.status === "pending")!;
      await store.act("alice", alice, first.seq, "approve");
      await store.act("alice", alice, (await store.list("alice", alice, { statuses: ["pending"] }))[0]!.seq, "approve");
      expect((await store.submit(input(alice))).ok, name).toBe(true);
    }
  }, 60_000);

  it("are scoped to the owner: another owner sees, finds and changes nothing", async () => {
    for (const { name, store, alice } of await stores()) {
      await store.submit(input(alice));
      expect(await store.list("bob", alice), name).toEqual([]);
      expect(await store.get("bob", alice, 1), name).toBeNull();
      expect(await store.act("bob", alice, 1, "approve"), name).toEqual({ ok: false, error: "not_found" });
      expect(await store.setReply("bob", alice, 1, "Hi"), name).toEqual({ ok: false, error: "not_found" });
      expect(await store.findProjects("bob", 1), name).toEqual([]);
      expect(await store.pending("bob", alice), name).toBe(0);
      expect((await store.approved("bob", alice, 30)).count, name).toBe(0);
      expect((await store.get("alice", alice, 1))?.status, name).toBe("pending");
      expect(await store.findProjects("alice", 1), name).toEqual([alice]);
      expect(await store.pending("alice", alice), name).toBe(1);
    }
  }, 30_000);

  it("approve, hide, approve again, reply, delete (which clears the words, the contact and the reply)", async () => {
    for (const { name, store, alice } of await stores()) {
      await store.submit(input(alice));
      const approved = await store.act("alice", alice, 1, "approve");
      expect(approved.ok && approved.review, name).toMatchObject({ status: "approved", approvedAt: expect.any(Date) });
      expect(await store.act("alice", alice, 1, "approve"), name).toEqual({ ok: false, error: "wrong_status", status: "approved" });
      expect((await store.act("alice", alice, 1, "hide")).ok, name).toBe(true);
      expect((await store.act("alice", alice, 1, "approve")).ok, name).toBe(true);
      const replied = await store.setReply("alice", alice, 1, "Thank you!");
      expect(replied.ok && replied.review.reply, name).toBe("Thank you!");
      const cleared = await store.setReply("alice", alice, 1, null);
      expect(cleared.ok && cleared.review.reply, name).toBeNull();
      await store.setReply("alice", alice, 1, "Thanks");
      const deleted = await store.act("alice", alice, 1, "delete");
      expect(deleted.ok && deleted.review, name).toMatchObject({ status: "deleted", name: null, text: null, contact: null, reply: null });
      expect(await store.act("alice", alice, 1, "approve"), name).toEqual({ ok: false, error: "wrong_status", status: "deleted" });
      expect(await store.setReply("alice", alice, 1, "x"), name).toEqual({ ok: false, error: "wrong_status", status: "deleted" });
      // Deleted ones leave the owner's lists and the bot's lookups.
      expect(await store.list("alice", alice), name).toEqual([]);
      expect(await store.findProjects("alice", 1), name).toEqual([]);
    }
  }, 30_000);

  it("list waiting ones first, then newest; by status when asked", async () => {
    for (const { name, store, alice } of await stores()) {
      for (let i = 0; i < 4; i++) await store.submit(input(alice, { senderHash: `s${i}` }));
      await store.act("alice", alice, 2, "approve");
      await store.act("alice", alice, 3, "hide");
      expect((await store.list("alice", alice)).map((r) => r.number), name).toEqual(["R-4", "R-1", "R-3", "R-2"]);
      expect((await store.list("alice", alice, { statuses: ["hidden"] })).map((r) => r.number), name).toEqual(["R-3"]);
      expect((await store.list("alice", alice, { limit: 2, offset: 1 })).map((r) => r.number), name).toEqual(["R-1", "R-3"]);
    }
  }, 30_000);

  it("tell a public send, before any allowance is spent, whether the sender has one waiting today and how many wait", async () => {
    for (const { name, store, alice, bob } of await stores()) {
      for (let i = 0; i < 4; i++) await store.submit(input(alice, { senderHash: `s${i}` }));
      await store.act("alice", alice, 4, "approve");
      expect(await store.senderCheck(alice, "s0", "2026-12-01", 51), name).toEqual({ pendingToday: true, waiting: 3 });
      expect(await store.senderCheck(alice, "s3", "2026-12-01", 51), name).toEqual({ pendingToday: false, waiting: 3 });
      expect(await store.senderCheck(alice, "s0", "2026-12-02", 2), name).toEqual({ pendingToday: false, waiting: 2 });
      expect(await store.senderCheck(bob, "s0", "2026-12-01", 51), name).toEqual({ pendingToday: false, waiting: 0 });
    }
  }, 30_000);

  it("give a publish only approved reviews (newest first, capped), their count, and the mean of approved and hidden ratings", async () => {
    for (const { name, store, alice, age } of await stores()) {
      for (let i = 0; i < 6; i++) await store.submit(input(alice, { senderHash: `s${i}`, rating: i < 4 ? 4 + (i % 2) : i === 4 ? 1 : null, text: `Review ${i}` }));
      for (const seq of [1, 2, 3, 4, 5]) await store.act("alice", alice, seq, "approve");
      // R-6 stays pending; R-5 hidden after approval.
      await store.act("alice", alice, 5, "hide");
      for (const seq of [1, 2, 3, 4]) await age(seq, alice, new Date(Date.UTC(2026, 10, seq)));
      const a = await store.approved("alice", alice, 3);
      expect(a.items.map((i) => i.text), name).toEqual(["Review 3", "Review 2", "Review 1"]);
      expect(a.count, name).toBe(4);
      // The hidden R-5's 1 star stays in the average: 4, 5, 4, 5, 1.
      expect(a.rated, name).toBe(5);
      expect(a.mean, name).toBeCloseTo(3.8);
      expect(a.items[0], name).not.toHaveProperty("contact");
    }
  }, 30_000);

  it("clear contacts and sender hashes after 180 days (reviews themselves stay)", async () => {
    for (const { name, store, alice, age, raw } of await stores()) {
      await store.submit(input(alice));
      await store.submit(input(alice, { senderHash: "other" }));
      await age(1, alice, new Date(Date.now() - (REVIEW_RETENTION_DAYS + 1) * DAY));
      expect(await anonymiseOldReviews(store, Date.now()), name).toBe(1);
      const old = await store.get("alice", alice, 1);
      expect(old, name).toMatchObject({ contact: null, text: "Great coffee.", name: "Abebe Kebede", anonymisedAt: expect.any(Date) });
      expect((await store.get("alice", alice, 2))?.contact, name).toBe("0911223344");
      if (name === "db") expect(await raw("select seq, sender_hash from reviews order by seq"), name).toEqual([{ seq: 1, sender_hash: null }, { seq: 2, sender_hash: "other" }]);
      expect(await anonymiseOldReviews(store, Date.now()), name).toBe(0);
    }
  }, 30_000);

  it("go with their project when it is deleted", async () => {
    const [db] = await stores();
    await db!.store.submit(input(db!.alice));
    await db!.drop!(db!.alice);
    expect(await db!.raw("select count(*)::int as n from reviews"), "db").toEqual([{ n: 0 }]);
    expect(await db!.raw("select count(*)::int as n from review_counters"), "db").toEqual([{ n: 0 }]);
  }, 30_000);
});

describe("baking", () => {
  it("bakes approved reviews only: initials when asked, the Addis date, an average only from 3 rated ones, never a contact", async () => {
    const owners = new Map([["p1", "alice"]]);
    let now = Date.UTC(2026, 10, 30, 22, 30);
    const store = new MemoryReviewStore(async (id) => owners.get(id) ?? null, () => now);
    await store.submit(input("p1", { name: "Abebe Kebede", initialsOnly: true, senderHash: "a", text: "Late night coffee </script>" }));
    now += 1000;
    await store.submit(input("p1", { name: "Hana", rating: 3, senderHash: "b", contact: "hana@example.com" }));
    await store.submit(input("p1", { name: "Pending", senderHash: "c" }));
    await store.submit(input("p1", { name: "Hidden", rating: 1, senderHash: "d" }));
    await store.act("alice", "p1", 1, "approve");
    await store.act("alice", "p1", 2, "approve");
    await store.act("alice", "p1", 4, "hide");
    await store.setReply("alice", "p1", 2, "Thank you, Hana");
    let shown = await bakeReviews(store, "alice", "p1");
    const dates = { en: "1 December 2026", am: "ኅዳር 22 ቀን 2019 ዓ.ም." };
    expect(shown).toEqual({
      items: [
        { name: "Hana", rating: 3, text: "Great coffee.", date: "2026-12-01", dates, lang: "en", reply: "Thank you, Hana" },
        // 22:30 UTC on 30 November is 1:30 on 1 December in Addis Ababa (shown in each language, the Ethiopian calendar in Amharic).
        { name: "A. K.", rating: 5, text: "Late night coffee </script>", date: "2026-12-01", dates, lang: "en" },
      ],
      count: 2,
      // The hidden review's 1 star counts (hiding can't lift the average): 5, 3 and 1.
      rated: 3,
      average: 3,
    });
    expect(JSON.stringify(shown)).not.toContain("hana@example.com");
    await store.act("alice", "p1", 3, "approve");
    shown = await bakeReviews(store, "alice", "p1");
    expect([shown.rated, shown.average]).toEqual([4, 3.5]);
    expect(shown.items.map((i) => i.name)).not.toContain("Hidden");
    // Another owner bakes nothing of this site.
    expect((await bakeReviews(store, "bob", "p1")).items).toEqual([]);
  });

  it("caps what is baked at the newest 30", async () => {
    const store = new MemoryReviewStore(async () => "alice");
    for (let i = 0; i < 35; i++) {
      await store.submit(input("p1", { senderHash: `s${i}`, text: `Review ${i}` }));
      await store.act("alice", "p1", i + 1, "approve");
      store.age(i + 1, "p1", new Date(Date.UTC(2026, 0, 1) + i * DAY));
    }
    const shown = await bakeReviews(store, "alice", "p1");
    expect(shown.items).toHaveLength(30);
    expect(shown.items[0]!.text).toBe("Review 34");
    expect(shown.count).toBe(35);
  });
});
