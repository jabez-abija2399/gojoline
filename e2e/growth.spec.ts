import { expect, test, type Browser, type Page } from "@playwright/test";
import { buildFirst, expectNoHorizontalScroll, expectNoSeriousA11yIssues, openAccountMenu, billingTab, payFor, signIn, unfold } from "./helpers";

/** A second browser on the same device as the test's own page. */
async function newPage(browser: Browser, opts: { userAgent?: string } = {}) {
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL } = test.info().project.use;
  const ctx = await browser.newContext({ viewport, userAgent: opts.userAgent ?? userAgent, isMobile, hasTouch, deviceScaleFactor, baseURL });
  return { page: await ctx.newPage(), ctx, close: () => ctx.close() };
}

// Growth loops (2026-11-18). Runs against the deterministic demo AI and in-memory host (E2E=1).

/** Builds and publishes a site; returns its project id. */
/**
 * `real`: before publishing, the owner gives their own address (Business info) and uploads a photo
 * the demo AI puts on the home hero, as a real business would.
 */
async function publishNewSite(page: Page, name: string, real = false) {
  await page.getByRole("button", { name: "Start a new site" }).click();
  await expect(page).toHaveURL(/\/en\/build\/[0-9a-f-]{36}$/);
  const projectId = page.url().split("/").pop()!;
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill(name);
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();
  if (real) {
    const saved = await page.evaluate(
      async (id) => (await fetch(`/api/projects/${id}/business`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: { en: "Bole Road, near Edna Mall, Bole, Addis Ababa" } }) })).status,
      projectId,
    );
    expect(saved).toBe(200);
    await page.getByRole("tab", { name: "Photos" }).filter({ visible: true }).click();
    await page.getByRole("tabpanel", { name: "Photos" }).locator('input[type="file"]').setInputFiles("e2e/fixtures/photo.jpg");
    await page.getByRole("button", { name: "Use in my site: Photo 1" }).click();
    await expect(chat).toHaveValue(/Use my photo /);
    await chat.fill(`${await chat.inputValue()}${name}`);
    await chat.press("Enter");
    await expect(page.getByText("Saved as version 2").first()).toBeVisible();
  }
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Publish your site" });
  await dialog.getByLabel("Your site's address").fill(`${name.toLowerCase().replace(/\W+/g, "-")}-${Date.now().toString(36)}`);
  await dialog.getByRole("button", { name: "Publish now" }).click();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  return projectId;
}

test("the Made with Gojoline badge links home on a Free site and is gone on a paid plan", async ({ page }) => {
  await signIn(page);
  const projectId = await publishNewSite(page, "Badge Bakery");
  const free = await (await page.request.get(`/api/test/published?projectId=${projectId}`)).text();
  const href = /<gojoline-badge[^>]*>[\s\S]*?<a href="([^"]+)"/.exec(free)?.[1];
  expect(href).toBeTruthy();
  const url = new URL(href!.replace(/&amp;/g, "&"));
  expect(url.hostname).not.toBe("gojoline.com");
  expect(url.pathname).toBe("/en");
  expect(url.searchParams.get("ref")).toMatch(/^site_badge-bakery/);
  expect(url.searchParams.get("utm_source")).toBe("gojoline_badge");

  // The site's own CSS can't hide it: open the published page with hostile styles added.
  const hostile = "<style>gojoline-badge,body>*:not(#root),footer~*{display:none!important;visibility:hidden!important;opacity:0!important;transform:scale(0)!important;height:0!important;max-height:0!important;overflow:hidden!important;clip-path:inset(50%)!important;position:absolute!important;left:-9999px!important}a{display:none!important;font-size:0!important;color:transparent!important}</style>";
  await page.route("https://free-site.test/", (r) => r.fulfill({ contentType: "text/html", body: free.replace("</head>", `${hostile}</head>`).replace(/<script[^>]*><\/script>/g, "") }));
  await page.goto("https://free-site.test/");
  const badge = page.locator("gojoline-badge").getByRole("link", { name: "Made with Gojoline" });
  await expect(badge).toBeVisible();
  const box = await badge.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(40);
  expect(box!.width).toBeGreaterThan(100);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(await badge.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await page.goto(`/en/build/${projectId}`);

  // On Starter the same site publishes without it.
  await page.request.post("/api/test/credits", { data: { left: 10, plan: "starter" } });
  await page.reload();
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  await page.getByRole("button", { name: "Publish my latest changes" }).click();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();
  // The showcase-and-posts choice is offered here, off by default, and saves.
  const share = page.getByRole("dialog").getByRole("checkbox", { name: /Show my site in the Gojoline showcase, on its home page and in posts/ });
  await expect(share).not.toBeChecked();
  await share.check();
  await expect(page.getByRole("dialog").getByText("Saved", { exact: false })).toBeVisible();
  expect((await (await page.request.get(`/api/projects/${projectId}/showcase`)).json()).on).toBe(true);
  await share.uncheck();
  await expect.poll(async () => (await (await page.request.get(`/api/projects/${projectId}/showcase`)).json()).on).toBe(false);
  const paid = await (await page.request.get(`/api/test/published?projectId=${projectId}`)).text();
  expect(paid).not.toContain("data-gojoline-badge");
});

test("a business joins through an invite link; when the admin approves its first payment both are thanked", async ({ page, browser }) => {
  // The inviter finds the link from the sidebar.
  await signIn(page);
  await openAccountMenu(page);
  await page.getByRole("link", { name: "Invite a business" }).click();
  await expect(page.getByRole("heading", { name: "Invite a business" })).toBeVisible();
  const link = await page.getByLabel("Your invite link").inputValue();
  expect(link).toMatch(/\/en\?ref=u_[a-z2-9]{8}$/);
  await expect(page.getByText("No one has joined with your link yet.")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);

  // The new owner opens the link, signs up and pays for Starter.
  // Another phone (another browser) on the same network as the inviter: allowed, flagged for the admin.
  const invited = await newPage(browser, { userAgent: "Mozilla/5.0 (Linux; Android 14; Gojoline e2e invited) Chrome/130.0 Mobile" });
  // First came from TikTok, then the invite link: the invite still counts.
  await invited.page.goto("/en?utm_source=tiktok");
  await invited.page.goto(new URL(link).pathname + new URL(link).search);
  // Another business: a different email domain (the same company's domain counts as inviting yourself).
  await signIn(invited.page, { contact: `invited-${Date.now()}-${test.info().project.name}@example.org` });
  await invited.page.goto("/en/billing");
  await payFor(invited.page, "starter_month");
  const reference = `REF${Date.now().toString(36).toUpperCase()}${test.info().project.name.length}`;
  await invited.page.getByLabel("Transaction number").fill(reference);
  await invited.page.getByLabel("Photo of the receipt or SMS").setInputFiles("e2e/fixtures/photo.jpg");
  await invited.page.getByRole("button", { name: "Send for checking" }).click();
  await expect(invited.page.getByRole("heading", { name: /^Thank you/ })).toBeVisible();
  // The first-touch cookie has done its job.
  expect((await invited.ctx.cookies()).some((c) => c.name.endsWith("gojo_src"))).toBe(false);

  // The admin approves it, then sees the invite and where the sign-up came from.
  const admin = await newPage(browser);
  await signIn(admin.page, { contact: `admin-e2e-grow-${test.info().project.name}@example.com` });
  await admin.page.goto("/en/admin?tab=payments");
  const item = admin.page.getByRole("listitem").filter({ hasText: reference });
  await expect(item).toContainText(/Invited by .*approving this thanks both/);
  await item.getByRole("button", { name: "Approve" }).click();
  await expect(admin.page.getByRole("listitem").filter({ hasText: reference })).toHaveCount(0);
  await admin.page.goto("/en/admin?tab=growth");
  await expect(admin.page.getByRole("heading", { name: "Invites" })).toBeVisible();
  await expect(admin.page.getByText("Thanked").first()).toBeVisible();
  await expectNoSeriousA11yIssues(admin.page);
  await admin.page.goto("/en/admin");
  const sources = admin.page.getByRole("region", { name: "Where sign-ups came from" });
  const row = sources.getByRole("row", { name: /Invite from an owner/ });
  await expect(row.getByRole("cell").first()).not.toHaveText("0");
  await admin.close();

  // Both see the thank-you in their history of changes.
  for (const p of [page, invited.page]) {
    await p.goto("/en/billing?tab=history");
    // Folded on phones; unfold again if a late render folded it back.
    await expect(async () => {
      await unfold(p, /History of your changes/);
      await expect(p.getByText("Thank-you for an invite")).toBeVisible({ timeout: 1000 });
    }).toPass();
  }
  await billingTab(page, "Invite");
  await expect(page.getByText(/1 invited · 1 thanked so far/)).toBeVisible();
  await invited.close();
});

test("an owner opts in to the showcase, the site appears on /showcase, and an admin can hide it", async ({ page, browser }) => {
  await signIn(page);
  const name = `Showcase Cafe ${Date.now().toString(36)}`;
  // "with a photo": the site gets a photo card.
  const projectId = await publishNewSite(page, `${name} with a photo`);
  await page.goto(`/en/showcase`);
  await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);

  await page.goto(`/en/dashboard/${projectId}?tab=settings`);
  const optIn = page.getByRole("checkbox", { name: "Show my site in the Gojoline showcase" });
  await expect(optIn).not.toBeChecked();
  await optIn.check();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expectNoSeriousA11yIssues(page);

  await page.goto("/en/showcase");
  await expect(page.getByRole("heading", { level: 1, name: "Sites made with Gojoline" })).toBeVisible();
  const card = page.getByRole("link", { name: new RegExp(name) });
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute("href", /^https:\/\/.+\.sites\.example$/);
  // The photo is cached briefly, never for days: hiding the site takes it down within minutes.
  const photo = await card.locator("img").getAttribute("src");
  const served = await page.request.get(photo!);
  expect(served.status()).toBe(200);
  expect(served.headers()["cache-control"]).toBe("public, max-age=600, s-maxage=600, stale-while-revalidate=60");
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);

  const admin = await newPage(browser);
  await signIn(admin.page, { contact: `admin-e2e-show-${test.info().project.name}@example.com` });
  await admin.page.goto("/en/admin?tab=growth");
  await admin.page.getByRole("button", { name: `Hide: ${name}` }).click();
  await expect(admin.page.getByRole("button", { name: `Show again: ${name}` })).toBeVisible();
  await admin.close();
  await page.reload();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
  expect((await page.request.get(photo!)).status()).toBe(404);
});

test("the home page shows real owners' sites under Made with Gojoline once enough agreed, apart from the examples", async ({ page, browser }) => {
  test.slow();
  // Three owners publish with their own photo and opt in (the wording names the home page and the area).
  const run = Date.now().toString(36);
  const names: string[] = [];
  for (const i of [1, 2, 3]) {
    const owner = await newPage(browser);
    await signIn(owner.page, { contact: `home-real-${i}-${run}-${test.info().project.name}@example.com` });
    const name = `Real Cafe ${i} ${run}`;
    const projectId = await publishNewSite(owner.page, name, true);
    await owner.page.goto(`/en/dashboard/${projectId}?tab=settings`);
    await owner.page.getByRole("checkbox", { name: "Show my site in the Gojoline showcase, on its home page and in posts" }).check();
    await expect(owner.page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
    names.push(name);
    await owner.close();
  }
  // The showcase page names the area from the owner's address, never the street or landmark.
  await page.goto("/en/showcase");
  const card = page.getByRole("link", { name: new RegExp(names[0]!) });
  await expect(card).toContainText("Bole, Addis Ababa");
  await expect(card).not.toContainText("Edna");
  await expect(card.locator("img")).toBeVisible();
  // The React page: the script-light copy of /en is kept for 5 minutes, and the server rendered it at startup.
  await page.goto("/en?full=1");
  const strip = page.locator("#made-with");
  await strip.scrollIntoViewIfNeeded();
  await expect(strip.getByRole("heading", { level: 2, name: "Real businesses, live now" })).toBeVisible();
  // Newest agreement first; other runs' sites may be listed too.
  const newest = strip.getByRole("link", { name: new RegExp(names[2]!) });
  await expect(newest).toBeVisible();
  await expect(newest).toHaveAttribute("href", /^https:\/\/.+\.sites\.example$/);
  await expect(newest).toContainText("Live");
  await expect(newest).toContainText("Bole, Addis Ababa");
  // Exactly 3 or 6 cards, never marked as an example.
  expect([3, 6]).toContain(await strip.getByRole("listitem").count());
  await expect(strip.getByText("Example", { exact: true })).toHaveCount(0);
  await expect(strip.getByRole("link", { name: "See more sites made with Gojoline" })).toHaveAttribute("href", "/en/showcase");
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);

  await page.goto("/am?full=1");
  await expect(page.locator("#made-with").getByRole("heading", { level: 2, name: "እውነተኛ ንግዶች፣ አሁን በቀጥታ" })).toBeAttached();
  await expectNoHorizontalScroll(page);
});

test("an owner who agreed to the earlier showcase text is asked once before the home page shows their site", async ({ page }) => {
  await signIn(page);
  const projectId = await publishNewSite(page, "Earlier Yes Cafe");
  // An opt-in sent with the earlier text (no wording version): showcase only.
  const res = await page.evaluate(async (id) => (await fetch(`/api/projects/${id}/showcase`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on: true }) })).status, projectId);
  expect(res).toBe(200);
  await page.goto(`/en/dashboard/${projectId}?tab=settings`);
  const section = page.locator("#showcase");
  await expect(section.getByRole("checkbox")).toBeChecked();
  await expect(section).toContainText("because you said yes before we added them");
  await section.getByRole("button", { name: "Also show it on the home page" }).click();
  await expect(section.getByRole("status")).toHaveText("Saved. Your site can now appear on Gojoline's home page too.");
  await expect(section.getByRole("button", { name: "Also show it on the home page" })).toHaveCount(0);
  await expectNoSeriousA11yIssues(page);
  // Kept after a reload: agreed to the current text.
  await page.reload();
  await expect(page.locator("#showcase").getByRole("button", { name: "Also show it on the home page" })).toHaveCount(0);
});

test("sector pages render in English and Amharic, accessible and without sideways scroll", async ({ page }) => {
  await page.goto("/en/website-for/church");
  await expect(page.getByRole("heading", { level: 1, name: "A website for your church in Ethiopia" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What your site does for you" })).toBeVisible();
  await expect(page.locator("main details")).toHaveCount(3);
  await expect(page.getByText("Websites for Churches")).toBeVisible();
  await expect(page.getByRole("link", { name: "Start with this template" })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Start with this template" }).first()).toHaveAttribute("href", "/en/sign-in?next=/en/build");
  await expect(page.getByRole("link", { name: /See the whole example/ })).toHaveAttribute("href", "/en/templates/worship");
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent()) ?? "{}") as { "@graph": { "@type": string }[] };
  expect(ld["@graph"].map((x) => x["@type"])).toEqual(["WebPage", "FAQPage"]);
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);

  await page.goto("/am/website-for/church");
  await expect(page.locator("html")).toHaveAttribute("lang", "am");
  await expect(page.getByRole("heading", { level: 1, name: "በኢትዮጵያ ላለች ቤተ ክርስቲያንዎ ድረ-ገጽ" })).toBeVisible();
  await expect(page.getByText("ድረ-ገጾች ለአብያተ ክርስቲያናት")).toBeVisible();
  await expect(page.getByRole("link", { name: "በዚህ አብነት ይጀምሩ" }).first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);

  // Other sectors are a tap away; unknown ones are 404.
  await page.getByRole("link", { name: "ካፌዎች" }).click();
  await expect(page).toHaveURL(/\/am\/website-for\/cafe$/);
  expect((await page.goto("/en/website-for/casino"))?.status()).toBe(404);
});

test("an admin invites owners of live sites to be featured, once", async ({ page, browser }) => {
  await signIn(page);
  await publishNewSite(page, `Invite Cafe ${Date.now().toString(36)}`);

  const admin = await newPage(browser);
  await signIn(admin.page, { contact: `admin-e2e-invite-${test.info().project.name}@example.com` });
  await admin.page.goto("/en/admin?tab=growth");
  const box = admin.page.getByRole("region", { name: "Invite owners to be featured" });
  await expect(box.getByText(/Owners to invite: \d+/)).toBeVisible();
  admin.page.once("dialog", (d) => d.accept());
  await box.getByRole("button", { name: "Send invitations" }).click();
  await expect(admin.page).toHaveURL(/fi=ok/);
  // Without a linked Telegram or verified email here, owners are counted as not reached (and tried again later).
  await expect(admin.page.getByRole("region", { name: "Invite owners to be featured" }).getByRole("status")).toContainText(/Invitations sent: \d+/);
  await expectNoSeriousA11yIssues(admin.page);
  await expectNoHorizontalScroll(admin.page);
  await admin.close();
});
