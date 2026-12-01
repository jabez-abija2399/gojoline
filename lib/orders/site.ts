import type { AvailabilityDeps } from "@/lib/availability/service";
import { siteCatalog, type CatalogItem } from "@/lib/availability/catalog";

type Text = { en?: string; am?: string };

/** One way to pay by transfer, from the published site's "How to pay" section. */
export interface PayAccount {
  kind: "telebirr" | "cbe" | "awash" | "dashen" | "abyssinia" | "other";
  name?: Text;
  account: string;
  holder: Text;
}

/** What orders need from the published site: whether it takes orders, its catalogue, how to pay. */
export interface OrderSite {
  ordering: boolean;
  /** The site's first language (served without a prefix). */
  firstLang: "en" | "am";
  delivery: boolean;
  items: CatalogItem[];
  pay: PayAccount[];
}

const KINDS = new Set(["telebirr", "cbe", "awash", "dashen", "abyssinia", "other"]);
const text = (v: unknown): Text | undefined => {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const out: Text = {};
  if (typeof o.en === "string") out.en = o.en.slice(0, 200);
  if (typeof o.am === "string") out.am = o.am.slice(0, 200);
  return out.en || out.am ? out : undefined;
};

/** Ordering switches and the first "How to pay" section's accounts of a site.json (never throws). */
export function orderSettings(siteJson: string | null): Omit<OrderSite, "items"> {
  try {
    const site = JSON.parse(siteJson ?? "") as { languages?: unknown[]; ordering?: { enabled?: unknown; delivery?: unknown }; pages?: { sections?: unknown[] }[] };
    const sections = (Array.isArray(site.pages) ? site.pages : []).flatMap((p) => (Array.isArray(p?.sections) ? p.sections : []));
    const pay = sections.find((s): s is { methods: unknown[] } => (s as { type?: unknown })?.type === "pay" && Array.isArray((s as { methods?: unknown }).methods));
    const accounts: PayAccount[] = [];
    for (const m of pay?.methods.slice(0, 6) ?? []) {
      const r = m as Record<string, unknown>;
      const holder = text(r.holder);
      if (typeof r.kind !== "string" || !KINDS.has(r.kind) || typeof r.account !== "string" || !r.account.trim() || !holder) continue;
      accounts.push({ kind: r.kind as PayAccount["kind"], ...(text(r.name) ? { name: text(r.name) } : {}), account: r.account.trim().slice(0, 40), holder });
    }
    const firstLang = Array.isArray(site.languages) && site.languages[0] === "am" ? "am" : "en";
    return { ordering: site.ordering?.enabled === true, firstLang, delivery: site.ordering?.delivery === true, pay: accounts };
  } catch {
    return { ordering: false, firstLang: "en", delivery: false, pay: [] };
  }
}

/** Published versions never change: what orders need from one is kept per server (a few hundred sites). */
const cache = new Map<string, OrderSite>();
const MAX_CACHED = 500;

/**
 * The live site as orders see it (the published version, not the newest draft), from one read of
 * its site.json, cached per version. Owner-scoped. `version` (the public site's live version) saves
 * the site lookup.
 */
export async function liveOrderSite(deps: Omit<AvailabilityDeps, "store">, ownerId: string, projectId: string, version?: number | null): Promise<OrderSite | null> {
  let live = version;
  if (live == null) {
    const site = await deps.sites.getByProject(ownerId, projectId);
    if (!site || site.status !== "published" || site.publishedVersion == null) return null;
    live = site.publishedVersion;
  }
  const id = `${projectId}:${live}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const json = await deps.projects.versionFile(ownerId, projectId, live, "src/site.json");
  const out: OrderSite = { ...orderSettings(json), items: siteCatalog(json) };
  if (json !== null) {
    while (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
    cache.set(id, out);
  }
  return out;
}
