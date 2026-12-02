import { beforeEach, describe, expect, it } from "vitest";
import { noticeNewPayment } from "@/lib/billing/notify";
import { MemoryBillingStore } from "@/lib/billing/store";
import { noticeReviewWaiting } from "@/lib/custom-section/review-notify";
import type { CustomReview } from "@/lib/custom-section/review";
import { MemoryEmailSender } from "@/lib/providers/notify/email";
import { MemoryTelegramClient } from "@/lib/telegram/client";
import { DbTelegramStore, MemoryTelegramStore, type TelegramStore } from "@/lib/telegram/store";
import { makeUser, testDb } from "@/test/db";
import { adminCheck } from "./admin-lookup";
import { alertAdmins, feedbackAlert, type AdminTelegramDeps } from "./telegram-alerts";

const APP = "https://gojoline.afridea.et";
let store: MemoryTelegramStore;
let client: MemoryTelegramClient;
let admins: Set<string>;
let deps: AdminTelegramDeps;

beforeEach(async () => {
  store = new MemoryTelegramStore();
  client = new MemoryTelegramClient();
  admins = new Set(["boss", "ops"]);
  deps = { store, client, isAdmin: async (id) => admins.has(id) };
  // boss linked for admin alerts (English), ops in Amharic, owner only as an owner.
  await store.link({ userId: "boss", chatId: "1", username: "boss", locale: "en", adminAlerts: true });
  await store.link({ userId: "ops", chatId: "2", username: null, locale: "am", adminAlerts: true });
  await store.link({ userId: "owner", chatId: "3", username: null, locale: "en" });
});

describe("alertAdmins", () => {
  it("tells every admin chat in its language, escaped, and nobody else", async () => {
    expect(await alertAdmins(deps, { en: "Payment <b>to</b> check & more", am: "ክፍያ", appUrl: APP, path: "/admin?tab=payments" })).toBe(2);
    // Each admin's link opens the admin page in their own language.
    expect(client.sent).toEqual([
      { chatId: "1", html: `Payment &lt;b&gt;to&lt;/b&gt; check &amp; more\n${APP}/en/admin?tab=payments` },
      { chatId: "2", html: `ክፍያ\n${APP}/am/admin?tab=payments` },
    ]);
  });

  it("skips a chat whose account is no longer on the admin list, and turned-off chats", async () => {
    admins.delete("ops");
    await store.setAdminAlerts("boss", false);
    expect(await alertAdmins(deps, feedbackAlert(APP, { type: "idea", rating: 5 }))).toBe(0);
    expect(client.sent).toEqual([]);
    expect(await alertAdmins(null, feedbackAlert(APP, { type: "idea", rating: null }))).toBe(0);
  });

  it("words feedback by kind and rating only", () => {
    expect(feedbackAlert(APP, { type: "problem", rating: 2 })).toEqual({ en: "New feedback: a problem (2/5).", am: "አዲስ አስተያየት፦ ችግር (2/5)።", appUrl: APP, path: "/admin?tab=feedback" });
  });

  it("payments and special sections reach admin chats as well as the admin emails", async () => {
    const email = new MemoryEmailSender();
    const billing = new MemoryBillingStore();
    const p = (await billing.createPayment({ userId: "u", product: "topup", amountMinor: 24_900, method: "cbe", reference: "FT123", receipt: null }))!;
    await noticeNewPayment({ email, appUrl: APP, adminEmails: ["boss@example.com"], store: billing, adminTelegram: deps }, p);
    expect(email.sent).toHaveLength(1);
    expect(client.sent.map((m) => m.chatId)).toEqual(["1", "2"]);
    expect(client.sent[0]!.html).toContain("FT123");
    // The Amharic alert names the method and reference too.
    expect(client.sent[1]!.html).toContain("cbe FT123");
    // Without an email sender, admins still hear on Telegram.
    await noticeReviewWaiting({ email: null, appUrl: APP, adminEmails: [], adminTelegram: deps }, { slug: "selam" } as CustomReview);
    expect(client.sent.at(-2)!.html).toContain("A special section on selam is waiting for a check.");
    expect(client.sent.at(-1)!.html).toContain(`${APP}/am/admin?tab=special`);
  });
});

describe("linking an admin's chat", () => {
  async function check(s: TelegramStore) {
    const code = await s.createLinkCode("boss2", "en", { admin: true });
    expect(await s.consumeLinkCode(code)).toEqual({ userId: "boss2", locale: "en", admin: true });
    await s.link({ userId: "boss2", chatId: "10", username: null, locale: "en", adminAlerts: true });
    // A plain relink (the owner flow) keeps the admin's choice.
    await s.link({ userId: "boss2", chatId: "10", username: "b", locale: "en" });
    expect((await s.adminChats()).map((c) => c.userId)).toContain("boss2");
    // An ordinary relink to another chat does not carry the alerts along.
    await s.link({ userId: "boss2", chatId: "11", username: "b", locale: "en" });
    expect((await s.adminChats()).map((c) => c.userId)).not.toContain("boss2");
    expect(await s.setAdminAlerts("boss2", true)).toBe(true);
    expect((await s.adminChats()).find((c) => c.userId === "boss2")?.chatId).toBe("11");
    expect(await s.setAdminAlerts("boss2", false)).toBe(true);
    expect((await s.adminChats()).map((c) => c.userId)).not.toContain("boss2");
    expect(await s.setAdminAlerts("nobody", true)).toBe(false);
    const plain = await s.createLinkCode("boss2", "am");
    expect((await s.consumeLinkCode(plain))?.admin).toBe(false);
  }
  it("in memory", () => check(new MemoryTelegramStore()));
  it("in Postgres", async () => {
    const db = await testDb();
    await makeUser(db, "boss2");
    await check(new DbTelegramStore(db));
  }, 30_000);

  it("checks the admin list against the stored account", async () => {
    const db = await testDb();
    await makeUser(db, "boss2");
    const env = { ADMIN_EMAILS: "boss2@example.com" } as unknown as NodeJS.ProcessEnv;
    // makeUser leaves the email unverified: not an admin until it is.
    expect(await adminCheck(db, () => [], env)("boss2")).toBe(false);
    const memory = () => [{ id: "m", email: "boss2@example.com", emailVerified: true }];
    expect(await adminCheck(null, memory, env)("m")).toBe(true);
    expect(await adminCheck(null, memory, {} as NodeJS.ProcessEnv)("m")).toBe(false);
    expect(await adminCheck(null, memory, env)("someone")).toBe(false);
  }, 30_000);
});
