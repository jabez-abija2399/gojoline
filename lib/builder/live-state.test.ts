import { describe, expect, it } from "vitest";
import { hasUnpublishedChanges } from "./live-state";

const v = (number: number, summary = "Make the title bigger") => ({ number, summary });

describe("hasUnpublishedChanges", () => {
  it("is false when nothing is live or nothing is saved", () => {
    expect(hasUnpublishedChanges([v(2), v(1)], null)).toBe(false);
    expect(hasUnpublishedChanges([], 1)).toBe(false);
  });

  it("is false when the newest version is the live one", () => {
    expect(hasUnpublishedChanges([v(3), v(2), v(1)], 3)).toBe(false);
  });

  it("is true when changes were saved after the live version", () => {
    expect(hasUnpublishedChanges([v(3), v(2), v(1)], 2)).toBe(true);
    expect(hasUnpublishedChanges([v(4, "block:faq"), v(3)], 3)).toBe(true);
  });

  it("is false after bringing back the live version, true after bringing back another", () => {
    expect(hasUnpublishedChanges([v(4, "restore:2"), v(3), v(2)], 2)).toBe(false);
    expect(hasUnpublishedChanges([v(4, "restore:1"), v(3), v(2), v(1)], 2)).toBe(true);
  });

  it("follows copies of copies: the same files as the live version are not a change", () => {
    // Live version 5 is itself a copy of 3; bringing back 3 again gives the same files.
    expect(hasUnpublishedChanges([v(6, "restore:3"), v(5, "restore:3"), v(4), v(3)], 5)).toBe(false);
    // 7 copies 5, which is live.
    expect(hasUnpublishedChanges([v(8, "restore:7"), v(7, "restore:5"), v(6), v(5)], 5)).toBe(false);
    // An owner who types "restore:2" as a message still made a change: only real copies count.
    expect(hasUnpublishedChanges([v(3, "restore:9"), v(2)], 2)).toBe(true);
  });
});
