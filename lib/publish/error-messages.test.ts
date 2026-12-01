import { describe, expect, it } from "vitest";
import { getMessages } from "@/lib/i18n";
import { publishErrorText, publishWhereOf } from "./error-text";
import type { PublishError } from "./service";

// Every refusal the publish API can give has its own words in both languages: an unknown code
// falls back to "didn't work this time", which hid the plan limit on 2026-11-20.
const CODES: PublishError[] = ["not_found", "no_version", "unverified", "slug_format", "slug_reserved", "slug_taken", "busy", "taken_down", "build_failed", "blocked", "plan_limit", "unfinished", "form_invalid", "paused", "disk_full", "failed", "review_pending", "review_rejected", "review_markup", "ordering_restricted", "anchors"];

describe("publish error messages", () => {
  for (const lang of ["en", "am"] as const) {
    it(`has a message for every publish error (${lang})`, () => {
      const t = getMessages(lang).builder.publishErrors as Record<string, string>;
      for (const code of CODES) expect(t[code], code).toBeTruthy();
      expect(t.planLimitLink).toBeTruthy();
    });
  }

  it("says the page and section review markup was found in", () => {
    const t = getMessages("en").builder.publishErrors as Record<string, string>;
    expect(publishErrorText(t, "review_markup", publishWhereOf({ page: "/menu", section: "specials" }))).toContain("the “specials” section on the page /menu");
    expect(publishErrorText(t, "review_markup", publishWhereOf({ page: "/" }))).toContain("(on the page /)");
    expect(publishErrorText(t, "nonsense")).toBe(t.failed);
    expect(publishErrorText(t, "anchors", publishWhereOf({ page: "/menu", section: "reviews" }))).toBe("Two sections on the page /menu are both called “reviews”. Ask in the chat to rename one of them, then publish again.");
    expect(publishWhereOf("x")).toBeUndefined();
  });
});
