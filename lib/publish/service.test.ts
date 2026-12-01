import { beforeEach, describe, expect, it } from "vitest";
import { MemoryCloudStore } from "@/lib/cloud/memory-store";
import { MemoryLock } from "@/lib/lock";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { MemoryPublishProvider } from "@/lib/providers/publish/memory";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import { MemorySiteStore } from "@/lib/sites/memory-store";
import { presetSiteJson } from "@/lib/template/presets";
import { MemoryCustomReviewStore } from "@/lib/custom-section/review";
import { hasExampleDetails, publishInfo, publishSite, type PublishDeps } from "./service";

const siteTs = `export const site = { name: { en: "Selam Coffee" } }`;
let deps: PublishDeps;
let publisher: MemoryPublishProvider;
const alice = { id: "alice", verified: true };

beforeEach(() => {
  publisher = new MemoryPublishProvider();
  deps = {
    store: new MemoryProjectStore(),
    sites: new MemorySiteStore(),
    sandboxes: new MemorySandboxProvider({ "src/site.ts": siteTs }),
    publisher,
    lock: new MemoryLock(),
    appUrl: "https://gojoline.com",
  };
});

async function projectWithVersion(owner = "alice", files: Record<string, string> = { "src/site.ts": siteTs }) {
  const p = await deps.store.createProject(owner, { name: "Selam Coffee", locale: "en" });
  await deps.store.addVersion(owner, { projectId: p.id, summary: "v1", files });
  return p;
}

describe("publishSite", () => {
  it("publishes the latest version with a report link and keeps the address", async () => {
    const p = await projectWithVersion();
    expect((await publishInfo(deps, alice, p.id))?.slug).toBe("selam-coffee");
    const r = await publishSite(deps, alice, p.id, "selam-coffee");
    expect(r).toMatchObject({ ok: true, site: { slug: "selam-coffee", url: "https://selam-coffee.sites.example", publishedVersion: 1 } });
    expect(publisher.published.get("selam-coffee")![0]!.data.toString()).toContain("https://gojoline.com/en/report?site=selam-coffee");
    // The dialog checks this after a dropped connection.
    expect((await publishInfo(deps, alice, p.id))?.publishedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    // A second publish ignores a new slug: the address stays.
    const again = await publishSite(deps, alice, p.id, "other-name");
    expect(again.ok && again.site.slug).toBe("selam-coffee");
  });

  it("tells the owner each stage as the publish reaches it (and stops where a build fails)", async () => {
    const p = await projectWithVersion();
    const stages: string[] = [];
    expect((await publishSite(deps, alice, p.id, "selam-coffee", { onStage: (s) => stages.push(s) })).ok).toBe(true);
    expect(stages).toEqual(["preparing", "building", "checking", "going_live"]);
    await deps.store.addVersion("alice", { projectId: p.id, summary: "v2", files: { "src/site.ts": siteTs, "src/site.json": '{"name":{"en":"BROKEN"}}' } });
    stages.length = 0;
    expect(await publishSite(deps, alice, p.id, "selam-coffee", { onStage: (s) => stages.push(s) })).toMatchObject({ ok: false, error: "build_failed" });
    expect(stages).toEqual(["preparing", "building"]);
  });

  it("records and announces a live site's changed payment account, not an unchanged one", async () => {
    const pay = (account: string, tagline = "") => ({ "src/site.ts": siteTs, "src/site.json": JSON.stringify({ name: { en: `Selam Coffee${tagline}` }, pages: [{ path: "/", sections: [{ type: "pay", heading: { en: "How to pay" }, methods: [{ kind: "cbe", account, holder: { en: "Selam Coffee" } }] }] }] }) });
    const audits: { action: string }[] = [];
    const alerts: { ownerId: string; accounts: { account: string }[] }[] = [];
    deps.audit = async (e) => void audits.push(e);
    deps.payeesChanged = async (ownerId, info) => void alerts.push({ ownerId, ...info });
    const p = await projectWithVersion("alice", pay("1000123456"));
    expect((await publishSite(deps, alice, p.id, "selam")).ok).toBe(true);
    expect(alerts).toEqual([]);
    await deps.store.addVersion("alice", { projectId: p.id, summary: "v2", files: pay("1000123456", "!") });
    expect((await publishSite(deps, alice, p.id, "selam")).ok).toBe(true);
    expect(alerts).toEqual([]);
    await deps.store.addVersion("alice", { projectId: p.id, summary: "v3", files: pay("1000999999") });
    expect((await publishSite(deps, alice, p.id, "selam")).ok).toBe(true);
    expect(alerts).toEqual([expect.objectContaining({ ownerId: "alice", accounts: [expect.objectContaining({ account: "1000999999" })] })]);
    expect(audits.map((a) => a.action)).toEqual(["publish.pay_changed"]);
  });

  it("moves a site to a new host on its next publish; the old address forwards", async () => {
    const p = await projectWithVersion();
    await publishSite(deps, alice, p.id, "selam-coffee");
    const old = publisher;
    const next = Object.assign(new MemoryPublishProvider(), { name: "cloudflare", urlFor: (s: string) => `https://${s}.afridea.et` });
    deps.publisher = next;
    deps.legacy = old;
    const r = await publishSite(deps, alice, p.id, "selam-coffee");
    expect(r).toMatchObject({ ok: true, site: { provider: "cloudflare", url: "https://selam-coffee.afridea.et" } });
    expect(next.published.has("selam-coffee")).toBe(true);
    const forward = old.published.get("selam-coffee")!.map((f) => f.data.toString());
    expect(old.redirects.get("selam-coffee")).toBe("https://selam-coffee.afridea.et");
    expect(forward[0]).toContain('http-equiv="refresh" content="0;url=https://selam-coffee.afridea.et"');
    expect(forward[0]).toContain('<html lang="en">');
    expect(forward[0]).toContain('<section lang="am"><h2>ይህ ድረ-ገጽ ተዛውሯል</h2>');
    expect(forward[0]).not.toMatch(/<script/i);
    // Once moved, publishing no longer touches the old host.
    old.published.clear();
    expect((await publishSite(deps, alice, p.id, "selam-coffee")).ok).toBe(true);
    expect(old.published.size).toBe(0);
  });

  it("a takedown during the move puts the notice on both hosts", async () => {
    const p = await projectWithVersion();
    await publishSite(deps, alice, p.id, "selam-coffee");
    const old = publisher;
    const next = Object.assign(new MemoryPublishProvider(), { name: "cloudflare" });
    const realPublish = next.publish.bind(next);
    let first = true;
    next.publish = async (input) => {
      const r = await realPublish(input);
      if (first) {
        first = false;
        // An admin acts while the new host is being written.
        const site = await deps.sites.getByProject("alice", p.id);
        await (deps.sites as MemorySiteStore).takeDown(site!.id, "scam");
      }
      return r;
    };
    deps.publisher = next;
    deps.legacy = old;
    expect(await publishSite(deps, alice, p.id, "selam-coffee")).toEqual({ ok: false, error: "taken_down" });
    expect(next.published.get("selam-coffee")![0]!.data.toString()).toContain("This site is not available");
    expect(old.published.get("selam-coffee")![0]!.data.toString()).toContain("This site is not available");
  });

  it("keeps the old host on record until its forward works; takedowns reach it meanwhile", async () => {
    const p = await projectWithVersion();
    await publishSite(deps, alice, p.id, "selam-coffee");
    const old = publisher;
    const oldId = (await deps.sites.getByProject("alice", p.id))!.providerProjectId;
    const next = Object.assign(new MemoryPublishProvider(), { name: "cloudflare" });
    const realOld = old.publish.bind(old);
    old.publish = async () => {
      throw new Error("vercel down");
    };
    deps.publisher = next;
    deps.legacy = old;
    expect((await publishSite(deps, alice, p.id, "selam-coffee")).ok).toBe(true);
    expect((await deps.sites.getByProject("alice", p.id))!.legacyProjectId).toBe(oldId);
    // The next publish retries the forward, then forgets the old host.
    old.publish = realOld;
    expect((await publishSite(deps, alice, p.id, "selam-coffee")).ok).toBe(true);
    expect(old.redirects.get("selam-coffee")).toBe("https://selam-coffee.sites.example");
    expect((await deps.sites.getByProject("alice", p.id))!.legacyProjectId).toBeNull();
  });

  it("requires a verified account", async () => {
    const p = await projectWithVersion();
    expect(await publishSite(deps, { id: "alice", verified: false }, p.id, "selam-coffee")).toEqual({ ok: false, error: "unverified" });
  });

  it("rejects bad, reserved and taken addresses", async () => {
    const p = await projectWithVersion();
    expect((await publishSite(deps, alice, p.id, "A B")).ok).toBe(false);
    expect(await publishSite(deps, alice, p.id, "telebirr")).toEqual({ ok: false, error: "slug_reserved" });
    const other = await projectWithVersion("bob");
    await publishSite(deps, { id: "bob", verified: true }, other.id, "taken-name");
    expect(await publishSite(deps, alice, p.id, "taken-name")).toEqual({ ok: false, error: "slug_taken" });
  });

  it("does not publish other owners' projects or empty projects", async () => {
    const p = await projectWithVersion();
    expect(await publishSite(deps, { id: "mallory", verified: true }, p.id, "mine")).toEqual({ ok: false, error: "not_found" });
    const empty = await deps.store.createProject("alice", { name: "", locale: "en" });
    expect(await publishSite(deps, alice, empty.id, "empty-site")).toEqual({ ok: false, error: "no_version" });
  });

  it("refuses a build whose content, styles or special-section code changed while it ran (the sandbox is shared)", async () => {
    const p = await projectWithVersion("alice", { "src/site.ts": siteTs, "src/site.json": JSON.stringify({ name: { en: "Selam" } }), "src/styles.css": "a{}" });
    const memory = new MemorySandboxProvider({ "src/site.ts": siteTs });
    let swap: ((sb: Awaited<ReturnType<MemorySandboxProvider["open"]>>) => Promise<void>) | null = null;
    deps.sandboxes = {
      async open(id, files) {
        const sb = await memory.open(id, files);
        const build = sb.buildForPublish.bind(sb);
        sb.buildForPublish = async (env) => {
          const out = await build(env);
          // Someone rewrote the shared sandbox mid-build (an unlocked preview restore).
          if (swap) await swap(sb);
          return out;
        };
        return sb;
      },
    };
    const swaps: [string, (sb: Awaited<ReturnType<MemorySandboxProvider["open"]>>) => Promise<void>][] = [
      ["content", (sb) => sb.writeFile("src/site.json", JSON.stringify({ name: { en: "Send money to 0911" } }))],
      ["styles", (sb) => sb.writeFile("src/styles.css", "body{display:none}")],
      ["new special-section code", (sb) => sb.writeFile("src/custom/x.tsx", "export default 1")],
    ];
    for (const [, s] of swaps) {
      swap = async (sb) => {
        await s(sb);
        swap = null;
      };
      expect(await publishSite(deps, alice, p.id, "selam")).toMatchObject({ ok: false, error: "busy" });
      expect(publisher.published.size).toBe(0);
      await memory.open(p.id, (await deps.store.latestVersion("alice", p.id))!.files);
      await (await memory.open(p.id, null)).deleteFile("src/custom/x.tsx");
    }
    expect((await publishSite(deps, alice, p.id, "selam")).ok).toBe(true);
  });

  it("publishes only the version that is still the latest once the project lock is held", async () => {
    const p = await projectWithVersion();
    const lock = new MemoryLock();
    let once = true;
    deps.lock = {
      acquire: async (key, ttl) => {
        // An edit saves a new version between the checks and the lock.
        if (once && key.startsWith("project:")) {
          once = false;
          await deps.store.addVersion("alice", { projectId: p.id, summary: "v2", files: { "src/site.ts": siteTs, "src/site.json": "{}" } });
        }
        return lock.acquire(key, ttl);
      },
      release: (key, token) => lock.release(key, token),
      take: (key) => lock.take(key),
    };
    expect(await publishSite(deps, alice, p.id, "selam")).toMatchObject({ ok: false, error: "busy" });
    expect(publisher.published.size).toBe(0);
    expect((await publishSite(deps, alice, p.id, "selam")).ok).toBe(true);
  });

  it("blocks sites that fail the safety scan or a guard", async () => {
    const p = await projectWithVersion();
    deps.guards = [{ check: async () => ({ ok: false, reasons: ["impersonation"] }) }];
    expect(await publishSite(deps, alice, p.id, "selam-coffee")).toMatchObject({ ok: false, error: "blocked", reasons: ["impersonation"] });
    expect(publisher.published.size).toBe(0);
  });

  it("publishes a special section only for owners in the pilot, and only if today's checker passes its code", async () => {
    const code = 'import { useSite } from "../custom-api";\nimport type { CustomProps, Text } from "../custom-api";\nexport default function S({ content }: CustomProps<{ t: Text }>) {\n  const { text } = useSite();\n  return <p>{text(content.t)}</p>;\n}\n';
    const files = (c: string) => ({ "src/site.ts": siteTs, "src/site.json": JSON.stringify({ name: { en: "Selam" }, pages: [{ path: "/", sections: [{ type: "custom", id: "roast-steps", name: "Roast", content: { t: { en: "Hi" } } }] }] }), "src/custom/roast-steps.tsx": c });
    const p = await projectWithVersion("alice", files(code));
    // No pilot configured: refused before any build.
    expect(await publishSite(deps, alice, p.id, "selam")).toMatchObject({ ok: false, error: "blocked", reasons: ["custom_code"] });
    deps.customSections = { enabled: async () => true, log: { record: async () => undefined, report: async () => ({ sections: [], runs: 0, firstTryPassRate: 0, passRate: 0, costPerPassedRunNanoUsd: 0, failuresByStage: {} }) } };
    await deps.store.addVersion("alice", { projectId: p.id, summary: "v2", files: files(code.replace("return <p>", 'const k = "x" as unknown as number;\n  void k;\n  return <p>')) });
    expect(await publishSite(deps, alice, p.id, "selam")).toMatchObject({ ok: false, error: "blocked" });
    expect(publisher.published.size).toBe(0);
    await deps.store.addVersion("alice", { projectId: p.id, summary: "v3", files: files(code) });
    // Passing the checks isn't enough: without the human check it isn't published.
    expect(await publishSite(deps, alice, p.id, "selam")).toMatchObject({ ok: false, error: "blocked", reasons: ["custom_review"] });
    const reviews = new MemoryCustomReviewStore();
    const told: string[] = [];
    deps.customReviews = { store: reviews, waiting: async (r) => void told.push(r.id) };
    expect(await publishSite(deps, alice, p.id, "selam")).toMatchObject({ ok: false, error: "review_pending" });
    expect(await publishSite(deps, alice, p.id, "selam")).toMatchObject({ ok: false, error: "review_pending" });
    expect(told).toHaveLength(1);
    expect(publisher.published.size).toBe(0);
    await reviews.decide(told[0]!, "approved", "admin-1", null);
    expect((await publishSite(deps, alice, p.id, "selam")).ok).toBe(true);
    // Any change to the content needs a new approval; a rejection keeps it off until it changes again.
    await deps.store.addVersion("alice", { projectId: p.id, summary: "v4", files: { ...files(code), "src/site.json": files(code)["src/site.json"].replace('"Hi"', '"Hello"') } });
    expect(await publishSite(deps, alice, p.id, "selam")).toMatchObject({ ok: false, error: "review_pending" });
    await reviews.decide((await reviews.pending(1))[0]!.id, "rejected", "admin-1", "no");
    expect(await publishSite(deps, alice, p.id, "selam")).toMatchObject({ ok: false, error: "review_rejected" });
    // Admins heard about this project within the hour: no second email.
    expect(told).toHaveLength(1);
  });

  it("keeps to the plan's number of live sites", async () => {
    const a = await projectWithVersion();
    const b = await projectWithVersion();
    deps.entitlements = async () => ({ plan: "free", customDomain: false, maxSites: 1, badge: true, telegramNotify: false, telegramEdits: false, answersPerMonth: 100, storageBytes: 50 * 1024 * 1024, siteDownload: false });
    expect((await publishSite(deps, alice, a.id, "site-one")).ok).toBe(true);
    expect(await publishSite(deps, alice, b.id, "site-two")).toEqual({ ok: false, error: "plan_limit" });
    // Republishing the existing site is always fine.
    expect((await publishSite(deps, alice, a.id, "site-one")).ok).toBe(true);
  });

  it("Free sites carry the badge linking to Gojoline's own address; paid plans don't", async () => {
    const free = { plan: "free" as const, customDomain: false, maxSites: 3, badge: true, telegramNotify: false, telegramEdits: false, answersPerMonth: 100, storageBytes: 1, siteDownload: false };
    deps.appUrl = "https://gojoline.afridea.et";
    deps.entitlements = async () => free;
    const p = await projectWithVersion();
    expect((await publishSite(deps, alice, p.id, "selam-coffee")).ok).toBe(true);
    const html = publisher.published.get("selam-coffee")![0]!.data.toString();
    expect(html).toContain('<a href="https://gojoline.afridea.et/en?ref=site_selam-coffee&amp;utm_source=gojoline_badge&amp;utm_medium=referral&amp;utm_campaign=made_with" lang="en">');
    expect(html.indexOf("<gojoline-badge")).toBeGreaterThan(html.indexOf("<footer>"));
    expect(html).not.toContain("https://gojoline.com");
    deps.entitlements = async () => ({ ...free, plan: "starter", badge: false });
    expect((await publishSite(deps, alice, p.id, "selam-coffee")).ok).toBe(true);
    expect(publisher.published.get("selam-coffee")![0]!.data.toString()).not.toContain("gojoline-badge");
  });

  it("a Free site's styles may not name the badge", async () => {
    const p = await projectWithVersion("alice", { "src/site.ts": siteTs, "src/styles.css": "gojoline-badge{display:none}" });
    expect(await publishSite(deps, alice, p.id, "selam-coffee")).toMatchObject({ ok: false, error: "blocked", issues: [{ rule: "badge-hidden" }] });
    expect(publisher.published.size).toBe(0);
    // A paid plan has no badge to protect.
    deps.entitlements = async () => ({ plan: "starter", customDomain: true, maxSites: 1, badge: false, telegramNotify: true, telegramEdits: false, answersPerMonth: 100, storageBytes: 1, siteDownload: false });
    expect((await publishSite(deps, alice, p.id, "selam-coffee")).ok).toBe(true);
  });

  describe("forms", () => {
    const formSite = (form: Record<string, unknown>) =>
      JSON.stringify({ business: { phone: "+251 911 234 567" }, pages: [{ path: "/", sections: [form] }] });
    const booking = {
      type: "form",
      id: "booking",
      kind: "booking",
      eyebrow: { en: "Book a table" },
      heading: { en: "Reserve" },
      fields: [{ name: "name", label: { en: "Name" }, type: "text", required: true }],
      submitLabel: { en: "Send" },
      successMessage: { en: "Thanks" },
    };

    it("registers a form with a label above it (eyebrow) at publish", async () => {
      const sites = deps.sites as MemorySiteStore;
      const cloud = new MemoryCloudStore(sites);
      deps.cloud = cloud;
      const p = await projectWithVersion("alice", { "src/site.ts": siteTs, "src/site.json": formSite(booking) });
      const r = await publishSite(deps, alice, p.id, "selam-coffee");
      expect(r.ok).toBe(true);
      expect((await cloud.getForm(r.ok ? r.site.id : "", "booking"))?.eyebrow).toEqual({ en: "Book a table" });
    });

    it("stops before deploying when a form can't be registered (never a live site with a broken form)", async () => {
      deps.cloud = new MemoryCloudStore(deps.sites as MemorySiteStore);
      const p = await projectWithVersion("alice", { "src/site.ts": siteTs, "src/site.json": formSite({ ...booking, fields: [] }) });
      expect(await publishSite(deps, alice, p.id, "selam-coffee")).toEqual({ ok: false, error: "form_invalid" });
      expect(publisher.published.size).toBe(0);
    });
  });

  it("won't publish template placeholders", async () => {
    const p = await projectWithVersion("alice", { "src/site.json": JSON.stringify({ name: { en: "A" }, business: { phone: "+251 911 000 000" } }) });
    expect(await publishSite(deps, alice, p.id, "example-site")).toEqual({ ok: false, error: "unfinished" });
    expect(hasExampleDetails(JSON.stringify({ x: "Account: [account number]", n: [1, 2] }))).toBe(true);
    expect(hasExampleDetails(JSON.stringify({ x: "Call +251 911 234 567", n: [1, 2], o: ["a"] }))).toBe(false);
    // The starters' example Telegram names: anyone could register them and receive the site's customers.
    expect(hasExampleDetails(JSON.stringify({ business: { phone: "+251 911 234 567", telegram: "yourbusiness" } }))).toBe(true);
    expect(hasExampleDetails(JSON.stringify({ business: { telegram: "@BoleBunaHouse" } }))).toBe(true);
    expect(hasExampleDetails(JSON.stringify({ a: { href: "https://t.me/yourchurch" } }))).toBe(true);
    expect(hasExampleDetails(JSON.stringify({ business: { telegram: "selamcoffee" } }))).toBe(false);
    expect(hasExampleDetails(JSON.stringify({ a: { label: { en: "Call 0911 000 000" } } }))).toBe(true);
  });
  it("blocks the boutique starter's sample products, shown in strangers' photos at invented prices", () => {
    const boutique = JSON.parse(presetSiteJson("boutique")) as { business: Record<string, unknown>; pages: { sections: { type: string }[] }[] };
    boutique.business = { phone: "+251 911 234 567", telegram: "realshop" };
    for (const p of boutique.pages) p.sections = p.sections.filter((s) => s.type !== "quote");
    expect(hasExampleDetails(JSON.stringify(boutique))).toBe(true);
  });

  it("blocks the architect starter's sample projects (invented buildings)", () => {
    const architect = JSON.parse(presetSiteJson("architect")) as { business: Record<string, unknown>; pages: { sections: { type: string }[] }[] };
    architect.business = { phone: "+251 911 234 567", telegram: "realstudio" };
    for (const p of architect.pages) p.sections = p.sections.filter((s) => !["quote", "stats", "cta"].includes(s.type));
    expect(hasExampleDetails(JSON.stringify(architect))).toBe(true);
    // Renamed projects that keep the sample's place, year and area still block.
    const renamed = JSON.parse(JSON.stringify(architect)) as { pages: { sections: { type: string; items?: { title: unknown }[] }[] }[] };
    for (const p of renamed.pages) for (const s of p.sections) if (s.type === "cards") s.items = s.items!.map((i, n) => ({ ...i, title: { en: `Our real project ${n}` } }));
    expect(hasExampleDetails(JSON.stringify(renamed))).toBe(true);
  });

  it("blocks the dining starter's sample dishes, renamed or not", () => {
    const dining = JSON.parse(presetSiteJson("dining")) as { business: Record<string, unknown>; pages: { sections: { type: string; categories?: { items: { name: unknown }[] }[] }[] }[] };
    dining.business = { phone: "+251 911 234 567", telegram: "realplace" };
    for (const p of dining.pages) p.sections = p.sections.filter((s) => !["testimonials", "quote", "cards", "cta"].includes(s.type));
    expect(hasExampleDetails(JSON.stringify(dining))).toBe(true);
    // Renamed dishes that keep the sample's description still block.
    for (const p of dining.pages) for (const s of p.sections) if (s.type === "menu") for (const c of s.categories!) c.items = c.items.map((i, n) => ({ ...i, name: { en: `Our dish ${n}` } }));
    expect(hasExampleDetails(JSON.stringify(dining))).toBe(true);
    // A café keeping its own sample menu is judged as before (only these starters' menus are compared).
    const cafe = JSON.stringify({ business: { phone: "+251 911 234 567" }, pages: [{ path: "/", sections: [{ type: "menu", categories: [{ name: { en: "Drinks" }, items: [{ name: { en: "Macchiato" }, price: { amountMinor: 4000, currency: "ETB" } }] }] }] }] });
    expect(hasExampleDetails(cafe)).toBe(false);
  });

  it("blocks the folio starter's stand-in person: portrait photo, work history, projects and name", () => {
    const folio = () => JSON.parse(presetSiteJson("folio")) as { name: unknown; business: Record<string, unknown>; pages: { sections: { type: string; image?: unknown; items?: { title?: unknown; meta?: unknown; description?: unknown }[] }[] }[] };
    const strip = (site: ReturnType<typeof folio>, keep: string[]) => {
      site.business = { phone: "+251 911 234 567", telegram: "realperson" };
      site.name = { en: "Abebe Kebede" };
      for (const p of site.pages) p.sections = p.sections.filter((s) => keep.includes(s.type));
      return JSON.stringify(site);
    };
    // The stock portrait under the owner's own name still blocks.
    expect(hasExampleDetails(strip(folio(), ["hero"]))).toBe(true);
    // The sample work history blocks.
    expect(hasExampleDetails(strip(folio(), ["timeline"]))).toBe(true);
    // Renamed projects that keep the sample's descriptions block.
    const renamed = folio();
    for (const p of renamed.pages) for (const s of p.sections) if (s.type === "cards") s.items = s.items!.map((i, n) => ({ ...i, title: { en: `My project ${n}` }, meta: undefined }));
    expect(hasExampleDetails(strip(renamed, ["cards"]))).toBe(true);
    // The sample person's name blocks on its own.
    expect(hasExampleDetails(JSON.stringify({ name: { en: "Ruth Mekonnen" }, business: { phone: "+251 911 234 567" }, pages: [] }))).toBe(true);
    // The owner's own portrait (not from the library) publishes.
    expect(hasExampleDetails(JSON.stringify({ name: { en: "Abebe Kebede" }, business: { phone: "+251 911 234 567" }, pages: [{ path: "/", sections: [{ type: "hero", variant: "portrait", image: { src: "/images/me.webp" } }] }] }))).toBe(false);
  });

  it("blocks the estate starter's sample listings by photo and price, but not real place names", () => {
    const estate = () => JSON.parse(presetSiteJson("estate")) as { name: unknown; business: Record<string, unknown>; pages: { sections: { type: string; layout?: string; items?: Record<string, unknown>[] }[] }[] };
    const owner = (site: ReturnType<typeof estate>, keep: (s: { type: string; layout?: string }) => boolean) => {
      site.name = { en: "Abebe Homes" };
      site.business = { phone: "+251 912 345 678", telegram: "abebehomes" };
      for (const p of site.pages) p.sections = p.sections.filter(keep);
      return site;
    };
    // Renamed listings without facts or words, but with the sample photo and price, still block.
    const kept = owner(estate(), (s) => s.type === "cards" && s.layout === "grid");
    for (const p of kept.pages) for (const s of p.sections) s.items = s.items!.map((i, n) => ({ image: i.image, price: i.price, title: { en: `Home ${n}` } }));
    expect(hasExampleDetails(JSON.stringify(kept))).toBe(true);
    // The untouched neighbourhood tiles block...
    expect(hasExampleDetails(JSON.stringify(owner(estate(), (s) => s.layout === "scroll")))).toBe(true);
    // ...but a real site's own "Bole" card does not.
    const real = { name: { en: "Abebe Homes" }, business: { phone: "+251 912 345 678" }, pages: [{ path: "/", sections: [{ type: "cards", layout: "scroll", items: [{ title: { en: "Bole" }, subtitle: { en: "Our office is here" } }] }] }] };
    expect(hasExampleDetails(JSON.stringify(real))).toBe(false);
  });

  it("blocks the voyage starter's sample journeys and tiles, but not a real operator's own cards", () => {
    const voyage = () => JSON.parse(presetSiteJson("voyage")) as { name: unknown; business: Record<string, unknown>; pages: { sections: { type: string; layout?: string; items?: Record<string, unknown>[] }[] }[] };
    const owner = (keep: (s: { type: string; layout?: string }) => boolean) => {
      const site = voyage();
      site.name = { en: "Abebe Tours" };
      site.business = { phone: "+251 912 345 678", telegram: "abebetours" };
      for (const p of site.pages) p.sections = p.sections.filter(keep);
      return site;
    };
    // Renamed journeys keeping the sample photo and price block.
    const kept = owner((s) => s.layout === "feature");
    for (const p of kept.pages) for (const s of p.sections) s.items = s.items!.map((i, n) => ({ image: i.image, price: i.price, title: { en: `Trip ${n}` }, description: { en: "Our own words" } }));
    expect(hasExampleDetails(JSON.stringify(kept))).toBe(true);
    // Kept destination tiles block, even with the languages written in another order.
    const tiles = owner((s) => s.layout === "grid");
    for (const p of tiles.pages) for (const s of p.sections) s.items = s.items!.map((i) => ({ ...i, title: { am: (i.title as { am: string }).am, en: (i.title as { en: string }).en } }));
    expect(hasExampleDetails(JSON.stringify(tiles))).toBe(true);
    // A real operator's own "The Historic Route" and "Lalibela" cards publish.
    const real = { name: { en: "Abebe Tours" }, business: { phone: "+251 912 345 678" }, pages: [{ path: "/", sections: [{ type: "cards", layout: "feature", items: [{ title: { en: "The Historic Route" }, description: { en: "Our ten-day tour of the north." }, price: { amountMinor: 5000000, currency: "ETB" } }] }, { type: "cards", layout: "grid", items: [{ title: { en: "Lalibela" }, subtitle: { en: "Where we started" } }] }] }] };
    expect(hasExampleDetails(JSON.stringify(real))).toBe(false);
  });

  it("blocks the gallery starter's sample works and artists, but not a real gallery's own works", () => {
    type Site = { name: unknown; business: Record<string, unknown>; pages: { sections: { type: string; layout?: string; items?: Record<string, unknown>[] }[] }[] };
    const owner = (edit: (items: Record<string, unknown>[]) => Record<string, unknown>[]) => {
      const site = JSON.parse(presetSiteJson("exhibit")) as Site;
      site.name = { en: "Addis Art Space" };
      site.business = { phone: "+251 912 345 678", telegram: "addisartspace" };
      for (const p of site.pages) p.sections = p.sections.filter((s) => s.type === "cards").map((s) => ({ ...s, items: edit(s.items!) }));
      return site;
    };
    // Renamed works that keep a library photo and its sample price.
    expect(hasExampleDetails(JSON.stringify(owner((items) => items.map((i, n) => ({ image: i.image, price: i.price, title: { en: `Work ${n}` } })))))).toBe(true);
    // The sample artist and title kept, with the photo removed.
    expect(hasExampleDetails(JSON.stringify(owner((items) => items.map((i) => Object.fromEntries(Object.entries(i).filter(([k]) => k !== "image"))))))).toBe(true);
    // The library's artwork photos never publish, whatever the price, title or artist.
    expect(hasExampleDetails(JSON.stringify(owner((items) => items.map((i) => ({ image: i.image, title: { en: "My painting" }, subtitle: { en: "Me" }, price: { amountMinor: 18000100, currency: "ETB" } })))))).toBe(true);
    expect(hasExampleDetails(JSON.stringify(owner((items) => items.map((i) => ({ image: i.image, title: { en: "My painting" }, subtitle: { en: "Me" } })))))).toBe(true);
    const artwork = { name: { en: "My Studio" }, business: { phone: "+251 912 345 678" }, pages: [{ path: "/", sections: [{ type: "gallery", heading: { en: "Work" }, images: [{ src: "/stock/art-card-white-ring-sculpture.webp", alt: { en: "x" } }] }] }] };
    expect(hasExampleDetails(JSON.stringify(artwork))).toBe(true);
    // The same library works hidden in a card's own page (its gallery or a story photo).
    const art = { src: "/stock/art-card-white-ring-sculpture.webp", alt: { en: "x" } };
    const inDetail = (detail: object) => ({ name: { en: "My Studio" }, business: { phone: "+251 912 345 678" }, pages: [{ path: "/", sections: [{ type: "cards", heading: { en: "Work" }, items: [{ title: { en: "My piece" }, image: { src: "/images/mine.webp", alt: { en: "x" } }, detail: { slug: "mine", ...detail } }] }] }] });
    expect(hasExampleDetails(JSON.stringify(inDetail({ photos: [art] })))).toBe(true);
    expect(hasExampleDetails(JSON.stringify(inDetail({ blocks: [{ body: { en: "Made by hand" }, image: art }] })))).toBe(true);
    // The sample artist quoted with the owner's own words.
    const quoted = { name: { en: "Addis Art Space" }, business: { phone: "+251 912 345 678" }, pages: [{ path: "/", sections: [{ type: "quote", quote: { en: "Our own words." }, name: { en: "Selam Tadesse" } }] }] };
    expect(hasExampleDetails(JSON.stringify(quoted))).toBe(true);
    // A tour operator's own "Meskel" package publishes.
    const meskel = { name: { en: "Abebe Tours" }, business: { phone: "+251 912 345 678" }, pages: [{ path: "/", sections: [{ type: "cards", layout: "grid", items: [{ title: { en: "Meskel", am: "መስቀል" }, description: { en: "The festival in Addis Ababa." }, price: { amountMinor: 900000, currency: "ETB" } }] }] }] };
    expect(hasExampleDetails(JSON.stringify(meskel))).toBe(false);
    // A real gallery's own work, with its own photo, artist and price, publishes.
    const real = { name: { en: "Addis Art Space" }, business: { phone: "+251 912 345 678" }, pages: [{ path: "/", sections: [{ type: "cards", layout: "grid", items: [{ image: { src: "/uploads/work-1.webp", alt: { en: "A painting" } }, title: { en: "Blue hour" }, subtitle: { en: "Tigist Haile" }, meta: [{ en: "Oil on canvas, 2024" }], price: { amountMinor: 6000000, currency: "ETB" } }] }] }] };
    expect(hasExampleDetails(JSON.stringify(real))).toBe(false);
  });

  it("blocks a template's sample numbers until the owner's own replace them", () => {
    const software = JSON.parse(presetSiteJson("software")) as { pages: { sections: { type: string; items?: { value: unknown; label: unknown }[] }[] }[] };
    const stats = software.pages[0]!.sections.find((s) => s.type === "stats")!;
    const site = (items: unknown) => JSON.stringify({ business: { phone: "+251 911 234 567" }, pages: [{ path: "/", sections: [{ type: "stats", items }] }] });
    expect(hasExampleDetails(site(stats.items))).toBe(true);
    // The owner's own figures publish.
    expect(hasExampleDetails(site([{ value: { en: "300" }, label: { en: "shops" } }]))).toBe(false);
  });

  it("blocks the agency starter's sample clients until the owner's own work replaces them", () => {
    const agency = JSON.parse(presetSiteJson("agency")) as { name?: unknown; business: Record<string, unknown>; pages: { sections: { type: string }[] }[] };
    // The owner's own phone and Telegram, and no reviews left: the sample projects still block.
    agency.business = { phone: "+251 911 234 567", telegram: "realstudio" };
    (agency as { name?: unknown }).name = { en: "Real Studio" };
    for (const p of agency.pages) p.sections = p.sections.filter((s) => s.type !== "testimonials" && s.type !== "quote");
    expect(hasExampleDetails(JSON.stringify(agency))).toBe(true);
    // With the work replaced, it publishes; a café keeping its sample dish names is unaffected.
    for (const p of agency.pages) p.sections = p.sections.filter((s) => s.type !== "cards");
    expect(hasExampleDetails(JSON.stringify(agency).replaceAll("+251911000000", "+251911234567"))).toBe(false);
    const hotel = JSON.stringify({ business: { phone: "+251 911 234 567" }, pages: [{ path: "/", sections: [{ type: "cards", layout: "grid", items: [{ title: { en: "Garden Room" } }] }] }] });
    expect(hasExampleDetails(hotel)).toBe(false);
  });

  it("blocks a template's reviews and people, and named people on sample photos", () => {
    const site = (sections: unknown[]) => JSON.stringify({ business: { phone: "+251 911 234 567" }, pages: [{ path: "/", sections }] });
    const clinic = JSON.parse(presetSiteJson("clinic")) as { pages: { sections: { type: string; layout?: string; items?: { quote?: { en: string }; title?: { en: string } }[] }[] }[] };
    const all = clinic.pages.flatMap((p) => p.sections);
    const review = all.find((s) => s.type === "testimonials")!.items![0]!.quote!;
    const doctor = all.find((s) => s.type === "cards" && s.layout === "people")!.items![0]!.title!;
    expect(hasExampleDetails(site([{ type: "testimonials", items: [{ quote: review, name: "Someone" }] }]))).toBe(true);
    expect(hasExampleDetails(site([{ type: "cards", layout: "people", items: [{ title: doctor }] }]))).toBe(true);
    expect(hasExampleDetails(site([{ type: "cards", layout: "people", items: [{ title: { en: "Dr. Real Name" }, image: { src: "/stock/clinic-card-doctor-portrait.webp" } }] }]))).toBe(true);
    expect(hasExampleDetails(site([{ type: "quote", quote: { en: "Our own words" }, name: { en: "The owner" }, image: { src: "/stock/ngo-card-woman-farmer.webp" } }]))).toBe(true);
    const ngo = JSON.parse(presetSiteJson("ngo")) as { pages: { sections: { type: string; goal?: unknown }[] }[] };
    const give = ngo.pages.flatMap((p) => p.sections).find((s) => s.type === "give" && s.goal);
    if (give) {
      expect(hasExampleDetails(site([give]))).toBe(true);
      expect(hasExampleDetails(site([{ ...give, goal: { raised: { amountMinor: 1, currency: "ETB" }, target: { amountMinor: 2, currency: "ETB" } } }]))).toBe(false);
    }
    expect(hasExampleDetails(site([{ type: "cards", layout: "people", items: [{ title: { en: "Dr. Real Name" }, image: { src: "/images/me.webp" } }] }, { type: "testimonials", items: [{ quote: { en: "A real review" }, name: "A." }] }, { type: "cards", layout: "grid", items: [{ title: { en: "Room" }, image: { src: "/stock/hotel-card-standard-room.webp" } }] }]))).toBe(false);
  });

  it("refuses while another change is running", async () => {
    const p = await projectWithVersion();
    await deps.lock.acquire(`project:${p.id}`, 60_000);
    expect(await publishSite(deps, alice, p.id, "selam-coffee")).toEqual({ ok: false, error: "busy" });
  });
});
