import { expect, test, type Page } from "@playwright/test";
import { buildFirst, expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

// "Not live yet": changes saved after the live version (2026-12-10). Demo AI, e2e host.
const TEXT = {
  en: { start: "Start a new site", chat: "Your message", publishBtn: /^Publish( changes)?$/, now: "Publish now", live: "Your site is live!", close: "Close", saved: (n: number) => `Saved as version ${n}`, behind: /^(Changes not live yet|Not live yet)$/, line: /not on your live site yet/, fromChat: "Publish changes" },
  am: { start: "አዲስ ድረ-ገጽ ይጀምሩ", chat: /መልዕክትዎ/, publishBtn: /^(ያትሙ|ለውጦቹን ያትሙ)$/, now: undefined, live: undefined, close: undefined, saved: (n: number) => `እንደ ስሪት ${n} ተቀምጧል`, behind: /^(ለውጦቹ ገና አልታተሙም|ገና አልታተመም)$/, line: /ይህ ለውጥ ገና አልታተመም/, fromChat: "ለውጦቹን ያትሙ" },
} as const;

async function newSite(page: Page, lang: "en" | "am") {
  await signIn(page, { lang });
  await page.getByRole("button", { name: TEXT[lang].start }).click();
  const chat = page.getByRole("textbox", { name: TEXT[lang].chat });
  await chat.fill("Bole Bakery");
  await chat.press("Enter");
  await buildFirst(page, lang);
  await expect(page.getByText(TEXT[lang].saved(1)).first()).toBeVisible();
  return chat;
}

/** Publishes through the dialog (English page: its button and heading names). */
async function publishEn(page: Page, slug?: string) {
  await page.getByRole("banner").getByRole("button", { name: TEXT.en.publishBtn }).click();
  const dialog = page.getByRole("dialog");
  if (slug) await dialog.getByLabel("Your site's address").fill(slug);
  await dialog.getByRole("button", { name: slug ? "Publish now" : "Publish my latest changes" }).click();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).first().click();
}

test("after publishing, a new change says it isn't live yet until it is published", async ({ page }, info) => {
  const phone = info.project.name === "mobile";
  const chat = await newSite(page, "en");
  const behind = page.getByRole("banner").getByText(TEXT.en.behind).filter({ visible: true });
  const line = page.getByRole("log").getByText(TEXT.en.line);
  // Not published at all: the top bar already says so; nothing about "changes".
  await expect(behind).toHaveCount(0);

  await publishEn(page, `bole-bakery-${Date.now().toString(36)}-${info.project.name}`);
  await expect(behind).toHaveCount(0);
  await expect(line).toHaveCount(0);

  // A change after publishing: the top bar and the newest change say it isn't live yet, and
  // screen readers are told once.
  await chat.fill("Make the title bigger");
  await chat.press("Enter");
  await expect(page.getByText(TEXT.en.saved(2)).first()).toBeVisible();
  await expect(behind).toBeVisible();
  await expect(line).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Changes not live yet" })).toBeAttached();
  // The status still opens the live site.
  await expect(page.getByRole("banner").getByRole("link", { name: /Live at/ })).toHaveAttribute("href", /^https:\/\/bole-bakery-/);
  await expectNoSeriousA11yIssues(page);
  await expectNoHorizontalScroll(page);

  // The version list marks which one is live.
  await page.getByRole("tab", { name: /^Versions/ }).filter({ visible: true }).click();
  const live = page.getByRole("listitem").filter({ hasText: "On your live site" });
  await expect(live).toHaveCount(1);
  await expect(live).toContainText("Version 1");
  if (phone) await page.getByRole("tab", { name: /^Chat/ }).filter({ visible: true }).click();

  // Undo brings back the live version: nothing left to publish.
  await page.getByRole("button", { name: /Undo this change/ }).filter({ visible: true }).click();
  await expect(page.getByText("Brought back version 1").first()).toBeVisible();
  await expect(behind).toHaveCount(0);

  // Another change; "Publish changes" in the chat opens the dialog, and closing it returns there.
  await chat.fill("Make the title bigger");
  await chat.press("Enter");
  await expect(line).toBeVisible();
  const fromChat = page.getByRole("log").getByRole("button", { name: TEXT.en.fromChat });
  await fromChat.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(fromChat).toBeFocused();
  await fromChat.click();
  await dialog.getByRole("button", { name: "Publish my latest changes" }).click();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).first().click();
  await expect(behind).toHaveCount(0);
  await expect(line).toHaveCount(0);
});

test("Amharic at 360 px: the status fits beside Publish", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "The 360 px check.");
  const chat = await newSite(page, "am");
  // Published through the API (same checks), so the Amharic dialog wording isn't needed here.
  const id = page.url().split("/").pop()!;
  const res = await page.request.post(`/api/projects/${id}/publish`, { data: { slug: `bole-am-${Date.now().toString(36)}` }, headers: { origin: String(test.info().project.use.baseURL) } });
  expect(res.ok()).toBe(true);
  await page.reload();
  await expect(chat).toBeVisible();
  await expect(async () => {
    await chat.fill("");
    await chat.fill("ርዕሱን ትልቅ አድርግ");
    await chat.press("Enter");
    await expect(page.getByText(TEXT.am.saved(2)).first()).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  const status = page.getByRole("banner").getByText(TEXT.am.behind).filter({ visible: true });
  await expect(status).toBeVisible();
  await expect(page.getByRole("log").getByText(TEXT.am.line)).toBeVisible();
  const s = (await status.boundingBox())!;
  const b = (await page.getByRole("banner").getByRole("button", { name: TEXT.am.publishBtn }).boundingBox())!;
  expect(s.x + s.width).toBeLessThanOrEqual(b.x);
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);
});
