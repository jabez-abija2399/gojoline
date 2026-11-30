import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yIssues, signIn } from "./helpers";

test("publish a site, then publish changes to the same address", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Start a new site" }).click();
  await expect(page.getByRole("button", { name: "Publish", exact: true })).toBeDisabled();
  const chat = page.getByRole("textbox", { name: "Your message" });
  await chat.fill("Bole Bakery");
  await chat.press("Enter");
  await expect(page.getByText("Saved as version 1").first()).toBeVisible();

  await page.getByRole("button", { name: "Publish", exact: true }).click();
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
  await dialog.getByRole("button", { name: "Publish now" }).click();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();
  await expect(page.getByText(`https://${slug}.sites.example`).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeFocused();
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("Live at")).toBeVisible();

  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByLabel("Your site's address")).toHaveCount(0);
  await expect(page.getByRole("dialog").getByText(`https://${slug}.sites.example`)).toBeVisible();
  // The own-address guide: .et from ethio telecom, .com from a seller, then connect.
  await page.getByRole("dialog").getByText("How to get your own address").click();
  await expect(page.getByRole("dialog").getByText(/whois\.ethiotelecom\.et/)).toBeVisible();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Open ethio telecom's portal" })).toHaveAttribute("href", "https://myportal.ethiotelecom.et");
  await expectNoSeriousA11yIssues(page);
  await page.getByRole("button", { name: "Publish my latest changes" }).click();
  await expect(page.getByRole("heading", { name: "Your site is live!" })).toBeVisible();
});
