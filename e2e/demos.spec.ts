import { expect, test } from "@playwright/test";
import { buildFirst, expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

test("an admin publishes a free demo, the business claims it, the admin follows up", async ({ page, browser }) => {
  test.setTimeout(60_000);
  const who = test.info().project.name;
  await signIn(page, { contact: `admin-e2e-demo-${who}@example.com` });
  await page.getByRole("button", { name: "Start a new site" }).click();
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill("Werka Coffee");
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  const address = page.getByLabel("Your site's address");
  await expect(address).toHaveValue(/\w/);
  // The admin-only choice switches the address to one ending in -demo.
  await page.getByLabel("Publish as a free demo (admins)").check();
  await expect(address).toHaveValue(/-demo$/);
  const slug = `werka-${who}-${Date.now().toString(36)}-demo`;
  await address.fill(slug);
  // The box follows the address: still a demo while it ends in -demo, not once it doesn't.
  const box = page.getByLabel("Publish as a free demo (admins)");
  await expect(box).toBeChecked();
  await address.fill(slug.replace(/-demo$/, ""));
  await expect(box).not.toBeChecked();
  await box.check();
  await expect(address).toHaveValue(slug);
  await page.getByRole("button", { name: "Publish now" }).click();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();

  // The business opens "This is my business" from the banner (no account needed).
  const opts = test.info().project.use;
  const visitorCtx = await browser.newContext({ viewport: opts.viewport, userAgent: opts.userAgent, isMobile: opts.isMobile, hasTouch: opts.hasTouch, baseURL: opts.baseURL });
  const visitor = await visitorCtx.newPage();
  const res = await visitor.goto(`/am/claim/${slug}`);
  expect(res?.status()).toBe(200);
  await expect(visitor.getByRole("heading", { level: 1 })).toContainText("የእርስዎ ንግድ ነው?");
  expect(await visitor.locator('meta[name="robots"]').getAttribute("content")).toContain("noindex");
  await expectNoHorizontalScroll(visitor);
  await expectNoSeriousA11yIssues(visitor);
  await visitor.getByRole("button", { name: "ይደውሉልኝ" }).click();
  await expect(visitor.getByLabel("ስምዎ")).toBeFocused();
  await visitor.getByLabel("ስምዎ").fill("Abebe Kebede");
  await visitor.getByLabel("ስልክ ቁጥር").fill("0911 234 567");
  await visitor.getByRole("button", { name: "ይደውሉልኝ" }).click();
  await expect(visitor.getByRole("status").filter({ hasText: "እናመሰግናለን" })).toBeFocused();
  // Ordinary addresses have no claim page.
  expect((await visitor.goto("/en/claim/not-a-demo"))?.status()).toBe(404);
  await visitorCtx.close();

  // The admin sees the claim in Admin → Demos, marks it called back, and rests the demo.
  await page.goto("/en/admin?tab=demos");
  const item = page.getByRole("listitem").filter({ hasText: slug }).first();
  await expect(item).toContainText("Abebe Kebede");
  await expect(item).toContainText("+251911234567");
  await expect(item).toContainText("Live until");
  await expectNoSeriousA11yIssues(page);
  await item.getByRole("button", { name: "Mark as called back" }).click();
  await expect(item.getByText("Called back", { exact: true })).toBeVisible();
  page.once("dialog", (d) => void d.accept());
  await item.getByRole("button", { name: "Rest it now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Done." })).toBeVisible();
  const rested = page.getByRole("listitem").filter({ hasText: slug }).first();
  await expect(rested).toContainText("Resting");
  // Giving needs a real, verified account.
  await rested.getByLabel("Give it to the owner").fill("nobody@example.com");
  page.once("dialog", (d) => void d.accept());
  await rested.getByRole("button", { name: "Give" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "No verified Gojoline account" })).toBeVisible();
  await page.getByRole("listitem").filter({ hasText: slug }).first().getByRole("button", { name: "Put back online for 7 days" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: slug }).first()).toContainText("Live until");
});

test("an ordinary owner can't publish at a -demo address", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Start a new site" }).click();
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill("Selam Shop");
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  await expect(page.getByLabel("Your site's address")).toHaveValue(/\w/);
  await expect(page.getByLabel("Publish as a free demo (admins)")).toHaveCount(0);
  await page.getByLabel("Your site's address").fill(`selam-${test.info().project.name}-${Date.now().toString(36)}-demo`);
  await page.getByRole("button", { name: "Publish now" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
});
