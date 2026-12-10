import { expect, test } from "@playwright/test";
import { buildFirst, expectNoSeriousA11yIssues, signIn } from "./helpers";

test("publish a site, then publish changes to the same address", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Start a new site" }).click();
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeDisabled();
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill("Bole Bakery");
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();

  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Publish your site" });
  const address = dialog.getByLabel("Your site's address");
  await expect(address).toHaveValue("bole-bakery");
  await expectNoSeriousA11yIssues(page);

  await address.fill("telebirr");
  await dialog.getByRole("button", { name: "Publish now" }).click();
  await expect(dialog.getByRole("alert")).toContainText("reserved");
  await expect(address).toBeFocused();

  const slug = `bole-bakery-${Date.now().toString(36)}`;
  await address.fill(slug);
  const request = page.waitForRequest((r) => r.url().endsWith("/publish") && r.method() === "POST");
  await dialog.getByRole("button", { name: "Publish now" }).click();
  const publishUrl = (await request).url();
  // Streamed, not buffered: the last stage shows while the (e2e) host is still uploading.
  await expect(dialog.getByRole("status")).toHaveText("Step 4 of 4: Putting it online");
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();
  await expect(page.getByRole("dialog").getByText(`${slug}.sites.example`, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeFocused();
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Live at")).toBeVisible();

  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  await expect(page.getByLabel("Your site's address")).toHaveCount(0);
  await expect(page.getByRole("dialog").getByText(`https://${slug}.sites.example`)).toBeVisible();
  // The own-address guide: .et from ethio telecom, .com from a seller, then connect.
  await page.getByRole("dialog").getByText("How to get your own address").click();
  await expect(page.getByRole("dialog").getByText(/whois\.ethiotelecom\.et/)).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Open ethio telecom's portal" })).toHaveAttribute("href", "https://myportal.ethiotelecom.et");
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "Publish my latest changes" }).click();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();

  // The dialog's progress comes from the server's own stages, in order, then the answer; a
  // client that doesn't ask for progress gets plain JSON as before.
  const origin = String(test.info().project.use.baseURL);
  const streamed = await page.request.post(publishUrl, { data: { slug }, headers: { origin, Accept: "application/x-ndjson" } });
  expect(streamed.headers()["content-type"]).toContain("application/x-ndjson");
  const lines = (await streamed.text()).trim().split("\n").map((l) => JSON.parse(l) as { type: string; stage?: string; status?: number; url?: string });
  expect(lines.filter((l) => l.type === "stage").map((l) => l.stage)).toEqual(["preparing", "building", "checking", "going_live"]);
  expect(lines.at(-1)).toMatchObject({ type: "result", status: 200, url: `https://${slug}.sites.example` });
  const plain = await page.request.post(publishUrl, { data: { slug }, headers: { origin } });
  expect(await plain.json()).toMatchObject({ url: `https://${slug}.sites.example` });

  // The connection drops after "going live" (the publish still finishes on the server): the dialog
  // checks before saying anything, and finds the site online.
  await page.route("**/publish", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const real = await route.fetch();
    const cut = (await real.text()).split("\n").filter((l) => l.includes('"stage"')).join("\n") + "\n";
    await route.fulfill({ status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8" }, body: cut });
  });
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  await page.getByRole("button", { name: "Publish my latest changes" }).click();
  await expect(page.getByText("We lost the connection. Checking whether your site went online")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible({ timeout: 20_000 });
});

test("a publish can be closed while it runs", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Start a new site" }).click();
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill("Adama Tailor");
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();
  // Hold the answer back to see the dialog while the publish runs.
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/publish", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const real = await route.fetch();
    const body = await real.text();
    await held;
    await route.fulfill({ status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8" }, body });
  });
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Publish your site" });
  await dialog.getByLabel("Your site's address").fill(`adama-tailor-${Date.now().toString(36)}`);
  await dialog.getByRole("button", { name: "Publish now" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Publishing your site... this usually takes less than a minute.");
  await expectNoSeriousA11yIssues(page);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  release();
  await expect(page.getByText("Live at")).toBeVisible();
});
