import { expect, test, type Browser, type Page } from "@playwright/test";
import { buildFirst, expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

// Special sections wait for an admin's check of their exact code and content (2026-12-01).
// The demo model can't write code: /api/test/custom-section saves a version with one.

/** Builds a site, adds a special section, and tries to publish it: it waits for the check. */
async function siteWaitingForCheck(page: Page, name: string) {
  await signIn(page);
  await page.getByRole("button", { name: "Start a new site" }).click();
  await expect(page).toHaveURL(/\/en\/build\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").pop()!;
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill(name);
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();
  expect((await page.request.post("/api/test/custom-section", { data: { projectId } })).ok()).toBe(true);
  await page.reload();
  const slug = `${name.toLowerCase().replace(/\W+/g, "-")}-${Date.now().toString(36)}`;
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Publish your site" });
  await dialog.getByLabel("Your site's address").fill(slug);
  await dialog.getByRole("button", { name: "Publish now" }).click();
  // Waiting for the check is a calm note, not an error, and there is nothing to press again yet.
  await expect(dialog.locator("#publish-error[role=status]")).toContainText("Your special section is waiting for a quick check by Gojoline, usually within a day");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Publish now" })).toHaveCount(0);
  await expectNoSeriousA11yIssues(page);
  return { projectId, slug, dialog };
}

/** Publishes again from the top bar (the dialog's own button is hidden while a check is pending). */
async function publishAgain(page: Page, dialog: ReturnType<Page["getByRole"]>) {
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  await dialog.getByRole("button", { name: "Publish now" }).click();
}

/** Each test signs in its own admin (one sign-in code per contact at a time). */
async function adminPage(browser: Browser, who: "special" | "specialrej") {
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL } = test.info().project.use;
  const ctx = await browser.newContext({ viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL });
  const admin = await ctx.newPage();
  await signIn(admin, { contact: `admin-e2e-${who}-${test.info().project.name}@example.com` });
  await admin.goto("/en/admin?tab=special");
  await expect(admin.getByRole("heading", { name: "Special sections to review" })).toBeVisible();
  return { admin, close: () => ctx.close() };
}

test("a special section is published once an admin approves its exact code and content", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const { slug, dialog } = await siteWaitingForCheck(page, "Roast House");
  const { admin, close } = await adminPage(browser, "special");
  const item = admin.getByRole("listitem").filter({ hasText: slug });
  await expect(item).toBeVisible();
  // The rendered section in both languages, in a frame that runs no scripts.
  const en = item.getByTitle("Preview of Roast steps (English)");
  await expect(en).toHaveAttribute("sandbox", "");
  await expect(item.frameLocator('iframe[title="Preview of Roast steps (English)"]').getByRole("heading", { name: "How we roast" })).toBeVisible();
  await expect(item.frameLocator('iframe[title="Preview of Roast steps (Amharic)"]').getByText("እንዴት እንቆላለን")).toBeVisible();
  await item.getByText("Code", { exact: true }).click();
  await expect(item.getByText(/export default function RoastSteps/)).toBeVisible();
  await expectNoSeriousA11yIssues(admin, { exclude: ["iframe[sandbox]"] });
  await expectNoHorizontalScroll(admin);
  await item.getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByRole("listitem").filter({ hasText: slug })).toHaveCount(0);
  await close();

  await publishAgain(page, dialog);
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();
  await expect(page.getByRole("dialog").getByText(`${slug}.sites.example`, { exact: true })).toBeVisible();
});

test("a rejected special section stays off; a changed one waits for a new check", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const { projectId, slug, dialog } = await siteWaitingForCheck(page, "Bean Stop");
  const { admin, close } = await adminPage(browser, "specialrej");
  const item = admin.getByRole("listitem").filter({ hasText: slug });
  await item.getByLabel("Note (optional, kept in the audit log)").fill("Asks visitors for money");
  admin.once("dialog", (d) => void d.accept());
  await item.getByRole("button", { name: "Reject" }).click();
  await expect(admin.getByRole("listitem").filter({ hasText: slug })).toHaveCount(0);

  await publishAgain(page, dialog);
  await expect(dialog.getByRole("alert")).toContainText("couldn't approve your special section");

  // New content is a new request.
  expect((await page.request.post("/api/test/custom-section", { data: { projectId, heading: "Our roast" } })).ok()).toBe(true);
  await dialog.getByRole("button", { name: "Publish now" }).click();
  await expect(dialog.locator("#publish-error[role=status]")).toContainText("waiting for a quick check");
  await admin.reload();
  await expect(admin.getByRole("listitem").filter({ hasText: slug })).toBeVisible();
  await close();
});
