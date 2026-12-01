import "server-only";
import { cache } from "react";
import { PLAN_FEATURES } from "@/lib/billing/plans";
import { liveAddress, ownerAllowance, ownerSites } from "@/lib/app/shell-data";
import { SITE_RUNTIME } from "@/lib/publish/service";
import { services } from "@/lib/server/services";
import { visitStats, type VisitStats } from "@/lib/visits/stats";
import { answerStats, messagePreview, setupSteps } from "./stats";

const DAY = 86_400_000;
const none = { total: 0, waiting: 0 };

export type SiteState = "live" | "resting" | "draft" | "taken_down";

/**
 * What every tab's header needs: the site's state and the exact message counts (the tab badge
 * counts New). Cached per request, so Home reuses it. Every read is scoped to this owner.
 */
export const loadHeader = cache(async (ownerId: string, projectId: string) => {
  const svc = services();
  const [sites, counts, ordersWaiting, bookingsWaiting, reviewsWaiting] = await Promise.all([
    ownerSites(ownerId).catch(() => []),
    svc.cloud?.countSubmissions(ownerId, projectId).catch(() => none) ?? none,
    svc.orders.waiting(ownerId, projectId).catch(() => 0),
    svc.bookings.waiting(ownerId, projectId).catch(() => 0),
    svc.reviews.pending(ownerId, projectId).catch(() => 0),
  ]);
  const entry = sites.find((s) => s.project.id === projectId);
  // The sidebar's list already holds the site; only an older project (past its 100) is looked up.
  const site = entry ? entry.site : ((await svc.publish?.sites.getByProject(ownerId, projectId).catch(() => null)) ?? null);
  const address = liveAddress(site ? { status: site.status, slug: site.slug, url: site.url, customDomain: site.customDomain, customDomainVerifiedAt: site.customDomainVerifiedAt } : null);
  const status: SiteState = site?.status === "taken_down" ? "taken_down" : !address ? "draft" : site?.offlineAt ? "resting" : "live";
  return {
    project: entry?.project ?? null,
    site,
    counts,
    /** Orders waiting for the owner (new, or a payment to check): counted on the Messages tab. */
    ordersWaiting,
    /** Booking requests still to confirm: counted on the Messages tab too. */
    bookingsWaiting,
    /** Customer reviews waiting for approval: counted on the Messages tab too. */
    reviewsWaiting,
    address,
    status,
    /** Published before the live site read business info and counted visits: one more publish brings them. */
    outdated: Boolean(address && (site?.runtimeVersion ?? 0) < SITE_RUNTIME),
    /**
     * The site is live on a host we no longer publish to (Vercel, paused since 2026-11-19): one
     * more publish brings it back at this address on the current host. Null when nothing to move.
     */
    moveTo: site && site.status === "published" && svc.publish && !svc.publish.paused && site.provider !== undefined && site.provider !== svc.publish.publisher.name ? svc.publish.publisher.urlFor(site.slug) : null,
  };
});

const noVisits = (): VisitStats => ({ perDay: Array.from({ length: 14 }, (_, i) => ({ day: new Date(Date.now() - (13 - i) * DAY + 3 * 3_600_000).toISOString().slice(0, 10), value: 0 })), thisWeek: 0, lastWeek: 0, sources: {}, devices: {}, any: false });

/** Everything Home shows, read at once. A failed read shows as empty, never as a broken page. */
export async function loadHome(ownerId: string, projectId: string, locale: "en" | "am") {
  const svc = services();
  const builder = svc.builder!;
  const [header, versions, perDay, recent, photos, telegram, allowance, settings, visits] = await Promise.all([
    loadHeader(ownerId, projectId),
    builder.store.versionStats(ownerId, projectId).catch(() => ({ count: 0, lastAt: null })),
    svc.cloud?.answersPerDay(ownerId, projectId, new Date(Date.now() - 15 * DAY)).catch(() => []) ?? [],
    svc.cloud?.listSubmissions(ownerId, projectId, 4).catch(() => []) ?? [],
    builder.assets?.list(ownerId, projectId).catch(() => []) ?? [],
    svc.telegram?.store.byUser(ownerId).catch(() => null) ?? null,
    ownerAllowance(ownerId),
    svc.siteSettings.get(ownerId, projectId).catch(() => ({ business: null, seo: null })),
    visitStats({ ...svc.visits, owns: async (o, p) => Boolean(await builder.store.getProject(o, p)) }, ownerId, projectId).catch(() => noVisits()),
  ]);
  const { site, address } = header;
  const messages = answerStats(perDay, header.counts);

  // The heading of each form the latest messages came from ("Booking", "Order"), in one read.
  const siteId = recent[0]?.siteId;
  const defs = siteId ? await (svc.cloud?.getForms(siteId, [...new Set(recent.map((a) => a.formKey))]).catch(() => []) ?? []) : [];
  const headings = new Map(defs.map((d) => [d.id, d.heading[locale] ?? d.heading.en ?? d.heading.am ?? d.id]));
  const b = settings.business;

  return {
    status: header.status,
    outdated: header.outdated,
    moveTo: header.moveTo,
    address,
    messages,
    visits,
    recent: recent.map((a) => ({ id: a.id, heading: headings.get(a.formKey) ?? a.formKey, preview: messagePreview(a.data), createdAt: a.createdAt, status: a.status })),
    steps: setupSteps({
      hasVersion: versions.count > 0,
      live: !!address,
      info: Boolean(b && (b.phone || b.whatsapp || b.telegram || Object.keys(b.hours ?? {}).length)),
      photos: photos.length,
      telegram: !!telegram,
      ownDomain: !!(site?.customDomain && site.customDomainVerifiedAt),
    }),
    canOwnDomain: PLAN_FEATURES[allowance?.plan ?? "free"].customDomain,
    /** Telegram alerts are on this plan (Free: the step leads to the plans instead). */
    canTelegram: PLAN_FEATURES[allowance?.plan ?? "free"].telegramNotify,
  };
}

export type Home = Awaited<ReturnType<typeof loadHome>>;

/** Everything "Get customers" shows: where the site is, who came from where, and the steps done. */
export async function loadGrow(ownerId: string, projectId: string, locale: "en" | "am") {
  const svc = services();
  const builder = svc.builder!;
  const [header, latest, visits, done] = await Promise.all([
    loadHeader(ownerId, projectId),
    builder.store.latestVersion(ownerId, projectId).catch(() => null),
    visitStats({ ...svc.visits, owns: async (o, p) => Boolean(await builder.store.getProject(o, p)) }, ownerId, projectId).catch(() => noVisits()),
    svc.siteSettings.growthDone(ownerId, projectId).catch(() => [] as string[]),
  ]);
  let site: { name?: unknown; tagline?: unknown; theme?: Record<string, unknown>; ordering?: { enabled?: unknown } } = {};
  try {
    const parsed: unknown = JSON.parse(latest?.files["src/site.json"] ?? "{}");
    if (parsed && typeof parsed === "object") site = parsed as typeof site;
  } catch {
    // An unreadable site.json shows plain pictures.
  }
  // site.json is checked here too: only strings reach the page and the pictures.
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : undefined);
  const pick = (v: unknown) => {
    const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
    return str(o[locale]) ?? str(o.en) ?? str(o.am) ?? "";
  };
  const hex = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
  return {
    status: header.status,
    address: header.address,
    visitors: visits.perDay.reduce((n, d) => n + d.value, 0),
    sources: visits.sources,
    done,
    name: pick(site.name),
    tagline: pick(site.tagline),
    ordering: site.ordering?.enabled === true,
    /** The site's own colours, for the share pictures. */
    colours: { primary: hex(site.theme?.primary, "#121212"), background: hex(site.theme?.background, "#FBF9F6"), text: hex(site.theme?.text, "#121212") },
  };
}

export type Grow = Awaited<ReturnType<typeof loadGrow>>;
