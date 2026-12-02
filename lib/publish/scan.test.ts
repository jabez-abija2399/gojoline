import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { publishedSiteHeaders, scanBuiltSite } from "./scan";

const f = (path: string, text: string) => ({ path, data: Buffer.from(text) });
const good = `<!doctype html><html><head><script type="module" crossorigin src="/assets/index-AbC1.js"></script></head><body><a href="/menu">Menu</a><a href="tel:+251911">Call</a></body></html>`;

describe("scanBuiltSite", () => {
  it("accepts a normal built site", () => {
    expect(
      scanBuiltSite([f("index.html", good), f("menu/index.html", good), f("assets/index-AbC1.js", "console.log(1)"), f("assets/index.css", "a{}"), f("fonts/noto.woff2", ""), f("robots.txt", ""), f("sitemap.xml", ""), f("favicon.svg", "<svg></svg>")]),
    ).toEqual([]);
  });

  it.each([
    ["inline-script", `<script>alert(1)</script>`],
    ["external-script", `<script src="https://evil.example/x.js"></script>`],
    ["iframe-tag", `<iframe src="https://bank.example"></iframe>`],
    ["script-url", `<a href="javascript:alert(1)">x</a>`],
    // What browsers still run: tabs and newlines inside the scheme, control characters and spaces
    // before it, character references, any case, other URL attributes (security review 2026-12-02).
    ["script-url", `<a href="java\tscript:alert(1)">x</a>`],
    ["script-url", `<a href="java\nscr\ript:alert(1)">x</a>`],
    ["script-url", `<a href="\x01 javascript:alert(1)">x</a>`],
    ["script-url", `<a href="java&#x09;script:alert(1)">x</a>`],
    ["script-url", `<a href="&#106;avascript:alert(1)">x</a>`],
    ["script-url", `<a href="JaVaScRiPt:alert(1)">x</a>`],
    ["script-url", `<a href=javascript:alert(1)>x</a>`],
    ["script-url", `<svg><a xlink:href="javascript:alert(1)">x</a></svg>`],
    ["script-url", `<video poster="javascript:alert(1)"></video>`],
    ["script-url", `<button formaction="vbscript:x">x</button>`],
    ["script-url", `<a href=" data:text/html,<b>x</b>">x</a>`],
    ["meta-refresh", `<meta http-equiv="refresh" content="0;url=https://evil.example">`],
    ["inline-handler", `<img src="/a.png" onerror="alert(1)">`],
    ["password-field", `<input type="password" name="pin">`],
    ["external-form", `<form action="https://evil.example/collect"><input name="x"></form>`],
    ["base-tag", `<base href="https://evil.example/">`],
  ])("flags %s", (rule, html) => {
    const issues = scanBuiltSite([f("index.html", good.replace("<body>", `<body>${html}`))]);
    expect(issues.map((i) => i.rule)).toContain(rule);
  });

  it("allows JSON-LD data blocks but not other inline scripts", () => {
    const html = good.replace("<body>", `<body><script type="application/ld+json">{"@type":"LocalBusiness"}</script>`);
    expect(scanBuiltSite([f("index.html", html)])).toEqual([]);
    const sneaky = good.replace("<body>", `<body><script type="text/javascript">alert(1)</script>`);
    expect(scanBuiltSite([f("index.html", sneaky)]).map((i) => i.rule)).toContain("inline-script");
  });

  it("allows forms that post to the Data API", () => {
    const html = good.replace("<body>", `<body><form action="https://api.gojoline.com/sites/1/forms"></form>`);
    expect(scanBuiltSite([f("index.html", html)], { allowedFormOrigins: ["https://api.gojoline.com"] })).toEqual([]);
  });

  it("flags password fields and eval in the bundle, scripts in SVGs and odd files", () => {
    const rules = scanBuiltSite([
      f("index.html", good),
      f("assets/a.js", `createElement("input",{type:"password"})`),
      f("assets/b.js", `eval("x")`),
      f("favicon.svg", `<svg onload="alert(1)"></svg>`),
      f("run.php", "<?php ?>"),
    ]).map((i) => i.rule);
    expect(rules).toEqual(expect.arrayContaining(["password-field", "eval", "svg-script", "file-type"]));
  });

  it.each(["vercel.json", "api/x.js", "middleware.js", ".vercel/output/config.json", "data.json", "assets/../x.js", "sub/page.js"])("only allows known file paths: rejects %s", (path) => {
    const rules = scanBuiltSite([f("index.html", good), f(path, "{}")]).map((i) => i.rule);
    expect(rules).toContain(path.includes("..") ? "bad-path" : "file-type");
  });

  it("lets ordinary links through the script-URL check", () => {
    const html = good.replace("<body>", `<body><a href="/javascript-tips">x</a><a href="https://example.com/?q=javascript:">y</a><img src="/stock/a.webp" alt="javascript: a talk">`);
    expect(scanBuiltSite([f("index.html", html)])).toEqual([]);
  });

  it("refuses a test build's hydration check (it must never be published)", () => {
    for (const js of [`console.error(\`Hydration mismatch: \${p}\`)`, `throw new Error("Undefined component passed to createElement()")`]) {
      expect(scanBuiltSite([f("index.html", good), f("assets/index-AbC1.js", js)]).map((i) => i.rule)).toContain("test-build");
    }
  });

  it("does not mistake comparisons for redirects", () => {
    expect(scanBuiltSite([f("index.html", good), f("assets/a.js", "n=typeof t.contentWindow.location.href==`string`")])).toEqual([]);
  });

  it("flags cookies set from site code", () => {
    expect(scanBuiltSite([f("index.html", good), f("assets/a.js", 'document.cookie="x=1; domain=afridea.et"')]).map((i) => i.rule)).toContain("cookie");
    expect(scanBuiltSite([f("index.html", good), f("assets/a.js", "cookieStore.set('x','1')")]).map((i) => i.rule)).toContain("cookie");
  });

  it("flags redirects in the bundle", () => {
    expect(scanBuiltSite([f("index.html", good), f("assets/a.js", 'window.location.href="https://evil.example"')]).map((i) => i.rule)).toContain("redirect");
  });

  it("requires an index page", () => {
    expect(scanBuiltSite([f("about.html", good)]).map((i) => i.rule)).toContain("missing-index");
  });
});

describe("special sections' own scripts", () => {
  const page = { path: "index.html", data: Buffer.from('<!doctype html><script type="module" src="/assets/index-a.js"></script>') };
  const chunk = (js: string) => ({ path: "assets/custom-roast-steps-AbC-12_x.js", data: Buffer.from(js) });

  it("pass when they hold only their own code", () => {
    expect(scanBuiltSite([page, chunk('import{a as e}from"./index-a.js";function t({content:n}){return e(n)}export{t as default};')])).toEqual([]);
  });

  it.each(["Buffer.from([104])", "new TextDecoder()", "(()=>0).constructor", 'Function("x")', "globalThis.x", "eval(1)", "a.__proto__", "process.env", "String.fromCharCode(1)", "document.body", "fetch(u)"])("trip on %s", (js) => {
    expect(scanBuiltSite([page, chunk(js)]).map((i) => i.rule)).toContain("custom-reach");
  });

  it("leave the template's own scripts to their own rules", () => {
    expect(scanBuiltSite([page, { path: "assets/index-a.js", data: Buffer.from("class A{constructor(){}}") }])).toEqual([]);
  });
});

describe("publishedSiteHeaders", () => {
  it("never allows eval or Function on published pages (no 'unsafe-eval')", () => {
    const csp = publishedSiteHeaders().find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toMatch(/(^|; )script-src 'self'(;|$)/);
  });

  it("is a strict CSP that only adds the Data API origin", () => {
    const csp = publishedSiteHeaders({ dataApiOrigin: "https://api.gojoline.com" }).find((h) => h.key === "Content-Security-Policy")!.value;
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("form-action 'self' https://api.gojoline.com");
    expect(csp).toContain("frame-ancestors 'none'");
  });
});

describe("the site template's public folder", () => {
  it("holds only files a published site may contain (anything else would block every publish)", () => {
    const root = join(process.cwd(), "templates", "site", "public");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else files.push(relative(root, full).replace(/\\/g, "/"));
      }
    };
    walk(root);
    expect(files.length).toBeGreaterThan(0);
    const issues = scanBuiltSite([f("index.html", good), ...files.map((p) => f(p, ""))]);
    expect(issues.filter((i) => i.rule === "file-type")).toEqual([]);
  });
});

describe("page data blocks", () => {
  const page = (head: string) => [{ path: "index.html", data: Buffer.from(`<!doctype html><html><head>${head}</head><body><div id="root"></div></body></html>`) }];
  const rules = (head: string) => scanBuiltSite(page(head)).map((i) => i.rule);
  it("allows one JSON block with the page's own data and structured data", () => {
    expect(rules('<script type="application/json" id="site-data">{"a":1}</script><script type="application/ld+json">{"@type":"LocalBusiness"}</script>')).toEqual([]);
  });
  it("refuses lookalikes, repeats and blocks that aren't JSON", () => {
    expect(rules('<script data-type="application/json" data-id="site-data">alert(1)</script>')).toContain("inline-script");
    expect(rules('<script type="module" type="application/json" id="site-data">alert(1)</script>')).toContain("inline-script");
    expect(rules('<script type="application/json" id="site-data">{}</script><script type="application/json" id="site-data">{}</script>')).toContain("inline-script");
    expect(rules('<script type="application/json" id="site-data">alert(1)</script>')).toContain("inline-script");
    expect(rules('<script type="application/ld+json">alert(1)</script>')).toContain("inline-script");
  });
});

