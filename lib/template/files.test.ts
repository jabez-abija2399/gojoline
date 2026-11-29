import { describe, expect, it } from "vitest";
import { isVersionedPath } from "./files";

describe("isVersionedPath", () => {
  it("saves the owner's text files in versions", () => {
    expect(isVersionedPath("src/site.json")).toBe(true);
    expect(isVersionedPath("src/styles.css")).toBe(true);
  });

  // Regression: a photo's bytes saved as text broke saving a version (Postgres refuses \u0000).
  it("leaves photos to the asset store", () => {
    expect(isVersionedPath("public/images/1000004325.webp")).toBe(false);
    expect(isVersionedPath("public/images/a.png")).toBe(false);
  });

  it("refuses locked and unknown files", () => {
    expect(isVersionedPath("src/App.tsx")).toBe(false);
    expect(isVersionedPath("package.json")).toBe(false);
  });
});
