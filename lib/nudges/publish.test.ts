import { describe, expect, it } from "vitest";
import { MemoryEmailSender } from "@/lib/providers/notify/email";
import { MemoryNudgeStore, publishEmail, sendPublishNudges, type PublishNudge } from "./publish";

const owner: PublishNudge = { userId: "u1", email: "hana@example.com", name: "Hana Bekele", projectId: "p1", siteName: "Selam Coffee", locale: "am" };

describe("publish reminders", () => {
  it("sends each owner one reminder, ever", async () => {
    const store = new MemoryNudgeStore([owner]);
    const email = new MemoryEmailSender();
    const deps = { store, email, appUrl: "https://gojoline.afridea.et/" };
    expect(await sendPublishNudges(deps)).toBe(1);
    expect(await sendPublishNudges(deps)).toBe(0);
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]!.to).toBe("hana@example.com");
    expect(email.sent[0]!.text).toContain("https://gojoline.afridea.et/am/build/p1");
  });

  it("tries again tomorrow when sending fails", async () => {
    const store = new MemoryNudgeStore([owner]);
    const failing = { send: async () => { throw new Error("resend down"); } };
    expect(await sendPublishNudges({ store, email: failing, appUrl: "https://x" })).toBe(0);
    expect(store.sent.size).toBe(0);
  });

  it("does nothing without an email service", async () => {
    expect(await sendPublishNudges({ store: new MemoryNudgeStore([owner]), email: null, appUrl: "https://x" })).toBe(0);
  });

  it("writes a short bilingual email that names the site and the owner", () => {
    const m = publishEmail(owner, "https://gojoline.afridea.et");
    expect(m.subject).toContain("ready to go live");
    expect(m.text).toContain("Hello Hana,");
    expect(m.text).toContain("“Selam Coffee” is built but not published yet.");
    expect(m.text).toContain("«Selam Coffee» ተሠርቷል");
    expect(m.html).not.toContain("<script");
  });
});

describe("who gets a publish reminder (database)", () => {
  it("picks verified owners with a recent, quiet, never-published site; once each", async () => {
    const { testDb, makeUser } = await import("@/test/db");
    const schema = await import("@/lib/db/schema");
    const { DbNudgeStore } = await import("./publish");
    const { DbProjectStore } = await import("@/lib/projects/db-store");
    const { DbSiteStore } = await import("@/lib/sites/db-store");
    const { eq } = await import("drizzle-orm");
    const db = await testDb();
    const projects = new DbProjectStore(db);
    const now = new Date();
    const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
    const owner = async (id: string, opts: { verified?: boolean; email?: string } = {}) => {
      await makeUser(db, id);
      await db.update(schema.user).set({ emailVerified: opts.verified ?? true, ...(opts.email ? { email: opts.email } : {}) }).where(eq(schema.user.id, id));
    };
    const built = async (id: string, name: string, lastChange: Date) => {
      const p = await projects.createProject(id, { name, locale: "am" });
      const v = await projects.addVersion(id, { projectId: p.id, summary: "s", files: {} });
      await db.update(schema.projectVersions).set({ createdAt: lastChange }).where(eq(schema.projectVersions.id, v.id));
      return p;
    };
    await owner("ready");
    const older = await built("ready", "Old idea", ago(5));
    const newest = await built("ready", "Selam Coffee", ago(2));
    await owner("busy"); // still working on it today
    await built("busy", "Busy", ago(0.2));
    await owner("stale"); // gave up long ago
    await built("stale", "Stale", ago(30));
    await owner("unverified", { verified: false });
    await built("unverified", "U", ago(2));
    await owner("phone", { email: "251911@phone.gojoline.invalid" });
    await built("phone", "P", ago(2));
    await owner("published");
    const pub = await built("published", "Live", ago(2));
    const sites = new DbSiteStore(db);
    await sites.reserve("published", pub.id, "live", "memory");
    await sites.savePublished("published", { projectId: pub.id, slug: "live", provider: "memory", providerProjectId: "p", url: "https://live.example", publishedVersion: 1, lastDeploymentId: "d", publishedAt: now });

    const store = new DbNudgeStore(db);
    const due = await store.publishCandidates(now, 50);
    expect(due).toEqual([{ userId: "ready", email: "ready@example.com", name: "ready", projectId: newest.id, siteName: "Selam Coffee", locale: "am" }]);
    expect(older.id).not.toBe(newest.id);
    expect(await store.claim("ready", "publish")).toBe(true);
    expect(await store.claim("ready", "publish")).toBe(false);
    expect(await store.publishCandidates(now, 50)).toEqual([]);
    await store.release("ready", "publish");
    expect(await store.publishCandidates(now, 50)).toHaveLength(1);
  });
});
