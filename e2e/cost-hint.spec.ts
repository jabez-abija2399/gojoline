import { expect, test, type Page } from "@playwright/test";
import { buildFirst, expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

// The cost hint under the chat box, before sending (2026-12-09). Demo AI: sizes come from the word list.
async function newSite(page: Page, lang: "en" | "am") {
  await signIn(page, { lang });
  await page.getByRole("button", { name: lang === "en" ? "Start a new site" : "አዲስ ድረ-ገጽ ይጀምሩ" }).click();
  await expect(page).toHaveURL(new RegExp(`/${lang}/build/[0-9a-f-]{36}$`));
  return page.getByRole("textbox", { name: lang === "en" ? "Your message" : /መልዕክትዎ/ });
}

test("the box says what a message will use before it is sent, and Undo says it is free", async ({ page }, info) => {
  const wide = info.project.name === "desktop";
  const chat = await newSite(page, "en");
  const hint = page.locator("#cost-hint");
  // Before typing: a general line for screen readers, which the box points to.
  await expect(chat).toHaveAttribute("aria-describedby", "cost-hint");
  await expect(hint).toHaveText("Most messages use 1 change; bigger ones ask first. Undo is free.");
  await expect(hint).not.toBeInViewport();

  // A new site, with a free first build left.
  await chat.fill("Selam Coffee in Bole");
  await expect(hint).toContainText("Making your site is free");
  await expect(hint).toBeVisible();
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();

  // A small change: its usual cost (Undo is free, from tablet width; Shift + Enter still shown on a computer).
  await chat.fill("Make the title bigger");
  await expect(hint).toContainText("Usually 1 change");
  if (wide) await expect(hint).toHaveText("Usually 1 change · Undo is free · Shift + Enter for a new line");
  await expectNoSeriousA11yIssues(page);
  await expectNoHorizontalScroll(page);

  // A bigger one: no number promised, said once to screen readers, and the chat asks first as it says.
  await chat.fill("Add a new page for our menu");
  await expect(hint).toContainText("Bigger change: I'll ask first");
  await expect(page.getByRole("status").filter({ hasText: "This looks like a bigger change." })).toBeAttached();
  await chat.press("Enter");
  const ask = page.getByRole("group", { name: /uses 2 of your changes/ });
  await expect(ask).toBeVisible();
  await expect(chat).not.toHaveAttribute("aria-describedby", "cost-hint");
  await ask.getByRole("button", { name: "Go ahead" }).click();
  await expect(page.getByText("Saved as version 2").first()).toBeVisible();

  // Undo under the change says it costs nothing.
  await expect(page.getByRole("button", { name: "Undo this change free" }).filter({ visible: true }).first()).toBeVisible();
});

test("a first build with no free one left says so, and asks before using changes", async ({ page }) => {
  const chat = await newSite(page, "en");
  const used = await page.request.post("/api/test/credits", { data: { left: 10, firstBuildsUsed: true } });
  expect(await used.json()).toEqual({ credits: 10 });
  await page.reload();
  // Just reloaded: text typed before the page hydrates is lost, so type until the line answers.
  await expect(async () => {
    await chat.fill("");
    await chat.fill("Selam Coffee");
    await expect(page.locator("#cost-hint")).toContainText("Bigger change: I'll ask first", { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByRole("group", { name: /uses 2 of your changes/ })).toBeVisible();
});

test("Amharic, on a phone: the hint fits at 360 px and the box doesn't jump", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "The 360 px check.");
  const chat = await newSite(page, "am");
  await chat.fill("Selam Coffee");
  await chat.press("Enter");
  await buildFirst(page, "am");
  await expect(page.getByText("እንደ ስሪት 1 ተቀምጧል").first()).toBeVisible();
  // The row under the box (hint and changes left) keeps its height as the line appears.
  const row = page.locator("#cost-hint").locator("..");
  const height = async () => (await row.boundingBox())!.height;
  const before = await height();
  await chat.fill("ርዕሱን ትልቅ አድርግ");
  // What a phone shows: "Undo is free" and the Shift + Enter tip wait for wider screens.
  await expect(page.locator("#cost-hint")).toHaveText("ብዙውን ጊዜ 1 ለውጥ", { useInnerText: true });
  expect(await height()).toBe(before);
  await chat.fill("አዲስ ገጽ ለምግብ ዝርዝራችን ጨምር");
  await expect(page.locator("#cost-hint")).toHaveText("ትልቅ ለውጥ ይመስላል፤ በፊት እጠይቃለሁ", { useInnerText: true });
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);
});
