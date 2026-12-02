import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

const SECRET = "e2e-telegram-secret-0123456789";

test("an admin links their Telegram for admin alerts and hears about new feedback", async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  await signIn(page, { contact: `admin-e2e-tg-${info.project.name}@example.com` });
  await page.goto("/en/admin?tab=settings");
  const card = page.getByRole("region", { name: "Admin alerts on Telegram" });
  await expect(card.getByText("Off.")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);

  // The owners' deep-link flow, with a code marked admin; Telegram's side is simulated.
  const popup = page.context().waitForEvent("page").catch(() => null);
  await card.getByRole("button", { name: "Connect my Telegram" }).click();
  await popup;
  const href = await card.getByRole("link", { name: "Open Telegram" }).getAttribute("href");
  expect(href).toMatch(/^https:\/\/t\.me\/gojoline_bot\?start=/);
  const chatId = Date.now() * 10 + (info.project.name === "mobile" ? 3 : 4);
  const res = await page.request.post("/api/telegram/webhook", {
    headers: { "x-telegram-bot-api-secret-token": SECRET },
    data: { update_id: Date.now(), message: { chat: { id: chatId, type: "private" }, from: { username: "boss" }, text: `/start ${new URL(href!).searchParams.get("start")}` } },
  });
  expect(res.status()).toBe(200);
  await expect(card.getByText("On: alerts go to your Telegram (@boss).")).toBeVisible({ timeout: 10_000 });
  const sent = async () => ((await (await page.request.get(`/api/test/telegram?chatId=${chatId}`)).json()) as { sent: string[] }).sent;
  // Other tests may send feedback at the same time, so look for ours among the messages.
  expect((await sent()).some((h) => h.includes("Connected for admin alerts"))).toBe(true);

  // An owner sends feedback: the admin's chat gets a short alert, without the owner's words.
  const ownerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  await signIn(owner);
  const words = `secret words ${Date.now()}`;
  const fb = await owner.request.post("/api/feedback", { headers: { Origin: new URL(owner.url()).origin }, multipart: { type: "idea", message: words, rating: "5", page: "/en/build", locale: "en" } });
  expect(fb.status()).toBe(201);
  await expect.poll(async () => (await sent()).some((h) => h.includes("New feedback: an idea (5/5)."))).toBe(true);
  expect((await sent()).join("\n")).not.toContain(words);
  await ownerCtx.close();

  // Turned off: the chat stays linked, nothing more is sent.
  await card.getByRole("button", { name: "Turn off" }).click();
  await expect(card.getByText("Your Telegram (@boss) is connected; admin alerts are off.")).toBeVisible();
  await expect(card.getByRole("button", { name: "Turn on" })).toBeVisible();
});

test("the admin Telegram route answers non-admins as if it didn't exist", async ({ page }) => {
  await signIn(page);
  expect((await page.request.get("/api/admin/telegram")).status()).toBe(404);
});
