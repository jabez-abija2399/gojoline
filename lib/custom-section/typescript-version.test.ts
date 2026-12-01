import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const json = (path: string) => JSON.parse(readFileSync(path, "utf8")) as { devDependencies?: Record<string, string>; packages?: Record<string, { version?: string }> };

describe("the special-section checker's TypeScript", () => {
  it("is the same exact version on Gojoline's server and in the site template's build", () => {
    const app = json("package.json").devDependencies?.typescript;
    const site = json("templates/site/package.json").devDependencies?.typescript;
    expect(app).toMatch(/^\d+\.\d+\.\d+$/);
    expect(site).toBe(app);
    expect(json("package-lock.json").packages?.["node_modules/typescript"]?.version).toBe(app);
    expect(json("templates/site/package-lock.json").packages?.["node_modules/typescript"]?.version).toBe(app);
  });
});
