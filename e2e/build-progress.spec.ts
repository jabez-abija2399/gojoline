import { expect, test, type Page } from "@playwright/test";
import { buildFirst, signIn } from "./helpers";

// "You can close this page" under the build progress, and the Telegram message when the owner did (2026-12-10).
const SECRET = "e2e-telegram-secret-0123456789";
// The app's service worker would answer requests before page.route could hold them back.
test.use({ serviceWorkers: "block" });

async function connectTelegram(page: Page, chatId: number) {
  await page.getByRole("button", { name: "Connect Telegram" }).click();
  const href = await page.getByRole("link", { name: "Open Telegram" }).getAttribute("href");
  const code = new URL(href!).searchParams.get("start")!;
  const res = await page.request.post("/api/telegram/webhook", {
    headers: { "x-telegram-bot-api-secret-token": SECRET },
    data: { update_id: Date.now(), message: { chat: { id: chatId, type: "private" }, from: { username: "abebe" }, text: `/start ${code}` } },
  });
  expect(res.status()).toBe(200);
  await expect(page.getByText("Connected to Telegram (@abebe).")).toBeVisible({ timeout: 10_000 });
}

/**
 * Holds change requests until the test lets them through, so the progress card stays up past the
 * slow-step mark (15 s) whatever the machine's speed. Returns the function that lets them through.
 */
async function holdChanges(page: Page) {
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  await page.unroute("**/api/projects/*/messages");
  await page.route("**/api/projects/*/messages", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await gate;
    await route.continue();
  });
  return open;
}

test("the progress card says the page can be closed; with Telegram alerts, the bot says when it's ready", async ({ page }, info) => {
  test.setTimeout(180_000);
  await signIn(page);
  expect((await page.request.post("/api/test/credits", { data: { left: 20, plan: "free" } })).status()).toBe(200);
  await page.getByRole("button", { name: "Start a new site" }).click();
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill("Bole Buna");
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();
  const projectId = page.url().split("/").pop()!;

  // Free plan: the plain note, no promise of a Telegram message.
  let release = await holdChanges(page);
  await chat.fill("Make the title bigger");
  await chat.press("Enter");
  // The chat's progress card (the one with the step list; the preview has its own on wide screens).
  const card = page.getByRole("group", { name: "Building your site" }).filter({ has: page.getByRole("list") });
  const plain = "You can close this page. Your change keeps going, and you'll see how it went when you come back.";
  // Quick changes stay quiet: the note comes only once a step runs long.
  await expect(card).toBeVisible();
  await expect(card.getByText(plain, { exact: true })).toHaveCount(0);
  await expect(card.getByText(plain, { exact: true })).toBeVisible({ timeout: 20_000 });
  // Screen readers hear it once, with the "still working" line.
  await expect(card.getByRole("status")).toContainText(plain);
  release();
  await expect(page.getByText("Saved as version 2").first()).toBeVisible();

  // Starter with Telegram connected: the card promises the message.
  expect((await page.request.post("/api/test/credits", { data: { left: 20, plan: "starter" } })).status()).toBe(200);
  const chatId = Date.now() * 10 + (info.project.name === "mobile" ? 3 : 4);
  await page.goto(`/en/dashboard/${projectId}?tab=settings`);
  await connectTelegram(page, chatId);
  await page.goto(`/en/build/${projectId}`);
  release = await holdChanges(page);
  await expect(async () => {
    await chat.fill("");
    await chat.fill("Make the buttons round");
    await chat.press("Enter");
    await expect(card).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await expect(card.getByText("You can close this page. I'll tell you on Telegram when it's done.", { exact: true })).toBeVisible({ timeout: 20_000 });
  release();
  await expect(page.getByText("Saved as version 3").first()).toBeVisible();
  const sent = async () => ((await (await page.request.get(`/api/test/telegram?chatId=${chatId}`)).json()) as { sent: string[] }).sent;
  // The owner stayed: nothing is sent.
  expect((await sent()).filter((h) => h.startsWith("Ready:"))).toEqual([]);

  // The owner leaves mid-change (the connection closes after the first progress line): the change
  // still finishes, and the bot says so with a link back.
  // (The demo AI takes 6 s for "take your time", so the run is still going when the page goes.)
  await page.unroute("**/api/projects/*/messages");
  await page.evaluate(async (id) => {
    const stop = new AbortController();
    await fetch(`/api/projects/${id}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "Make the footer dark, take your time" }), signal: stop.signal });
    await new Promise((r) => setTimeout(r, 1500));
    stop.abort();
  }, projectId);
  await expect.poll(async () => (await sent()).filter((h) => h.startsWith("Ready:")), { timeout: 60_000 }).toHaveLength(1);
  const ready = (await sent()).find((h) => h.startsWith("Ready:"))!;
  expect(ready).toContain("“Bole Buna”");
  expect(ready).toContain("is saved as version 4");
  expect(ready).toMatch(new RegExp(`/en/build/${projectId}$`));
});
