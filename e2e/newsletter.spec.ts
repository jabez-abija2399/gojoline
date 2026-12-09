import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { buildFirst, expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

/** Signs in, builds a site from one message and publishes it. Returns the project id. */
async function publishedSite(page: Page, info: TestInfo): Promise<string> {
  await page.getByRole("button", { name: "Start a new site" }).click();
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill("Bole Buna");
  await chat.press("Enter");
  await buildFirst(page);
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();
  const projectId = page.url().split("/").pop()!;
  await page.getByRole("button", { name: /^Publish( changes)?$/ }).click();
  await expect(page.getByLabel("Your site's address")).toHaveValue(/\w/);
  await page.getByLabel("Your site's address").fill(`nl-${info.project.name}-${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Publish now" }).click();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  return projectId;
}

test("a visitor's email joins the owner's list only after the link in the confirmation email, and can leave", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  await signIn(page);
  const projectId = await publishedSite(page, info);
  expect((await page.request.post("/api/test/answers", { data: { projectId, count: 1, signup: true } })).status()).toBe(200);
  const { siteKey, origin } = (await (await page.request.get(`/api/test/site?projectId=${projectId}`)).json()) as { siteKey: string; origin: string };
  const visitor = `reader-${info.project.name}-${Date.now()}@example.com`;
  const exported = async () => (await page.request.get(`/api/projects/${projectId}/submissions/export`)).text();

  const res = await page.request.post(`/api/public/sites/${projectId}/forms/letter`, {
    headers: { Origin: origin, "x-site-key": siteKey, "Content-Type": "application/json", "X-Real-IP": "10.8.0.1" },
    data: { answers: { email: visitor }, lang: "am", _hp: "", _ms: 5000 },
  });
  expect(res.status()).toBe(201);
  expect(await res.json()).toEqual({ ok: true, confirm: true });
  // Nothing on the owner's list yet.
  expect(await exported()).not.toContain(visitor);

  const mail = (await (await page.request.get(`/api/test/email?to=${encodeURIComponent(visitor)}`)).json()) as { text: string };
  const confirm = /https?:\/\/[^\s]+\/am\/subscription\?a=confirm&t=[\w-]{43}/.exec(mail.text)![0];
  const leave = /https?:\/\/[^\s]+\/am\/subscription\?a=leave&t=[\w-]{43}/.exec(mail.text)![0];

  // The visitor opens the link in another browser (no Gojoline account) and presses the button.
  const ctx = await browser.newContext();
  const reader = await ctx.newPage();
  await reader.goto(new URL(confirm).pathname + new URL(confirm).search);
  await expect(reader.getByRole("heading", { name: "ምዝገባዎን ያረጋግጡ", level: 1 })).toBeVisible();
  await expect(reader.getByText(/r•••@example\.com/)).toBeVisible();
  await expectNoHorizontalScroll(reader);
  await expectNoSeriousA11yIssues(reader);
  // The language switch keeps the link working.
  await reader.getByRole("link", { name: "English", exact: true }).click();
  await expect(reader.getByRole("heading", { name: "Confirm your subscription", level: 1 })).toBeVisible();
  await expect(reader.getByText("Didn't sign up? Close this page; nothing happens.")).toBeVisible();
  await reader.getByRole("button", { name: "Yes, subscribe me" }).click();
  await expect(reader.getByRole("heading", { name: "You're subscribed", level: 1 })).toBeVisible();
  await expect(reader).toHaveURL(/\/en\/subscription\?done=confirmed/);
  expect(reader.url()).not.toContain("t=");
  // The site's address comes back signed, with a way back to it.
  const host = new URL(origin).host;
  await expect(reader.getByRole("link", { name: `Back to ${host}` })).toHaveAttribute("href", `https://${host}`);
  // Changed by hand, the name is not shown.
  await reader.goto(reader.url().replace(/s=[^&]+/, "s=evil.example"));
  await expect(reader.getByRole("heading", { name: "You're subscribed", level: 1 })).toBeVisible();
  await expect(reader.getByText("evil.example")).toHaveCount(0);
  expect(await exported()).toContain(visitor);

  // The same link a second time does nothing more.
  await reader.goto(new URL(confirm).pathname + new URL(confirm).search);
  await expect(reader.getByRole("heading", { name: "ይህ ሊንክ ከእንግዲህ አይሠራም", level: 1 })).toBeVisible();
  await expect(reader.getByText("አስቀድመው ካረጋገጡ በዝርዝሩ ላይ ነዎት።", { exact: false })).toBeVisible();

  // Unsubscribing takes the address off the owner's list.
  await reader.goto(new URL(leave).pathname + new URL(leave).search);
  await reader.getByRole("button", { name: "ከዝርዝሩ አውጡኝ" }).click();
  await expect(reader.getByRole("heading", { name: "ምዝገባዎ ቆሟል", level: 1 })).toBeVisible();
  expect(await exported()).not.toContain(visitor);
  await ctx.close();
});
