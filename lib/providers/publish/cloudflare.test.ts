import { describe, expect, it } from "vitest";
import { MemoryStorageProvider } from "@/lib/providers/storage/memory";
import { CloudflarePublishProvider, apexOf } from "./cloudflare";

const file = (path: string, s = path) => ({ path, data: Buffer.from(s) });
const headers = [{ key: "X-Frame-Options", value: "DENY" }];

function setup(api: (method: string, path: string, body: unknown) => { status?: number; body: unknown } = () => ({ body: { success: true, result: null } }), txt: Record<string, string[][]> = {}, reuseFiles = true) {
  const storage = new MemoryStorageProvider();
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const path = url.replace("https://api.cloudflare.com/client/v4", "");
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method: init.method ?? "GET", path, body });
    const r = api(init.method ?? "GET", path, body);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
  const cf = new CloudflarePublishProvider({ storage, baseDomain: "afridea.et", apiToken: "t", zoneId: "z1", ownershipSecret: "s3cret", fetchImpl, resolveTxt: async (n) => txt[n] ?? [], reuseFiles });
  return { storage, cf, calls };
}

const json = (storage: MemoryStorageProvider, key: string) => JSON.parse(storage.objects.get(key)!.data.toString());

describe("CloudflarePublishProvider", () => {
  it("publishes files under a new deployment, then points the site and its host at it", async () => {
    const { storage, cf } = setup();
    const r = await cf.publish({ slug: "abeni", files: [file("index.html"), file("assets/a.js"), file("../evil.html"), file("/abs.html")], headers });
    expect(r.url).toBe("https://abeni.afridea.et");
    expect(r.providerProjectId).toBe("cf:abeni");
    expect(json(storage, "sites/abeni/current.json")).toEqual({ deployment: r.deploymentId, headers, files: ["assets/a.js", "index.html"] });
    expect(json(storage, "hosts/abeni.afridea.et.json")).toEqual({ site: "abeni" });
    expect(storage.objects.get(`sites/abeni/d/${r.deploymentId}/index.html`)?.contentType).toBe("text/html; charset=utf-8");
    expect([...storage.objects.keys()].filter((k) => k.includes("evil") || k.includes("abs"))).toEqual([]);
  });

  it("rests a site and brings it back without a new deployment", async () => {
    const { storage, cf } = setup();
    const r = await cf.publish({ slug: "abeni", files: [file("index.html")], headers });
    await cf.setResting("cf:abeni", true);
    expect(json(storage, "sites/abeni/current.json")).toMatchObject({ deployment: r.deploymentId, resting: true });
    await cf.setResting("cf:abeni", false);
    expect(json(storage, "sites/abeni/current.json")).toEqual({ deployment: r.deploymentId, headers, files: ["index.html"] });
    await expect(cf.setResting("cf:nobody", true)).rejects.toThrow();
    // A pointer that moved on (a newer publish or a takedown) is never overwritten.
    await expect(cf.setResting("cf:abeni", true, "older")).rejects.toThrow("pointer_changed");
    await cf.publish({ slug: "abeni", files: [file("index.html")], headers, providerProjectId: "cf:abeni", takedown: true });
    expect(json(storage, "sites/abeni/current.json").takedown).toBe(true);
    await expect(cf.setResting("cf:abeni", true)).rejects.toThrow("taken_down");
  });

  it("keeps the previous deployment and drops older ones; a takedown keeps only the current one", async () => {
    const { storage, cf } = setup();
    const a = await cf.publish({ slug: "abeni", files: [file("index.html", "a")], headers });
    await new Promise((r) => setTimeout(r, 2));
    const b = await cf.publish({ slug: "abeni", files: [file("index.html", "b")], headers, providerProjectId: "cf:abeni" });
    await new Promise((r) => setTimeout(r, 2));
    const c = await cf.publish({ slug: "abeni", files: [file("index.html", "c")], headers, providerProjectId: "cf:abeni" });
    const deployments = () => new Set([...storage.objects.keys()].filter((k) => k.startsWith("sites/abeni/d/")).map((k) => k.split("/")[3]));
    expect(deployments()).toEqual(new Set([b.deploymentId, c.deploymentId]));
    expect(deployments().has(a.deploymentId)).toBe(false);
    await cf.restrictOldDeployments("cf:abeni");
    expect(deployments()).toEqual(new Set([c.deploymentId]));
  });

  it("uploads only files that changed; the pointer serves the rest from the deployment that holds them", async () => {
    const { storage, cf } = setup();
    const puts: string[] = [];
    const put = storage.put.bind(storage);
    storage.put = async (key, data, opts) => {
      puts.push(key);
      return put(key, data, opts);
    };
    const photo = file("images/a.webp", "photo");
    const a = await cf.publish({ slug: "abeni", files: [file("index.html", "a"), photo], headers });
    await new Promise((r) => setTimeout(r, 2));
    puts.length = 0;
    const b = await cf.publish({ slug: "abeni", files: [file("index.html", "b"), photo], headers, providerProjectId: "cf:abeni" });
    expect(puts.filter((k) => k.includes("/d/"))).toEqual([`sites/abeni/d/${b.deploymentId}/index.html`]);
    expect(json(storage, "sites/abeni/current.json")).toEqual({ deployment: b.deploymentId, headers, files: ["images/a.webp", "index.html"], from: { "images/a.webp": a.deploymentId } });
    // Two publishes later the photo still comes from the first deployment, which is kept while named.
    await new Promise((r) => setTimeout(r, 2));
    const c = await cf.publish({ slug: "abeni", files: [file("index.html", "c"), photo], headers, providerProjectId: "cf:abeni" });
    await new Promise((r) => setTimeout(r, 2));
    const d = await cf.publish({ slug: "abeni", files: [file("index.html", "d"), photo], headers, providerProjectId: "cf:abeni" });
    expect(json(storage, "sites/abeni/current.json").from).toEqual({ "images/a.webp": a.deploymentId });
    expect(storage.objects.has(`sites/abeni/d/${a.deploymentId}/images/a.webp`)).toBe(true);
    // Only the files still served from the first deployment are kept, not the rest of it.
    expect([...storage.objects.keys()].filter((k) => k.includes(a.deploymentId))).toEqual([`sites/abeni/d/${a.deploymentId}/images/a.webp`]);
    // The deployment before the previous one is gone (its page), with its hash list.
    expect(storage.objects.has(`sites/abeni/d/${b.deploymentId}/index.html`)).toBe(false);
    expect(storage.objects.has(`sites/abeni/m/${b.deploymentId}.json`)).toBe(false);
    expect(storage.objects.has(`sites/abeni/d/${c.deploymentId}/index.html`)).toBe(true);
    // A changed photo is uploaded again and served from the new deployment.
    await new Promise((r) => setTimeout(r, 2));
    const e = await cf.publish({ slug: "abeni", files: [file("index.html", "d"), file("images/a.webp", "new photo")], headers, providerProjectId: "cf:abeni" });
    expect(json(storage, "sites/abeni/current.json").from).toEqual({ "index.html": d.deploymentId });
    expect(storage.objects.get(`sites/abeni/d/${e.deploymentId}/images/a.webp`)?.data.toString()).toBe("new photo");
  });

  it("uploads everything while reuse is off (until the Worker that reads `from` is deployed)", async () => {
    const { storage, cf } = setup(undefined, {}, false);
    await cf.publish({ slug: "abeni", files: [file("index.html", "a"), file("images/a.webp", "photo")], headers });
    await new Promise((r) => setTimeout(r, 2));
    const b = await cf.publish({ slug: "abeni", files: [file("index.html", "b"), file("images/a.webp", "photo")], headers, providerProjectId: "cf:abeni" });
    expect(json(storage, "sites/abeni/current.json").from).toBeUndefined();
    expect(storage.objects.has(`sites/abeni/d/${b.deploymentId}/images/a.webp`)).toBe(true);
  });

  it("a takedown notice reuses nothing, and afterwards only the notice is kept", async () => {
    const { storage, cf } = setup();
    await cf.publish({ slug: "abeni", files: [file("index.html", "same")], headers });
    await new Promise((r) => setTimeout(r, 2));
    const t = await cf.publish({ slug: "abeni", files: [file("index.html", "same")], headers, providerProjectId: "cf:abeni", takedown: true });
    expect(json(storage, "sites/abeni/current.json").from).toBeUndefined();
    expect(storage.objects.has(`sites/abeni/d/${t.deploymentId}/index.html`)).toBe(true);
    await cf.restrictOldDeployments("cf:abeni");
    expect(new Set([...storage.objects.keys()].filter((k) => k.startsWith("sites/abeni/d/")).map((k) => k.split("/")[3]))).toEqual(new Set([t.deploymentId]));
    expect([...storage.objects.keys()].filter((k) => k.startsWith("sites/abeni/m/"))).toEqual([`sites/abeni/m/${t.deploymentId}.json`]);
  });

  it("never takes over another site's files or address", async () => {
    const { storage, cf } = setup();
    await cf.publish({ slug: "abeni", files: [file("index.html")], headers });
    await expect(cf.publish({ slug: "abeni", files: [file("index.html")], headers })).rejects.toThrow("slug_taken");
    await expect(cf.publish({ slug: "abeni", files: [file("index.html")], headers, providerProjectId: "cf:other" })).rejects.toThrow();
    await storage.put("hosts/kebede.afridea.et.json", JSON.stringify({ site: "someone" }));
    await expect(cf.publish({ slug: "kebede", files: [file("index.html")], headers, providerProjectId: "cf:kebede" })).rejects.toThrow("slug_taken");
  });

  it("moves a site from the Vercel fallback (saved non-Cloudflare ID)", async () => {
    const { cf } = setup();
    await cf.publish({ slug: "abeni", files: [file("index.html")], headers });
    const r = await cf.publish({ slug: "abeni", files: [file("index.html")], headers, providerProjectId: "prj_vercel123" });
    expect(r.providerProjectId).toBe("cf:abeni");
  });

  it("asks for proof of ownership first; only then creates the custom hostname and maps the domain", async () => {
    const created = { id: "h1", hostname: "www.abeni.com.et", status: "pending", ssl: { status: "pending_validation" } };
    let exists = false;
    const txt: Record<string, string[][]> = {};
    const { storage, cf, calls } = setup((method) => {
      if (method === "POST") {
        exists = true;
        return { body: { success: true, result: created } };
      }
      return { body: { success: true, result: exists ? [created] : [] } };
    }, txt);
    const first = await cf.addDomain("cf:abeni", "www.abeni.com.et");
    expect(first.status).toBe("pending");
    expect(first.records[0]).toEqual({ type: "CNAME", name: "www", value: "domains.afridea.et" });
    const proof = first.records[1]!;
    expect(proof).toMatchObject({ type: "TXT", name: "_gojoline.www" });
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    expect(storage.objects.has("hosts/www.abeni.com.et.json")).toBe(false);

    // Another site can't use the same proof (it's signed for abeni).
    txt["_gojoline.www.abeni.com.et"] = [[proof.value]];
    const other = await cf.checkDomain("cf:kebede", "www.abeni.com.et");
    expect(other.status).toBe("pending");
    expect(calls.some((c) => c.method === "POST")).toBe(false);

    const second = await cf.checkDomain("cf:abeni", "www.abeni.com.et");
    expect(calls.find((c) => c.method === "POST")).toMatchObject({ path: "/zones/z1/custom_hostnames", body: { hostname: "www.abeni.com.et", ssl: { method: "http", type: "dv" } } });
    expect(second.status).toBe("pending");
    expect(json(storage, "hosts/www.abeni.com.et.json")).toEqual({ site: "abeni" });
  });

  it("refuses our own subdomains and domains mapped to another site", async () => {
    const { storage, cf } = setup();
    await expect(cf.addDomain("cf:abeni", "gojoline.afridea.et")).rejects.toThrow("domain_in_use");
    await storage.put("hosts/taken.com.json", JSON.stringify({ site: "other" }));
    await expect(cf.addDomain("cf:abeni", "taken.com")).rejects.toThrow("domain_in_use");
    await expect(cf.checkDomain("cf:abeni", "taken.com")).rejects.toThrow("domain_missing");
  });

  it("reports active once Cloudflare has the hostname and certificate, and removes it", async () => {
    const hostname = { id: "h9", hostname: "abeni.com", status: "active", ssl: { status: "active" } };
    const { storage, cf, calls } = setup((method) => (method === "GET" ? { body: { success: true, result: [hostname] } } : { body: { success: true, result: {} } }));
    await storage.put("hosts/abeni.com.json", JSON.stringify({ site: "abeni" }));
    expect((await cf.checkDomain("cf:abeni", "abeni.com")).status).toBe("active");
    expect((await cf.checkDomain("cf:abeni", "abeni.com")).records[0]).toEqual({ type: "CNAME", name: "@", value: "domains.afridea.et" });
    await cf.removeDomain("cf:abeni", "abeni.com");
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/zones/z1/custom_hostnames/h9" });
    expect(storage.objects.has("hosts/abeni.com.json")).toBe(false);
  });

  it("finds the registrable domain", () => {
    expect(apexOf("www.abeni.com.et")).toBe("abeni.com.et");
    expect(apexOf("shop.abeni.et")).toBe("abeni.et");
    expect(apexOf("abeni.com")).toBe("abeni.com");
  });
});
