// Which tests a change needs (scripts/changed-tests.mjs). Pure, for tests: no git, no files.
//
// Unit tests follow imports (Vitest's --changed does that), but end-to-end specs reach the app over
// HTTP, so a change to components/builder can't be traced to builder.spec.ts by imports. This maps
// the app's areas to the specs that cover them instead. Keep it current when adding a spec or an area.

/** A change to one of these can break any page: every spec runs. */
export const EVERYTHING = [
  /^package(-lock)?\.json$/,
  /^next\.config\./,
  /^playwright\.config\./,
  /^tsconfig\.json$/,
  /^proxy\.ts$|^middleware\.ts$/,
  /^app\/layout\.tsx$/,
  /^app\/\[lang\]\/layout\.tsx$/,
  /^app\/globals\.css$/,
  /^lib\/db\//,
  /^drizzle\//,
  /^brand\//,
  /^lib\/i18n\/(?!messages\/)/,
  /^lib\/(server|security|utils\.ts|lock\.ts|rate-limit)/,
  /^components\/ui\//,
  /^scripts\/build-lite\.mjs$/,
];

const BUILDER = ["builder", "builder-js", "build-progress", "cost-hint", "first-build-preview", "live-state", "live-moment"];
const SITE = ["templates", "special-sections", "site-early-paint", "site-fonts", "site-cards", "blocks", "publish", "download"];
const DASHBOARD = ["dashboard", "site-dashboard"];
const MONEY = ["billing", "credits", "upgrade", "pricing"];

/** The first folder that names an area (lib/telegram/x.ts → "telegram") mapped to the specs covering it. */
export const AREAS = {
  admin: ["admin-posts", "admin-telegram"],
  agent: BUILDER,
  analytics: ["analytics", "site-dashboard"],
  auth: ["auth"],
  "sign-in": ["auth"],
  availability: ["bookings"],
  billing: MONEY,
  subscription: MONEY,
  pricing: ["pricing"],
  bookings: ["bookings"],
  build: BUILDER,
  builder: BUILDER,
  chat: BUILDER,
  projects: [...BUILDER, ...DASHBOARD],
  providers: [...BUILDER, "publish"],
  claim: ["publish", "live-moment"],
  claims: ["publish", "live-moment"],
  cloud: ["site-dashboard", "orders", "bookings"],
  components: ["components-page"],
  "registry-page": ["components-page"],
  "custom-section": ["special-sections"],
  cv: ["templates"],
  dashboard: DASHBOARD,
  "site-info": ["site-dashboard"],
  nudges: DASHBOARD,
  demos: ["demos"],
  feedback: ["feedback"],
  growth: ["growth", "sources-kit"],
  guide: ["guide"],
  landing: ["landing"],
  "lite-home": ["landing"],
  showcase: ["landing"],
  "website-for": ["landing"],
  waitlist: ["beta"],
  legal: ["landing"],
  orders: ["orders"],
  posts: ["admin-posts", "newsletter"],
  publish: ["publish", "live-moment", "download", "special-sections"],
  sites: ["publish", "site-dashboard"],
  public: ["site-dashboard", "orders", "bookings", "reviews"],
  pwa: ["pwa"],
  reviews: ["reviews"],
  safety: ["safety"],
  report: ["safety"],
  reports: ["safety"],
  telegram: ["telegram", "admin-telegram", "build-progress"],
  template: SITE,
  templates: SITE,
  site: SITE,
  track: ["analytics"],
  visits: ["analytics", "site-dashboard"],
  observability: ["landing"],
};

/** Folders that only group areas: skip them to find the area name. */
const GROUPS = new Set(["lib", "components", "app", "api", "[lang]", "e2e"]);

/** The area a path belongs to (null for files outside any area). */
export function areaOf(path) {
  if (path.startsWith("templates/site/")) return "site";
  // Message catalogs: the area is in the file name (dashboard-en.ts → dashboard; en.ts → every page's words).
  const messages = /^lib\/i18n\/messages\/([a-z-]+?)(-(en|am))?\.ts$/.exec(path);
  if (messages) return messages[1] === "en" || messages[1] === "am" ? "landing" : messages[1];
  for (const part of path.split("/").slice(0, -1)) if (!GROUPS.has(part)) return part.replace(/^\(|\)$/g, "");
  return null;
}

/**
 * The end-to-end specs (names without .spec.ts) a set of changed paths needs, or "all".
 * `specs`: every spec name; `imports`: for each helper file in e2e/, the specs that import it.
 */
export function specsFor(paths, specs, imports = {}) {
  if (paths.some((p) => EVERYTHING.some((re) => re.test(p)))) return "all";
  const out = new Set();
  const add = (name) => specs.includes(name) && out.add(name);
  for (const p of paths) {
    const spec = /^e2e\/([^/]+)\.spec\.ts$/.exec(p);
    if (spec) {
      add(spec[1]);
      continue;
    }
    if (p.startsWith("e2e/")) {
      for (const s of imports[p] ?? []) add(s);
      continue;
    }
    const area = areaOf(p);
    if (!area) continue;
    for (const s of AREAS[area] ?? []) add(s);
    // A spec named after the area or the file (lib/newsletter.ts → newsletter.spec.ts).
    add(area);
    add(p.split("/").pop().replace(/\.(test\.)?[a-z]+$/, ""));
  }
  return [...out].sort();
}
