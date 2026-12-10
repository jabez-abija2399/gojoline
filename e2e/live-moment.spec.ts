import { expect, test } from "@playwright/test";
import { buildFirst, expectNoHorizontalScroll, expectNoSeriousA11yIssues, signIn } from "./helpers";

// The moment after publishing (2026-12-10): the address big, Telegram first, WhatsApp, copy, and a QR code.
test("after publishing, the owner can share the address and get a QR code", async ({ page, context }, info) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
  await signIn(page, { lang: "en" });
  await page.getByRole("button", { name: "Start a new site" }).click();
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill("Bole Bakery");
  await chat.press("Enter");
  await buildFirst(page, "en");
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();

  const slug = `bole-share-${Date.now().toString(36)}-${info.project.name}`;
  await page.getByRole("banner").getByRole("button", { name: /^Publish/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Your site's address").fill(slug);
  await dialog.getByRole("button", { name: "Publish now" }).click();
  await expect(dialog.getByRole("heading", { name: "Your site is live!" })).toBeFocused();

  // The address, big; Telegram and WhatsApp carry it with a short message.
  const host = `${slug}.sites.example`;
  await expect(dialog.getByText(host, { exact: true })).toBeVisible();
  const url = encodeURIComponent(`https://${host}`);
  await expect(dialog.getByRole("link", { name: /^Share on Telegram/ })).toHaveAttribute("href", new RegExp(`^https://t\\.me/share/url\\?url=${url.replace(/\./g, "\\.")}&text=Visit%20`));
  await expect(dialog.getByRole("link", { name: /^Share on WhatsApp/ })).toHaveAttribute("href", new RegExp(`^https://wa\\.me/\\?text=Visit%20.*${url.replace(/\./g, "\\.")}$`));
  // The owner's own "Open" doesn't count as a visit.
  await expect(dialog.getByRole("link", { name: /^Open my site/ })).toHaveAttribute("href", `https://${host}/#me`);

  await dialog.getByRole("button", { name: "Copy link" }).click();
  await expect(dialog.getByRole("button", { name: "Copied" })).toBeVisible();

  // Full screen on phones, no sideways scroll, nothing for screen readers to trip on.
  if (info.project.name === "mobile") {
    const box = (await dialog.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(359);
  }
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yIssues(page);

  // The QR code loads only when asked for, and the poster can be downloaded.
  await expect(dialog.getByRole("img", { name: /QR code that opens/ })).toHaveCount(0);
  await dialog.getByText("QR code for your door or menu").click();
  await expect(dialog.getByRole("img", { name: `QR code that opens ${host}` })).toBeVisible();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download poster" }).click();
  expect((await download).suggestedFilename()).toMatch(/-qr\.png$/);
  await expectNoSeriousA11yIssues(page);

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});
