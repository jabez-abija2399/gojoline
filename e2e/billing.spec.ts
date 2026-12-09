import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, expectNoSeriousA11yIssues, openAppMenu, billingTab, payFor, signIn, unfold } from "./helpers";

test("an owner sends a payment and an admin approves it", async ({ page, browser }) => {
  await signIn(page);
  // The changes left are in sight from the first screen.
  await openAppMenu(page);
  await expect(page.getByRole("link", { name: /10 changes left.*Free plan.*Upgrade/ })).toBeVisible();
  // Plan and payments lives in the account menu (and behind the changes-left card).
  await page.getByRole("button", { name: /Account menu/ }).click();
  await page.getByRole("link", { name: "Plan and payments", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Plan and payments", level: 1 })).toBeVisible();
  await expect(page.getByText("Your plan: Free")).toBeVisible();
  await expect(page.locator('li[aria-current="true"]')).toContainText("Your plan");
  // Payment in three steps; Telebirr and CBE come from the admin's settings.
  // Paying has its own tab.
  await billingTab(page, "Pay");
  for (const n of [1, 2, 3]) await expect(page.getByRole("heading", { name: new RegExp(`^Step ${n}:`) })).toBeVisible();
  await expect(page.getByText("Telebirr number").first()).toBeVisible();
  // Grouped as people read it out, in Western digits.
  await expect(page.getByText("0911 000 000", { exact: true })).toBeVisible();
  await expect(page.getByText("Account holder name")).toBeVisible();
  await expect(page.getByRole("link", { name: "Stuck while paying? Ask us on Telegram (opens in a new tab)" })).toHaveAttribute("href", "https://t.me/gojoline_bot");
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);

  await payFor(page, "starter_month");
  // "I've sent the money" leads on to the transaction number.
  await page.getByRole("button", { name: "I've sent the money" }).click();
  await expect(page.getByLabel("Transaction number")).toBeFocused();
  await page.getByRole("button", { name: "Send for checking" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("transaction number");
  await expect(page.getByLabel("Transaction number")).toBeFocused();

  const reference = `E2E${Date.now().toString(36).toUpperCase()}${test.info().project.name.length}`;
  await page.getByLabel("Transaction number").fill(reference);
  await page.getByRole("button", { name: "Send for checking" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("add a photo");
  await page.getByLabel("Photo of the receipt or SMS").setInputFiles("e2e/fixtures/photo.jpg");
  await expect(page.getByText("photo.jpg selected")).toBeVisible();
  await page.getByRole("button", { name: "Send for checking" }).click();
  // Focus moves to the status heading; the region is named by it.
  await expect(page.getByRole("heading", { name: /^Thank you/ })).toBeFocused();
  const status = page.getByRole("region", { name: /^Thank you/ });
  await expect(status.getByRole("list", { name: "Payment progress" })).toContainText("Checking");
  await expect(status.getByRole("link", { name: "Questions? Message us on Telegram (opens in a new tab)" })).toHaveAttribute("href", "https://t.me/gojoline_bot");
  // What was sent, to keep: it arrives with the refresh after sending.
  const kept = status.locator("dl");
  await expect(kept).toContainText(reference);
  await expect(kept).toContainText("Starter, 1 month");
  await expect(status.getByText(/take a screenshot/)).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  // The same transaction number cannot be used twice, even typed differently.
  await page.getByRole("button", { name: "Send another payment" }).click();
  await payFor(page, "starter_month");
  await page.getByLabel("Transaction number").fill(reference.toLowerCase().replace("E2E", "e2e-"));
  await page.getByLabel("Photo of the receipt or SMS").setInputFiles("e2e/fixtures/photo.jpg");
  await page.getByRole("button", { name: "Send for checking" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("already sent");

  // Ordinary owners can't see the admin page.
  expect((await page.goto("/en/admin"))?.status()).toBe(404);

  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL } = test.info().project.use;
  const ctx = await browser.newContext({ viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL });
  const admin = await ctx.newPage();
  await signIn(admin, { contact: `admin-e2e-pay-${test.info().project.name}@example.com` });
  await admin.goto("/en/admin?tab=payments");
  const item = admin.getByRole("listitem").filter({ hasText: reference });
  await expect(item).toBeVisible();
  await expectNoSeriousA11yIssues(admin);
  await item.getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByRole("listitem").filter({ hasText: reference })).toHaveCount(0);
  await ctx.close();

  await page.goto("/en/billing");
  await expect(page.getByText("Your plan: Starter")).toBeVisible();
  // A fresh approval says so at the top; the list is in the History tab (folded on phones).
  await expect(page.getByRole("heading", { name: "Payment approved", level: 2 })).toBeVisible();
  await billingTab(page, "History");
  await unfold(page, /Your payments/);
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
});

test("payment steps: plan cards choose the product, Telebirr or CBE, copy buttons, a code behind 'Have a code?'", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);
  await page.goto("/en/billing");
  // Monthly or yearly, and one action per plan card.
  const plans = page.getByRole("group", { name: "How often you pay" });
  await expect(plans.getByRole("button", { name: /Monthly/ })).toHaveAttribute("aria-pressed", "true");
  await plans.getByRole("button", { name: /Yearly/ }).click();
  const business = page.locator("li").filter({ has: page.getByRole("heading", { name: "Business", level: 3 }) });
  await expect(business).toContainText("a year");
  await expect(business).toContainText(/You save [\d,.]+ Birr a year/);
  await business.getByRole("link", { name: "Choose Business" }).click();
  await expect(page.locator("input[name=product]")).toHaveValue("business_year");
  await expect(page).toHaveURL(/product=business_year/);
  await payFor(page, "topup");
  await expect(page.locator("input[name=product]")).toHaveValue("topup");

  // The exact amount and the account number, ready to paste into Telebirr or the bank app.
  await page.getByRole("button", { name: "Copy Telebirr number" }).click();
  await expect(page.getByRole("button", { name: "Copied Telebirr number" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("0911000000");
  await page.getByRole("button", { name: "Copy Amount to send" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^\d+(\.\d+)?$/);
  await page.getByText("Bank transfer (CBE)").click();
  await expect(page.getByText("Account number", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("1000 1234 5678 9", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Copy Account number" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("1000123456789");

  // The code field is folded away until asked for.
  await expect(page.getByLabel("Discount code (optional)")).toBeHidden();
  await page.getByRole("button", { name: "Have a code?" }).click();
  await expect(page.getByLabel("Discount code (optional)")).toBeFocused();
  // A receipt photo shows a preview.
  await page.getByLabel("Photo of the receipt or SMS").setInputFiles("e2e/fixtures/photo.jpg");
  await expect(page.getByRole("img", { name: "Your receipt photo" })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await expectNoHorizontalScroll(page);
});

test("Amharic Plan page at phone width, and dark mode", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page, { lang: "am" });
  await page.goto("/am/billing");
  await expectNoHorizontalScroll(page);
  await billingTab(page, "ይክፈሉ");
  await expect(page.getByRole("heading", { name: /ደረጃ 1/ })).toBeVisible();
  await expect(page.getByText("የቴሌብር ቁጥር").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "ገንዘቡን ልኬያለሁ" })).toBeVisible();
  // The number reads left to right in Western digits inside the Amharic page.
  await expect(page.getByText("0911 000 000", { exact: true })).toHaveAttribute("dir", "ltr");
  await expectNoSeriousA11yIssues(page);
  await expectNoHorizontalScroll(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectNoSeriousA11yIssues(page);
});

test("an admin changes a price and the Plan page shows it", async ({ page }) => {
  await signIn(page, { contact: `admin-e2e-set-${test.info().project.name}@example.com` });
  await page.goto("/en/admin?tab=settings");
  await expect(page.getByRole("heading", { name: "Prices and payment accounts" })).toBeVisible();
  // Prices are grouped by plan, yearly fields show the saving, and the plan table customers see is below.
  await expect(page.getByRole("group", { name: "Starter" }).getByText(/Saves [\d,]+ Birr a year/)).toBeVisible();
  await expect(page.getByRole("table", { name: "What each plan includes" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);
  const price = page.getByLabel("Business, 1 year (Birr)");
  await price.fill("abc");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "check the highlighted field" })).toBeVisible();
  const value = test.info().project.name === "mobile" ? "9500" : "9600.50";
  await price.fill(value);
  // When payments are checked: the founder's own promise, shown to people waiting (same text in both projects).
  const checkWindow = page.getByRole("group", { name: "When you check payments" });
  await checkWindow.getByLabel("In English").fill("Every day, 8:00 to 20:00. Usually within 2 hours.");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("group", { name: "When you check payments" }).getByLabel("In English")).toHaveValue("Every day, 8:00 to 20:00. Usually within 2 hours.");
  await page.goto("/en/billing");
  await page.getByRole("group", { name: "How often you pay" }).getByRole("button", { name: /Yearly/ }).click();
  await expect(page.locator("li").filter({ has: page.getByRole("heading", { name: "Business", level: 3 }) })).toContainText(/(9,500|9,600\.5) Birr/);
});

test("admin dashboard: overview, owners, and dark mode", async ({ page }) => {
  await signIn(page, { contact: `admin-e2e-dash-${test.info().project.name}@example.com` });
  await page.goto("/en/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await expect(page.getByText("Needs your attention")).toBeVisible();
  await expect(page.getByRole("img", { name: /New owners, 30 days/ })).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "Dark" }).first().click();
  await expect(page.locator(".admin-root")).toHaveAttribute("data-gojo-theme", "dark");
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("link", { name: "Owners" }).first().click();
  await expect(page.getByRole("searchbox").or(page.getByPlaceholder("Search by name, email or phone"))).toBeVisible();
  await page.getByRole("button", { name: "Light" }).first().click();
  await expect(page.locator(".admin-root")).toHaveAttribute("data-gojo-theme", "light");
});

test("admin owners: filter by plan, open an owner, give extra changes and set a plan", async ({ page, browser }) => {
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL } = test.info().project.use;
  const ctx = await browser.newContext({ viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL });
  const owner = await signIn(await ctx.newPage());
  await ctx.close();

  await signIn(page, { contact: `admin-e2e-own-${test.info().project.name}@example.com` });
  await page.goto(`/en/admin?tab=users&q=${encodeURIComponent(owner)}`);
  const filter = page.getByRole("navigation", { name: "Filter by plan" });
  await expect(filter.getByRole("link", { name: /^All \d+$/ })).toHaveAttribute("aria-current", "true");
  await page.getByRole("table").getByRole("link", { name: /Details$/ }).first().click();
  const details = page.getByRole("region", { name: /^Owner details/ });
  await expect(details).toBeVisible();
  await expect(details.getByText("Changes left").locator("..")).toContainText("10");
  await expectNoSeriousA11yIssues(page);
  await expectNoHorizontalScroll(page);

  const give = page.locator("form").filter({ has: page.getByRole("heading", { name: "Give extra changes" }) });
  await give.getByLabel("How many (1 to 500)").fill("5");
  await give.getByLabel("Reason (saved in the log)").fill("Sorry for the wait");
  await give.getByRole("button", { name: "Give changes" }).click();
  await expect(give.getByRole("status")).toHaveText("Changes added.");
  await expect(details.getByText("Changes left").locator("..")).toContainText("15");

  const plan = page.locator("form").filter({ has: page.getByRole("heading", { name: "Set plan" }) });
  await plan.getByLabel("New plan").selectOption("business_month");
  await plan.getByLabel("Reason (saved in the log)").fill("Launch partner");
  await plan.getByRole("button", { name: "Set plan" }).click();
  await expect(plan.getByRole("status")).toHaveText("Plan updated.");
  await expect(details.getByText("Plan", { exact: true }).locator("..")).toContainText("Business");

  await filter.getByRole("link", { name: /^Business \d+$/ }).click();
  await expect(page).toHaveURL(/plan=business/);
  await expect(page.getByRole("table").getByRole("link", { name: /Details$/ })).toHaveCount(1);
});


test("admin owners in Amharic: accessible, the panel isn't under the header, and a second owner gets focus", async ({ page }) => {
  await signIn(page, { contact: `admin-e2e-am-${test.info().project.name}@example.com` });
  // At least two owners in the list: the admin and one more.
  await page.goto("/am/admin?tab=users");
  const rows = page.getByRole("table").getByRole("link", { name: /ዝርዝር$/ });
  await expect(rows.nth(1)).toBeVisible();
  await expectNoSeriousA11yIssues(page);
  await expectNoHorizontalScroll(page);

  // Other tests add owners while this runs, so rows can shift: open them by their address.
  const [a, b] = [await rows.nth(0).getAttribute("href"), await rows.nth(1).getAttribute("href")];
  await page.locator(`a[href="${a}"]`).click();
  const panel = page.getByRole("region", { name: /^የባለቤቱ ዝርዝር/ });
  await expect(panel).toBeVisible();
  const first = await panel.getByRole("heading", { level: 3 }).textContent();
  // Focus moved to the panel, and its top is below the sticky header.
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.querySelector("[aria-labelledby='owner-kicker owner-title']"))).toBe(true);
  const headerBottom = await page.locator("header").first().evaluate((h) => h.getBoundingClientRect().bottom);
  expect(await panel.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(headerBottom);
  await expectNoSeriousA11yIssues(page);
  await expectNoHorizontalScroll(page);

  await page.locator(`table a[href="${b}"]`).click();
  await expect(panel.getByRole("heading", { level: 3 })).not.toHaveText(first ?? "");
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.querySelector("[aria-labelledby='owner-kicker owner-title']"))).toBe(true);
  expect(await panel.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(headerBottom);
});

test("a pricing Choose button keeps the yearly choice through sign-in to the Plan page", async ({ page }) => {
  await page.goto("/en/pricing?billing=yearly");
  await page.getByRole("link", { name: "Choose Business" }).click();
  await expect(page).toHaveURL(/sign-in\?next=/);
  const contact = `owner-choose-${Date.now()}-${test.info().project.name}@example.com`;
  await page.getByLabel("Phone or email").fill(contact);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByLabel("6-digit code")).toBeVisible();
  const code = (await (await page.request.get(`/api/test/otp?to=${encodeURIComponent(contact)}`)).json()) as { code: string };
  await page.getByLabel("6-digit code").fill(code.code);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/en\/billing\?product=business_year$/);
  await expect(page.locator("input[name=product]")).toHaveValue("business_year");
  // Signed in already: the same button goes straight to the Plan page.
  await page.goto("/en/pricing");
  await page.getByRole("link", { name: "Choose Starter" }).click();
  await expect(page).toHaveURL(/\/en\/billing\?product=starter_month$/);
  await expect(page.locator("input[name=product]")).toHaveValue("starter_month");
});

test("a long transaction number wraps in the payments list; the page says the payment is being checked", async ({ page }) => {
  await signIn(page);
  await page.goto("/en/billing");
  await payFor(page, "starter_month");
  const reference = `LONG${Date.now().toString(36).toUpperCase()}${test.info().project.name.length}`.padEnd(40, "X");
  await page.getByLabel("Transaction number").fill(reference);
  await page.getByLabel("Photo of the receipt or SMS").setInputFiles("e2e/fixtures/photo.jpg");
  await expect(page.getByRole("button", { name: /^Remove/ })).toBeVisible();
  await page.getByRole("button", { name: "Send for checking" }).click();
  await expect(page.getByRole("heading", { name: /^Thank you/ })).toBeVisible();
  await page.goto("/en/billing");
  await expect(page.getByRole("heading", { name: "We're checking your payment", level: 2 })).toBeVisible();
  await expect(page.getByRole("link", { name: "See status" })).toHaveAttribute("href", "?tab=pay");
  // The status screen keeps what was sent, after a reload too, with the checking window (the
  // admin's words once saved, else the general line).
  await billingTab(page, "Pay");
  const kept = page.getByRole("region", { name: "We're checking your payment" });
  await expect(kept.locator("dl")).toContainText(reference);
  await expect(kept.getByText(/Every day, 8:00 to 20:00|usually takes less than a day/)).toBeVisible();
  await billingTab(page, "History");
  await unfold(page, /Your payments/);
  await expect(page.getByText(`No. ${reference}`)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);
});
