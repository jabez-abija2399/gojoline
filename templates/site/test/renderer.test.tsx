import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { REACT_IMPORTS } from "../scripts/custom-rules";
import { DEFAULT_RENDERER, rendererAliases, siteRenderer } from "../scripts/renderer";

/** Every `import { … } from "react…"` name in the site's code (types left out), by module. */
function reactImports(): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
  for (const file of walk("src")) {
    for (const m of readFileSync(file, "utf8").matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+"(react(?:-dom)?(?:\/[a-z]+)?)"/g)) {
      if (m[1]) continue;
      const names = m[2]!.split(",").map((n) => n.trim()).filter((n) => n && !n.startsWith("type "));
      const set = found.get(m[3]!) ?? new Set<string>();
      for (const n of names) set.add(n.split(/\s+as\s+/)[0]!);
      found.set(m[3]!, set);
    }
  }
  return found;
}

describe("the site's renderer", () => {
  it("is Preact unless a build asks for React, and React when Preact isn't installed (an old workspace)", () => {
    expect(DEFAULT_RENDERER).toBe("preact");
    expect(siteRenderer({}, () => true)).toBe("preact");
    expect(siteRenderer({ GOJO_SITE_RENDERER: "react" }, () => true)).toBe("react");
    expect(siteRenderer({ GOJO_SITE_RENDERER: "nonsense" }, () => true)).toBe(DEFAULT_RENDERER);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(siteRenderer({}, (name) => name !== "preact-render-to-string")).toBe("react");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("points React's modules at preact/compat's for Preact only, by exact name", () => {
    expect(rendererAliases("react")).toEqual([]);
    const aliases = rendererAliases("preact", false);
    const to = (id: string) => aliases.find((a) => (a.find as RegExp).test(id))?.replacement;
    expect(to("react")).toBe("preact/compat");
    expect(to("react-dom")).toBe("preact/compat");
    expect(to("react-dom/client")).toBe("preact/compat/client");
    expect(to("react-dom/server")).toBe("preact/compat/server");
    expect(to("react/jsx-runtime")).toMatch(/src\/lib\/preact-jsx\.ts$/);
    expect(to("react/jsx-dev-runtime")).toMatch(/src\/lib\/preact-jsx\.ts$/);
    expect(to("react-reveal")).toBeUndefined();
    // Test builds only: the client that reports hydration differences.
    expect(rendererAliases("preact", true).find((a) => (a.find as RegExp).test("react-dom/client"))?.replacement).toMatch(/src\/lib\/hydration-check\.ts$/);
  });

  it("has everything the site's code and special sections import from React", async () => {
    const modules: Record<string, Record<string, unknown>> = {
      react: await import("preact/compat"),
      "react-dom": await import("preact/compat"),
      "react-dom/client": await import("preact/compat/client"),
      "react-dom/server": await import("preact/compat/server"),
    };
    const imports = reactImports();
    imports.set("react", new Set([...(imports.get("react") ?? []), ...REACT_IMPORTS]));
    expect([...imports.keys()].every((m) => m in modules)).toBe(true);
    const missing = [...imports].flatMap(([m, names]) => [...names].filter((n) => modules[m]![n] === undefined).map((n) => `${m}: ${n}`));
    expect(missing).toEqual([]);
    expect(imports.get("react")!.size).toBeGreaterThan(10);
  });

  it("never writes a javascript: URL a browser would run (as React refused them; root test/site-script-urls.test.tsx: in the browser)", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const url of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", "\u0001 javascript:alert(1)"]) {
      const html = renderToString(
        <a href={url}>
          <img src={url} alt="" />
        </a>,
      );
      expect(html).not.toContain("alert(1)");
    }
    error.mockRestore();
  });

  it('writes spellCheck={false} as spellcheck="false", as React does (the payment reference field)', () => {
    expect(renderToString(<input spellCheck={false} />)).toMatch(/spellcheck="false"/i);
  });

  it("keeps React-only props out of the page", () => {
    const html = renderToString(
      <div>
        <p suppressHydrationWarning>© 2026</p>
        <select defaultValue="b" aria-label="Pick">
          <option value="a">A</option>
          <option value="b">B</option>
        </select>
      </div>,
    );
    expect(html).not.toMatch(/suppress|defaultvalue/i);
    expect(html).toMatch(/<option (value="b" selected|selected(="")? value="b")/);
  });
});
