import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";
import { publishedSite, serveSite } from "./published-site";

type TestSite = { siteKey: string; origin: string; siteJson: string; reviews: string | null };
const testSite = async (page: Page, projectId: string) => (await (await page.request.get(`/api/test/site?projectId=${projectId}`)).json()) as TestSite;

/** Builds the live site as the last publish did (its baked reviews included) and serves it at its address. */
async function serve(context: BrowserContext, info: TestInfo, page: Page, projectId: string) {
  const site = await testSite(page, projectId);
  await context.unroute(`${site.origin}/**`);
  return { ...site, cleanup: await serveSite(context, info, { ...site, projectId }) };
}

test("reviews: a customer writes one, the owner approves and publishes, it shows on the site; hidden, it leaves the live site at once", async ({ page }, info) => {
  test.setTimeout(420_000);
  const projectId = await publishedSite(page, info, "Selam Coffee with reviews", "rv");
  let live = await serve(page.context(), info, page, projectId);
  const cleanups = [live.cleanup];
  try {
    expect(live.reviews).toBeNull();
    const customer = await page.context().newPage();
    await customer.clock.install();
    await customer.goto(live.origin);
    const section = customer.locator("section#reviews");
    await expect(section.getByText("No reviews yet. Be the first to write one.")).toBeVisible();
    await expect(section.getByText("Reviews are from customers; Selam Coffee chooses which ones show here.")).toBeVisible();
    await section.getByRole("button", { name: "Write a review" }).click();
    const form = section.getByRole("form", { name: "Write a review" });
    await expect(form.getByRole("heading", { name: "Write a review" })).toBeFocused();
    // Nothing filled: the errors are linked to their fields.
    await form.getByRole("button", { name: "Send review" }).click();
    await expect(form.getByLabel("Your name")).toBeFocused();
    await expect(form.getByLabel("Your name")).toHaveAttribute("aria-invalid", "true");
    await form.getByLabel("Your name").fill("Abebe Kebede");
    await form.locator("label", { hasText: "5 stars" }).click();
    await expect(form.getByRole("radio", { name: "5 stars" })).toBeChecked();
    await form.getByLabel("Your review").fill("The best macchiato on Bole Road, and kind people.");
    await form.getByLabel("Phone or email (optional)").fill("0911 22 33 44");
    // In the middle of the screen: whatever sits under the fixed header after scrolling counts as covered for axe.
    await form.getByLabel("Your review").evaluate((e) => e.scrollIntoView({ block: "center" }));
    await expectNoHorizontalScroll(customer);
    await expectNoSeriousA11yIssues(customer);
    await customer.clock.fastForward(4000);
    await form.getByRole("button", { name: "Send review" }).click();
    await expect(section.getByRole("status")).toHaveText("Thank you! Your review was sent to Selam Coffee. If they approve it, it will appear on this page.");
    // Not on the site yet: nothing is shown before the owner approves and publishes.
    await expect(section.getByText("The best macchiato")).toHaveCount(0);

    // A second review (another network), to hide later.
    const second = await page.request.post(`/api/public/sites/${projectId}/reviews`, {
      headers: { Origin: live.origin, "X-Site-Key": live.siteKey, "X-Real-IP": `10.9.${info.parallelIndex}.2` },
      data: { name: "Hana", rating: 2, text: "Too slow on Sunday morning.", lang: "en", _hp: "", _ms: 9000 },
    });
    expect(second.status()).toBe(201);
    expect(await second.json()).toEqual({ ok: true });

    // The owner approves both in Messages → Reviews, then publishes from there.
    await page.goto(`/en/dashboard/${projectId}?tab=messages`);
    const panel = page.getByRole("region", { name: "Reviews" });
    await expect(panel.getByText("The best macchiato on Bole Road, and kind people.")).toBeVisible();
    await expect(panel.getByText("Shows as “Abebe Kebede”")).toHaveCount(0);
    await expect(panel.getByText("0911 22 33 44")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yIssues(page);
    await panel.getByRole("button", { name: "Approve review R-1" }).click();
    await expect(panel.locator("[data-note]").getByText("Review R-1 approved. It will appear on your site after you publish.")).toBeVisible();
    await panel.getByRole("button", { name: "Approve review R-2" }).click();
    await expect(panel.locator("[data-note]").getByText("Review R-2 approved. It will appear on your site after you publish.")).toBeVisible();
    await panel.getByRole("button", { name: "Reply R-1" }).click();
    await panel.getByLabel("Your reply to review R-1 (shown under it on your site)").fill("Thank you, Abebe!");
    await panel.getByRole("button", { name: "Save reply" }).click();
    await expect(panel.locator("[data-note]").getByText("Reply saved for review R-1.")).toBeVisible();
    await panel.getByRole("button", { name: "Publish now" }).click();
    await expect(panel.getByText("Published. Your live site is up to date.")).toBeVisible();

    live = await serve(page.context(), info, page, projectId);
    cleanups.push(live.cleanup);
    expect(JSON.parse(live.reviews!).items.map((r: { text: string }) => r.text)).toEqual(["Too slow on Sunday morning.", "The best macchiato on Bole Road, and kind people."]);
    expect(live.reviews).not.toContain("0911");
    await customer.goto(live.origin);
    await expect(section.getByText("The best macchiato on Bole Road, and kind people.")).toBeVisible();
    await expect(section.getByText("Thank you, Abebe!")).toBeVisible();
    await expect(section.getByText("Too slow on Sunday morning.")).toBeVisible();
    await expect(section.getByRole("img", { name: "5 out of 5 stars" })).toBeVisible();
    await expect(section.getByText("Reviews are from customers; Selam Coffee chooses which ones show here.")).toBeVisible();
    // Two rated reviews: no average yet (it needs three).
    await expect(section.getByText(/out of 5$/)).toHaveCount(0);
    await expect(section.getByText("2/5")).toBeVisible();
    // Never marked up for search engines (the owner chooses which reviews show).
    const ld = await customer.locator('script[type="application/ld+json"]').first().textContent();
    expect(JSON.parse(ld!)["@type"]).toBe("LocalBusiness");
    expect(ld).not.toMatch(/review|rating/i);
    // The page's data doesn't repeat the reviews (the list is in the page once).
    expect(await customer.locator("#site-data").textContent()).not.toContain("The best macchiato");
    await expectNoHorizontalScroll(customer);
    await expectNoSeriousA11yIssues(customer);
    // Amharic page: the same reviews with the section's own words.
    await customer.goto(`${live.origin}/am/`);
    await expect(section.getByRole("button", { name: "ግምገማ ይጻፉ" })).toBeVisible();
    await expect(section.getByText("The best macchiato on Bole Road, and kind people.")).toBeVisible();
    await expectNoHorizontalScroll(customer);

    // The owner hides R-2: it is on the live site, so the live version is published again without it at once.
    await page.goto(`/en/dashboard/${projectId}?tab=messages`);
    await panel.getByRole("button", { name: "Hide review R-2" }).click();
    await expect(panel.locator("[data-note]").getByText("Review R-2 is gone from your live site.")).toBeVisible({ timeout: 120_000 });
    // Focus stays on that review (its next button), with the note beside it.
    await expect(panel.getByRole("button", { name: "Approve review R-2" })).toBeFocused();
    await expect(panel.getByRole("button", { name: "Publish now" })).toHaveCount(0);
    live = await serve(page.context(), info, page, projectId);
    cleanups.push(live.cleanup);
    await customer.goto(live.origin);
    await expect(section.getByText("The best macchiato on Bole Road, and kind people.")).toBeVisible();
    await expect(section.getByText("Too slow on Sunday morning.")).toHaveCount(0);
  } finally {
    for (const c of cleanups) c();
  }
});

test("reviews: guarded like orders and bookings, and another owner can't see or change them", async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const projectId = await publishedSite(page, info, "Selam Coffee with reviews", "rv2");
  const { siteKey, origin } = await testSite(page, projectId);
  const base = String(info.project.use.baseURL);
  const post = (data: Record<string, unknown>, headers: Record<string, string> = {}) =>
    page.request.post(`/api/public/sites/${projectId}/reviews`, { headers: { Origin: origin, "X-Site-Key": siteKey, "X-Real-IP": `10.8.${info.parallelIndex}.1`, ...headers }, data: { name: "Abebe", text: "Great coffee.", _hp: "", _ms: 9000, ...data } });
  expect((await post({}, { Origin: "https://evil.example" })).status()).toBe(403);
  expect((await post({}, { "X-Site-Key": "wrong" })).status()).toBe(403);
  expect((await post({ text: "Visit https://spam.example" })).status()).toBe(422);
  const phone = await post({ text: "Call me on 0911 22 33 44" }, { "X-Real-IP": `10.7.${info.parallelIndex}.1` });
  expect(phone.status()).toBe(422);
  expect((await phone.json()).error).toBe("numbers");
  expect((await post({ _ms: 100 })).status()).toBe(202);
  expect((await post({})).status()).toBe(201);
  // One waiting review per sender a day.
  const again = await post({});
  expect(again.status()).toBe(429);
  expect((await again.json()).error).toBe("already_pending");
  // No public read: approved reviews are baked into the pages.
  expect((await page.request.get(`/api/public/sites/${projectId}/reviews`, { headers: { Origin: origin } })).status()).toBe(405);

  const other = await browser.newContext();
  const mallory = await other.newPage();
  await signIn(mallory);
  expect((await mallory.request.get(`/api/projects/${projectId}/reviews`)).status()).toBe(404);
  expect((await mallory.request.post(`/api/projects/${projectId}/reviews/R-1`, { data: { action: "approve" }, headers: { origin: base } })).status()).toBe(404);
  // Without the session's origin (CSRF) even the owner can't act.
  expect((await page.request.post(`/api/projects/${projectId}/reviews/R-1`, { data: { action: "approve" }, headers: { origin: "https://evil.example" } })).status()).toBe(403);
  const mine = (await (await page.request.get(`/api/projects/${projectId}/reviews`)).json()) as { reviews: { number: string; status: string }[] };
  expect(mine.reviews).toEqual([expect.objectContaining({ number: "R-1", status: "pending" })]);
  await other.close();
});
