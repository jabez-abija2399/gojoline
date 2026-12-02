/**
 * Checks a built site before it goes public. Generated sites must be static pages with our
 * own bundled script only: no inline or third-party scripts, frames, plugin objects,
 * javascript: links, redirects, forms posting elsewhere or password fields.
 */
export interface ScanIssue {
  file: string;
  rule: string;
  detail: string;
  /** Where the owner can find it: the page ("/menu") and the section's id, when known. */
  page?: string;
  section?: string;
}

/** A start tag as a browser reads it: lower-case name and attribute names, values with character references decoded. */
export interface HtmlTag {
  name: string;
  attrs: [name: string, value: string][];
  index: number;
  /** Raw content of a script or style element (never parsed as tags). */
  text?: string;
  /** The id of the innermost <section> the tag is in. */
  section?: string;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", plus: "+", sol: "/", colon: ":", period: ".", comma: ",", semi: ";", equals: "=", lowbar: "_", hyphen: "-", dash: "-", num: "#", tab: "\t", newline: "\n" };

/** Character references in an attribute value, decoded (numeric always; the common named ones). */
export function decodeEntities(v: string): string {
  return v.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (m, ref: string) => {
    if (ref[0] === "#") {
      const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "�";
    }
    return NAMED[ref.toLowerCase()] ?? m;
  });
}

/** Elements whose content is text, never tags (an "<div itemprop>" inside them is not an element). */
const RAW_TEXT = new Set(["script", "style", "textarea", "title", "xmp", "plaintext"]);

/**
 * Every start tag of an HTML document, read the way the HTML parser does: comments skipped, tag
 * and attribute names lower-cased, "/" between attributes, unquoted values, quoted values holding
 * ">", and character references in values. Script and style contents come back as text.
 */
export function htmlTags(html: string): HtmlTag[] {
  const out: HtmlTag[] = [];
  const sections: string[] = [];
  // How deep inside svg or math (foreign content) the reader is.
  let foreign = 0;
  const n = html.length;
  const space = (c: string | undefined) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";
  let i = 0;
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt === -1) break;
    i = lt + 1;
    if (html.startsWith("!--", i)) {
      // "<!-->" and "<!--->" end at once; otherwise at the first "-->" (or "--!>").
      if (html.startsWith(">", i + 3)) i += 4;
      else if (html.startsWith("->", i + 3)) i += 5;
      else {
        const ends = [html.indexOf("-->", i + 3), html.indexOf("--!>", i + 3)].filter((x) => x !== -1);
        const end = ends.length ? Math.min(...ends) : -1;
        i = end === -1 ? n : end + (html.startsWith("--!>", end) ? 4 : 3);
      }
      continue;
    }
    const c = html[i];
    if (c === "!" || c === "?") {
      const end = html.indexOf(">", i);
      i = end === -1 ? n : end + 1;
      continue;
    }
    const closing = c === "/";
    if (closing) i++;
    if (!/[a-z]/i.test(html[i] ?? "")) continue;
    let j = i;
    while (j < n && !space(html[j]) && html[j] !== "/" && html[j] !== ">") j++;
    const name = html.slice(i, j).toLowerCase();
    const attrs: [string, string][] = [];
    // Attributes, until ">" (end tags' attributes are read and dropped, as browsers do).
    while (j < n) {
      while (j < n && (space(html[j]) || html[j] === "/")) j++;
      if (j >= n || html[j] === ">") break;
      let k = j + 1;
      while (k < n && !space(html[k]) && html[k] !== "/" && html[k] !== ">" && html[k] !== "=") k++;
      const attr = html.slice(j, k).toLowerCase();
      j = k;
      while (j < n && space(html[j])) j++;
      let value = "";
      if (html[j] === "=") {
        j++;
        while (j < n && space(html[j])) j++;
        const q = html[j];
        if (q === '"' || q === "'") {
          const end = html.indexOf(q, j + 1);
          value = html.slice(j + 1, end === -1 ? n : end);
          j = end === -1 ? n : end + 1;
        } else {
          k = j;
          while (k < n && !space(html[k]) && html[k] !== ">") k++;
          value = html.slice(j, k);
          j = k;
        }
      }
      attrs.push([attr, decodeEntities(value)]);
    }
    const selfClosing = html[j - 1] === "/";
    i = j + 1;
    if (closing) {
      if (name === "section") sections.pop();
      if ((name === "svg" || name === "math") && foreign > 0) foreign--;
      continue;
    }
    const tag: HtmlTag = { name, attrs, index: lt, ...(sections.length ? { section: sections[sections.length - 1] } : {}) };
    if (name === "section") sections.push(attrs.find(([a]) => a === "id")?.[1] ?? "");
    if ((name === "svg" || name === "math") && !selfClosing) foreign++;
    // Inside svg and math, title and style hold markup like any element (only script stays text).
    if (RAW_TEXT.has(name) && (foreign === 0 || name === "script")) {
      const end = html.toLowerCase().indexOf(`</${name}`, i);
      tag.text = html.slice(i, end === -1 ? n : end);
      i = end === -1 ? n : end;
    }
    out.push(tag);
  }
  return out;
}

export interface ScanOptions {
  /** Origins forms may post to (the Gojoline Data API). */
  allowedFormOrigins?: string[];
}

export const MAX_FILE_BYTES = 2_000_000;
export const MAX_TOTAL_BYTES = 15_000_000;
/**
 * The only files a published site may contain. Anything else (api/, vercel.json, middleware,
 * config or data files) could turn into server code or routing rules on the host.
 */
const ALLOWED_PATHS = [
  /^(?:[a-z0-9-]+\/)*index\.html$/,
  /^assets\/[\w.-]+\.(?:js|css)$/,
  /^fonts\/[\w.-]+\.woff2$/,
  /^images\/[\w.-]+\.(?:webp|png|jpe?g|avif)$/,
  // Sample photos from the template's own library.
  /^stock\/[a-z0-9-]+\.webp$/,
  /^favicon\.svg$/,
  /^sitemap\.xml$/,
  /^robots\.txt$/,
];

function snippet(text: string, index: number) {
  return text.slice(Math.max(0, index - 20), index + 60).replace(/\s+/g, " ");
}

/** A tag's attributes by real name (the first of a repeated name wins, as in browsers). */
function attributes(attrs: string): { map: Map<string, string>; repeated: boolean } {
  const map = new Map<string, string>();
  let repeated = false;
  for (const a of attrs.matchAll(/(?:^|\s)([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const name = a[1]!.toLowerCase();
    if (map.has(name)) repeated = true;
    else map.set(name, a[2] ?? a[3] ?? a[4] ?? "");
  }
  return { map, repeated };
}

/** Attributes that hold a URL a browser may navigate to or run. */
const URL_ATTRS = new Set(["href", "src", "action", "formaction", "xlink:href", "poster", "data", "background", "cite"]);
const SCRIPT_URL = /^(?:javascript|vbscript):|^data:text\/html/i;

function scanHtml(file: string, html: string, opts: ScanOptions, issues: ScanIssue[]) {
  const add = (rule: string, index: number) => issues.push({ file, rule, detail: snippet(html, index) });
  let dataBlocks = 0;
  for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
    const { map, repeated } = attributes(m[1] ?? "");
    const src = map.get("src");
    const type = (map.get("type") ?? "").trim().toLowerCase();
    // Data blocks are never executed (and CSP blocks inline scripts anyway): structured data
    // for search engines, and once per page the page's own content for hydration. Exact
    // attributes only, no repeats, and the content must be JSON.
    if (!src && !repeated && (type === "application/ld+json" || (type === "application/json" && map.get("id") === "site-data"))) {
      const end = html.toLowerCase().indexOf("</script", m.index! + m[0].length);
      const body = end === -1 ? "" : html.slice(m.index! + m[0].length, end);
      let json = true;
      try {
        JSON.parse(body);
      } catch {
        json = false;
      }
      if (type === "application/json" && ++dataBlocks > 1) add("inline-script", m.index!);
      else if (!json) add("inline-script", m.index!);
      continue;
    }
    if (!src) add("inline-script", m.index!);
    else if (!/^\/assets\/[\w.-]+\.js$/.test(src)) add("external-script", m.index!);
  }
  for (const tag of ["iframe", "frame", "object", "embed", "applet", "base"]) {
    for (const m of html.matchAll(new RegExp(`<${tag}\\b`, "gi"))) add(`${tag}-tag`, m.index!);
  }
  // URL attributes read as the browser reads them (htmlTags: quoted or not, character references
  // decoded), with the characters a browser ignores in a scheme taken out: leading control characters
  // and spaces, tabs and newlines anywhere ("java\tscript:" runs).
  for (const tag of htmlTags(html)) {
    for (const [name, value] of tag.attrs) {
      if (URL_ATTRS.has(name) && SCRIPT_URL.test(value.replace(/[\u0000-\u0020]/g, ""))) add("script-url", tag.index);
    }
  }
  for (const m of html.matchAll(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh/gi)) add("meta-refresh", m.index!);
  for (const m of html.matchAll(/\son[a-z]+\s*=\s*["']/gi)) add("inline-handler", m.index!);
  for (const m of html.matchAll(/<input\b[^>]*type\s*=\s*["']?password/gi)) add("password-field", m.index!);
  for (const m of html.matchAll(/<form\b([^>]*)>/gi)) {
    const action = /\baction\s*=\s*["']([^"']*)["']/i.exec(m[1] ?? "")?.[1];
    if (action && !action.startsWith("/") && !(opts.allowedFormOrigins ?? []).some((o) => action.startsWith(o))) add("external-form", m.index!);
  }
}

/**
 * A special section's own script (assets/custom-<id>-<hash>.js) holds only its code: names that
 * reach code from strings, the page or Node never belong there. A tripwire behind the checker
 * (templates/site/scripts/custom-check.ts) and the CSP (no eval on published pages).
 */
const CUSTOM_CHUNK = /^assets\/custom-[a-z0-9-]+-[\w-]+\.js$/;
const CUSTOM_REACH = /\b(constructor|Function|globalThis|eval|__proto__|prototype|process|require|Reflect|getPrototypeOf|getOwnPropertyDescriptors?|fromCharCode|fromCodePoint|document|window|location|cookie|fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|localStorage|sessionStorage|Buffer|TextDecoder|crypto|queueMicrotask|Promise)\b/;

export function scanCustomChunk(file: string, js: string, issues: ScanIssue[]) {
  const m = CUSTOM_REACH.exec(js);
  if (m) issues.push({ file, rule: "custom-reach", detail: snippet(js, m.index) });
}

function scanJs(file: string, js: string, issues: ScanIssue[]) {
  if (CUSTOM_CHUNK.test(file)) scanCustomChunk(file, js, issues);
  // The bundle is our template plus agent-written sections; catch the obvious abuse patterns.
  const rules: [string, RegExp][] = [
    ["password-field", /type\s*:\s*["']password["']/],
    ["eval", /\beval\s*\(|new\s+Function\s*\(/],
    ["remote-script", /createElement\(\s*["']script["']\s*\)/],
    // Assignments only (React itself compares `location.href == ...`).
    ["redirect", /\blocation\s*(?:\.\s*href)?\s*=(?!=)|\blocation\.(?:assign|replace)\(|\bwindow\.open\(/],
    // Sites share a parent domain with others (and the app): no cookies at all from site code.
    ["cookie", /\bdocument\s*\.\s*cookie\b|\bcookieStore\b/],
    // A test build of the site template (GOJO_HYDRATION_CHECK=1: its hydration check and Preact's
    // debug checks) is never published.
    ["test-build", /Hydration mismatch|Undefined component passed to createElement/],
  ];
  for (const [rule, re] of rules) {
    const m = re.exec(js);
    if (m) issues.push({ file, rule, detail: snippet(js, m.index) });
  }
}

/**
 * CSS as the browser reads it: comments dropped and escapes decoded (`\50\49\4e` is "PIN", `con\74ent`
 * is `content`), so checks see what the page would draw. An escape that stands for a quote or a
 * backslash stays escaped, so strings still end where the browser ends them.
 */
export function decodeCssEscapes(css: string): string {
  return css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "").replace(/\\(?:([0-9a-fA-F]{1,6})[ \t\n\f]?|\r\n|([\s\S]))/g, (m, hex: string | undefined, ch: string | undefined) => {
    if (hex === undefined) return ch === undefined || ch === "\n" || ch === "\f" ? "" : ch === '"' || ch === "'" || ch === "\\" ? m : ch;
    const code = parseInt(hex, 16);
    const c = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "�";
    return c === '"' || c === "'" || c === "\\" ? `\\${c}` : c;
  });
}

/** The strings a stylesheet draws with `content:` (and `--x-content:`), escapes decoded. */
export function cssContentWords(css: string): string[] {
  const decoded = decodeCssEscapes(css);
  return [...decoded.matchAll(/content\s*:\s*(?:"((?:[^"\\]|\\[\s\S]){0,500})"|'((?:[^'\\]|\\[\s\S]){0,500})')/gi)].map((m) => (m[1] ?? m[2] ?? "").replace(/\\([\s\S])/g, "$1"));
}

/** What the built stylesheets (assets/*.css) would draw with `content:`, as the browser reads them. */
export function builtCssContentStrings(files: { path: string; data: Buffer }[]): string[] {
  return files.filter((f) => /^assets\/[\w.-]+\.css$/.test(f.path)).flatMap((f) => cssContentWords(f.data.toString("utf8")));
}

/** The built stylesheets as the browser reads them (for checks on what they target). */
export function builtCss(files: { path: string; data: Buffer }[]): string {
  return files
    .filter((f) => /^assets\/[\w.-]+\.css$/.test(f.path))
    .map((f) => decodeCssEscapes(f.data.toString("utf8")))
    .join("\n");
}

export function scanBuiltSite(files: { path: string; data: Buffer }[], opts: ScanOptions = {}): ScanIssue[] {
  const issues: ScanIssue[] = [];
  let total = 0;
  if (!files.some((f) => f.path === "index.html")) issues.push({ file: "index.html", rule: "missing-index", detail: "" });
  for (const f of files) {
    total += f.data.length;
    if (f.path.includes("..") || f.path.startsWith("/")) issues.push({ file: f.path, rule: "bad-path", detail: "" });
    if (!ALLOWED_PATHS.some((re) => re.test(f.path))) issues.push({ file: f.path, rule: "file-type", detail: "" });
    if (f.data.length > MAX_FILE_BYTES) issues.push({ file: f.path, rule: "file-too-large", detail: String(f.data.length) });
    if (f.path.endsWith(".html")) scanHtml(f.path, f.data.toString("utf8"), opts, issues);
    else if (f.path.endsWith(".js")) scanJs(f.path, f.data.toString("utf8"), issues);
    else if (f.path.endsWith(".svg") && /<script\b|\son[a-z]+\s*=|javascript:/i.test(f.data.toString("utf8"))) {
      issues.push({ file: f.path, rule: "svg-script", detail: "" });
    }
  }
  if (total > MAX_TOTAL_BYTES) issues.push({ file: "*", rule: "site-too-large", detail: String(total) });
  return issues;
}

/** Security headers for every published site (served by the host from vercel.json). */
export function publishedSiteHeaders(opts: { dataApiOrigin?: string } = {}) {
  const api = opts.dataApiOrigin ? ` ${opts.dataApiOrigin}` : "";
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    // No outside images: they could carry typed-in data away (an image URL is a request).
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${api}`,
    `form-action 'self'${api}`,
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "upgrade-insecure-requests",
  ].join("; ");
  return [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
    { key: "Strict-Transport-Security", value: "max-age=63072000" },
  ];
}
