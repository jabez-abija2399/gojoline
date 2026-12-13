import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { customCodeProblems } from "@/lib/custom-section/guard";
import type { CustomSectionPilot } from "@/lib/custom-section/pilot";
import { reviewGate, type CustomReviewDeps } from "@/lib/custom-section/review";
import { changedBuildInputs } from "./build-inputs";
import { publishProgress, type OnStage } from "./progress";
import { keepPublishedItems } from "@/lib/availability/service";
import type { AvailabilityStore } from "@/lib/availability/store";
import { newPayees, type PayAccount } from "@/lib/safety/payments";
import { movedPage, noticeTargets } from "./hosts";
import { reportError } from "@/lib/observability/report";
import { EXAMPLE_TELEGRAM } from "@/templates/site/src/lib/order-message";
import { orderingRestricted } from "./ordering";
import { scanForms } from "@/lib/cloud/forms";
import type { CloudStore } from "@/lib/cloud/types";
import type { Lock } from "@/lib/lock";
import type { AssetStore } from "@/lib/cloud/assets";
import type { EntitlementsResolver } from "@/lib/billing/entitlements";
import type { ProjectStore } from "@/lib/projects/types";
import type { PublishFile, PublishProvider } from "@/lib/providers/publish/types";
import type { SandboxProvider } from "@/lib/providers/sandbox/types";
import { checkSlug, isDemoSlug, suggestDemoSlug, suggestSlug } from "@/lib/sites/slug";
import { demoEnv, demoUntilFrom } from "@/lib/demos/env";
import type { DemoStore } from "@/lib/demos/types";
import { libraryPhoto, TEMPLATE_ROOT } from "@/lib/template/files";
import { PRESET_IDS, presetSiteJson } from "@/lib/template/presets";
import type { Site, SiteStore } from "@/lib/sites/types";
import type { SiteSettingsStore } from "@/lib/site-info/store";
import { seoEnv } from "@/lib/site-info/seo";
import { publicPatch } from "@/lib/site-info/business";
import { infoLabels } from "@/lib/site-info/labels";
import { takenDownPage } from "@/lib/safety/takedown";
import { publishedSiteHeaders, scanBuiltSite, type ScanIssue } from "./scan";
import { addBadge, badgeIssues } from "@/lib/growth/badge";
import { makeThumb, placeOf, publishedCardSource, type ShowcaseStore } from "@/lib/growth/showcase";
import { reviewMarkupIssues } from "@/lib/reviews/markup";
import { firstAnchorClash } from "@/templates/site/src/lib/anchors";
import { usesReviews } from "@/lib/reviews/bake";
import type { ReviewsShown } from "@/templates/site/src/lib/types";

/** Extra checks before a site goes public (content safety is added in Slice 7). */
export interface PublishGuard {
  /** `source` is the version's editable files (site.json holds every word the site can show). */
  check(input: { files: PublishFile[]; source: Record<string, string>; projectId: string; ownerId: string }): Promise<{ ok: true } | { ok: false; reasons: string[] }>;
}

export interface PublishDeps {
  store: ProjectStore;
  sites: SiteStore;
  sandboxes: SandboxProvider;
  publisher: PublishProvider;
  /**
   * The host sites were published with before `publisher` (the Vercel fallback once Cloudflare
   * is set up). A site still there moves on its next publish; its old address then forwards.
   */
  legacy?: PublishProvider | null;
  lock: Lock;
  appUrl: string;
  /** Origin of the public Data API the site's forms post to (defaults to the app's origin). */
  dataApiOrigin?: string;
  guards?: PublishGuard[];
  /** Special sections (pilot): who may publish them. Without it, a site with one isn't published. */
  customSections?: CustomSectionPilot;
  /**
   * The human check on special sections: a version with one goes live only once an admin approved
   * that exact code and content. Without it, such a version isn't published.
   */
  customReviews?: CustomReviewDeps;
  /** Where form definitions are stored at publish time. */
  cloud?: CloudStore;
  assets?: AssetStore;
  /** Records blocked publishes (moderation trail). */
  audit?: (entry: { actorId: string; action: string; targetType: string; targetId: string; data?: Record<string, unknown> }) => Promise<void>;
  /** Plan limits (site count, badge). Without it: Free limits. */
  entitlements?: EntitlementsResolver;
  /** The owner's Google and share preview (applied at publish). */
  settings?: SiteSettingsStore;
  /** Sold-out marks: those for items the new version no longer has are dropped after a publish. */
  availability?: AvailabilityStore;
  /** Keeps the published name and hero photo for the public showcase card. */
  showcase?: Pick<ShowcaseStore, "savePublished">;
  /** Demo sites (lib/demos): when a new demo rests. Without it demos can't be published. */
  demos?: Pick<DemoStore, "setUntil">;
  /** Called after anything the showcase lists may have changed (clears its cache). */
  showcaseChanged?: () => void;
  /** Building is paused (no sandbox): publishing answers "paused" before doing anything. */
  paused?: boolean;
  /**
   * Tells the owner when a live site's payment account changed (an account takeover's first
   * move); never fails a publish.
   */
  payeesChanged?: (ownerId: string, info: { projectId: string; url: string; accounts: PayAccount[] }) => Promise<void>;
  /** Counts publishes for admin analytics (first time or an update); never fails a publish. */
  countPublish?: (kind: "first" | "update") => Promise<void>;
  /** The approved customer reviews a site with a reviews section shows (lib/reviews/bake.ts); without it, none. */
  reviews?: (ownerId: string, projectId: string) => Promise<ReviewsShown>;
}

/**
 * Live-site features published files have; saved with each publish so the dashboard can say
 * when a site needs one more publish to get them. 1: reads business info, counts visits, rests.
 */
export const SITE_RUNTIME = 1;

export type PublishError =
  | "not_found"
  | "no_version"
  | "unverified"
  | "slug_format"
  | "slug_reserved"
  | "slug_taken"
  | "busy"
  | "taken_down"
  | "build_failed"
  | "blocked"
  | "plan_limit"
  | "unfinished"
  | "form_invalid"
  | "ordering_restricted"
  | "paused"
  | "disk_full"
  | "review_pending"
  | "review_rejected"
  /** The built pages tell search engines about reviews or ratings (the issues say the page and section). */
  | "review_markup"
  /** Two sections on one page share an anchor (`where` says the page and the name). */
  | "anchors"
  | "failed";

export type PublishOutcome =
  | { ok: true; site: Site }
  | { ok: false; error: PublishError; issues?: ScanIssue[]; reasons?: string[]; where?: { page: string; section?: string } };

export interface PublishUser {
  id: string;
  verified: boolean;
  /** An admin: may publish demo sites (an address ending in -demo, lib/demos). */
  admin?: boolean;
}

/** What the publish dialog shows before the owner publishes. */
export async function publishInfo(deps: PublishDeps, user: PublishUser, projectId: string) {
  const project = await deps.store.getProject(user.id, projectId);
  if (!project) return null;
  const site = await deps.sites.getByProject(user.id, projectId);
  const slug = site?.slug ?? suggestSlug(project.name, `site-${projectId.slice(0, 8)}`);
  return {
    slug,
    /** This site is a demo (its address can't change, so neither can that). */
    demo: site ? site.demoUntil != null : false,
    /** Admins only, before the first publish: the address "Publish as demo" would use. */
    demoSlug: !site && user.admin && deps.demos ? suggestDemoSlug(project.name, `site-${projectId.slice(0, 8)}`) : null,
    url: site?.url ?? null,
    status: site?.status ?? null,
    publishedVersion: site?.publishedVersion ?? null,
    /** When it last went online: the dialog checks it after losing the connection mid-publish. */
    publishedAt: site?.publishedAt ? new Date(site.publishedAt).toISOString() : null,
    prefix: deps.publisher.urlFor("SLUG").split("SLUG")[0]!,
    suffix: deps.publisher.urlFor("SLUG").split("SLUG")[1]!,
  };
}

export async function publishSite(deps: PublishDeps, user: PublishUser, projectId: string, requestedSlug: string, opts: { onStage?: OnStage } = {}): Promise<PublishOutcome> {
  const project = await deps.store.getProject(user.id, projectId);
  if (!project) return { ok: false, error: "not_found" };
  if (deps.paused) return { ok: false, error: "paused" };
  // Verification before publish (Phase 1 trust rule).
  if (!user.verified) return { ok: false, error: "unverified" };
  const existing = await deps.sites.getByProject(user.id, projectId);
  if (existing?.status === "taken_down") return { ok: false, error: "taken_down" };

  // The address can't change after the first publish (links people saved keep working).
  const slug = existing?.slug ?? requestedSlug.trim().toLowerCase();
  const problem = checkSlug(slug);
  if (problem) return { ok: false, error: problem === "format" ? "slug_format" : "slug_reserved" };
  // A demo is a site with a demo date (lib/demos). New addresses ending in -demo are kept for them,
  // and only admins publish (or republish) one.
  const demo = existing ? existing.demoUntil != null : isDemoSlug(slug);
  if (demo && (!user.admin || !deps.demos)) return { ok: false, error: "slug_reserved" };
  if (await deps.sites.slugTaken(slug, projectId)) return { ok: false, error: "slug_taken" };

  const latest = await deps.store.latestVersion(user.id, projectId);
  if (!latest) return { ok: false, error: "no_version" };
  // Example details from a template (placeholder phone, [bracketed] text) must not go live.
  if (hasExampleDetails(latest.files["src/site.json"] ?? "")) return { ok: false, error: "unfinished" };
  if (orderingRestricted(latest.files["src/site.json"] ?? "")) return { ok: false, error: "ordering_restricted" };
  // Two sections with one anchor would fail the build's own check: say which, before any build.
  const clash = firstAnchorClash(latest.files["src/site.json"]);
  if (clash) return { ok: false, error: "anchors", where: { page: clash.page, section: clash.id } };
  // A form the Data API can't register would go live unable to take answers: stop before deploying.
  const formScan = scanForms(latest.files["src/site.json"] ?? "");
  if (formScan.invalid.length) {
    console.warn("publish stopped: form not registrable", projectId, formScan.invalid);
    return { ok: false, error: "form_invalid" };
  }
  // A demo's "not the official website" notice must stay visible: nothing in the site may target it.
  if (demo && Object.entries(latest.files).some(([path, text]) => /^src\//.test(path) && /demo-banner/i.test(text))) {
    return { ok: false, error: "blocked", reasons: ["demo_banner"] };
  }
  const plan = deps.entitlements ? await deps.entitlements(user.id) : null;
  // Demos don't count towards the admin's own plan (and aren't counted for it either).
  const firstLive = (existing?.status ?? "pending") !== "published" && !demo;
  // A new live site: one at a time per owner, so parallel publishes can't pass the site limit together.
  const ownerToken = firstLive ? await deps.lock.acquire(`publish-owner:${user.id}`, 6 * 60_000) : null;
  if (firstLive && !ownerToken) return { ok: false, error: "busy" };
  try {
    if (firstLive && (await deps.sites.countPublished(user.id, projectId)) >= (plan?.maxSites ?? 1)) {
      return { ok: false, error: "plan_limit" };
    }
    // A new demo's week is written with its address, so a demo can't exist without one; republishing doesn't add time.
    const demoUntil = demo && !existing ? demoUntilFrom(new Date()) : undefined;
    return await deployLocked(deps, user, projectId, { existing, slug, latest, plan, project, formScan, mustBeLatest: true, onStage: opts.onStage, demoUntil });
  } finally {
    if (ownerToken) await deps.lock.release(`publish-owner:${user.id}`, ownerToken);
  }
}

/**
 * Publishes a live site again, from the version that is live now (not the newest draft), to the
 * current host: the same checks, badge and form registration as an owner's publish. Used to move
 * sites between hosts (scripts/republish-all.mts). The owner's resting switch carries over; a
 * taken-down site is never republished. The old host isn't touched here (see forwardOldAddress).
 */
export async function republishLive(deps: PublishDeps, ownerId: string, projectId: string): Promise<PublishOutcome> {
  const project = await deps.store.getProject(ownerId, projectId);
  if (!project) return { ok: false, error: "not_found" };
  if (deps.paused) return { ok: false, error: "paused" };
  const existing = await deps.sites.getByProject(ownerId, projectId);
  if (existing?.status === "taken_down") return { ok: false, error: "taken_down" };
  if (!existing || existing.status !== "published" || existing.publishedVersion == null) return { ok: false, error: "no_version" };
  // An address reserved since it was taken (a mail or DNS name on our domain) is never served here.
  const problem = checkSlug(existing.slug);
  if (problem) {
    console.warn("republish skipped: reserved address", existing.slug, problem);
    return { ok: false, error: problem === "format" ? "slug_format" : "slug_reserved" };
  }
  const version = await deps.store.getVersion(ownerId, projectId, existing.publishedVersion);
  if (!version) return { ok: false, error: "no_version" };
  if (hasExampleDetails(version.files["src/site.json"] ?? "")) return { ok: false, error: "unfinished" };
  if (orderingRestricted(version.files["src/site.json"] ?? "")) return { ok: false, error: "ordering_restricted" };
  const clash = firstAnchorClash(version.files["src/site.json"]);
  if (clash) return { ok: false, error: "anchors", where: { page: clash.page, section: clash.id } };
  const formScan = scanForms(version.files["src/site.json"] ?? "");
  if (formScan.invalid.length) return { ok: false, error: "form_invalid" };
  const plan = deps.entitlements ? await deps.entitlements(ownerId) : null;
  return deployLocked({ ...deps, legacy: null }, { id: ownerId, verified: true }, projectId, { existing, slug: existing.slug, latest: version, plan, project, formScan, count: false });
}

/**
 * The old address forwards to the new one (same path) and stops showing old content. A failure
 * is retried on the next publish; until then takedowns also reach the old host.
 */
export async function forwardOldAddress(deps: Pick<PublishDeps, "legacy" | "sites">, ownerId: string, site: { projectId: string; slug: string; legacyProjectId: string; url: string }): Promise<boolean> {
  if (!deps.legacy) return false;
  const page = Buffer.from(movedPage(site.url));
  try {
    await deps.legacy.publish({ slug: site.slug, files: [{ path: "index.html", data: page }, { path: "404.html", data: page }], headers: publishedSiteHeaders(), providerProjectId: site.legacyProjectId, redirectTo: site.url });
    await deps.legacy.restrictOldDeployments?.(site.legacyProjectId);
    await deps.sites.clearLegacy(ownerId, site.projectId);
    return true;
  } catch (e) {
    reportError("old host forward failed", e, { projectId: site.projectId });
    return false;
  }
}

async function deployLocked(
  deps: PublishDeps,
  user: PublishUser,
  projectId: string,
  ctx: { existing: Site | null; slug: string; latest: NonNullable<Awaited<ReturnType<ProjectStore["latestVersion"]>>>; plan: Awaited<ReturnType<EntitlementsResolver>> | null; project: NonNullable<Awaited<ReturnType<ProjectStore["getProject"]>>>; formScan: ReturnType<typeof scanForms>; count?: boolean; mustBeLatest?: boolean; onStage?: OnStage; demoUntil?: Date },
): Promise<PublishOutcome> {
  const { existing, slug, latest, plan, project, formScan } = ctx;
  const progress = publishProgress(ctx.onStage);
  progress.stage("preparing");
  // Claim the address in our database before anything is deployed (atomic, unique).
  if (!existing && !(await deps.sites.reserve(user.id, projectId, slug, deps.publisher.name, ctx.demoUntil))) return { ok: false, error: "slug_taken" };

  const token = await deps.lock.acquire(`project:${projectId}`, 6 * 60_000);
  if (!token) return { ok: false, error: "busy" };
  try {
    // The version checked above must still be the latest once the project is ours (an edit that
    // landed in between is published on the next try, after its own checks).
    if (ctx.mustBeLatest && (await deps.store.latestVersion(user.id, projectId))?.number !== latest.number) return { ok: false, error: "busy" };
    const reserved = existing ?? (await deps.sites.getByProject(user.id, projectId));
    const badgeOn = !plan || plan.badge;
    const apiOrigin = deps.dataApiOrigin ?? new URL(deps.appUrl).origin;
    const url = deps.publisher.urlFor(slug);
    // Special sections: published only for owners in the pilot, and only if they pass today's checks (before any build runs them).
    const pilot = deps.customSections ? await deps.customSections.enabled(user.id).catch(() => false) : false;
    const customProblems = await customCodeProblems(latest.files, pilot);
    if (customProblems.length) {
      await deps.audit?.({ actorId: user.id, action: "publish.blocked", targetType: "project", targetId: projectId, data: { reasons: ["custom_code"], problems: customProblems.slice(0, 5), version: latest.number } }).catch(() => undefined);
      return { ok: false, error: "blocked", reasons: ["custom_code"] };
    }
    progress.stage("building");
    const build = await buildLiveFiles(deps, { ownerId: user.id, projectId, locale: project.locale, files: latest.files, siteKey: reserved?.siteKey ?? null, url, slug, name: project.name, demo: reserved?.demoUntil != null });
    if (!build.ok) {
      console.warn("publish build failed", projectId, build.output.slice(-1500));
      return { ok: false, error: build.changed ? "busy" : "build_failed" };
    }
    progress.stage("checking");
    // No review or rating markup for search engines at all (lib/reviews/markup.ts); the owner is told where it is.
    const markup = reviewMarkupIssues(build.files);
    const issues = [...scanBuiltSite(build.files, { allowedFormOrigins: [apiOrigin] }), ...markup, ...(badgeOn ? badgeIssues(latest.files["src/styles.css"], build.files) : [])];
    if (issues.length) {
      if (markup.length) await deps.audit?.({ actorId: user.id, action: "publish.blocked", targetType: "project", targetId: projectId, data: { reasons: ["review_markup"], where: markup.slice(0, 5).map((i) => `${i.page ?? ""}#${i.section ?? ""} ${i.detail}`), version: latest.number } }).catch(() => undefined);
      return { ok: false, error: markup.length === issues.length ? "review_markup" : "blocked", issues };
    }
    for (const guard of deps.guards ?? []) {
      const verdict = await guard.check({ files: build.files, source: latest.files, projectId, ownerId: user.id });
      if (!verdict.ok) {
        await deps.audit?.({ actorId: user.id, action: "publish.blocked", targetType: "project", targetId: projectId, data: { reasons: verdict.reasons, version: latest.number } }).catch(() => undefined);
        return { ok: false, error: "blocked", reasons: verdict.reasons };
      }
    }

    // Special sections: an admin approves this exact code and content first (admins' own sites too).
    const review = await reviewGate(deps.customReviews, { projectId, ownerId: user.id, slug, files: latest.files, built: build.files });
    if (review.gate === "unavailable") return { ok: false, error: "blocked", reasons: ["custom_review"] };
    if (review.gate === "pending" || review.gate === "rejected") {
      await deps.audit?.({ actorId: user.id, action: "publish.blocked", targetType: "project", targetId: projectId, data: { reasons: [`custom_review_${review.gate}`], review: review.review?.id, version: latest.number } }).catch(() => undefined);
      return { ok: false, error: review.gate === "pending" ? "review_pending" : "review_rejected" };
    }

    // The plan alone decides (Free: shown); nothing the AI writes can change it. Added after the
    // checks, outside the site's app, where the site's CSS can't hide it.
    if (badgeOn) build.files = addBadge(build.files, deps.appUrl, slug);
    // An admin may have taken the site down while this build ran.
    if ((await deps.sites.getByProject(user.id, projectId))?.status === "taken_down") return { ok: false, error: "taken_down" };
    progress.stage("going_live");
    const result = await deps.publisher.publish({
      slug,
      files: build.files,
      headers: publishedSiteHeaders({ dataApiOrigin: apiOrigin }),
      providerProjectId: existing?.providerProjectId ?? null,
    });
    // A site moving hosts keeps its old project on record until the old address forwards.
    const moving = Boolean(existing?.providerProjectId) && existing!.provider !== deps.publisher.name;
    const legacyProjectId = moving ? existing!.providerProjectId : (existing?.legacyProjectId ?? null);
    const site = await deps.sites.savePublished(user.id, {
      projectId,
      slug,
      provider: deps.publisher.name,
      providerProjectId: result.providerProjectId,
      legacyProjectId,
      url: result.url,
      publishedVersion: latest.number,
      lastDeploymentId: result.deploymentId,
      publishedAt: new Date(),
      runtimeVersion: SITE_RUNTIME,
    });
    // A live site whose payment account changed: recorded, and the owner told on their own channels.
    if (existing?.publishedVersion != null) {
      const live = await deps.store.getVersion(user.id, projectId, existing.publishedVersion).catch(() => null);
      const accounts = newPayees(live?.files["src/site.json"] ?? null, latest.files["src/site.json"] ?? "");
      if (live && accounts.length) {
        await deps.audit?.({ actorId: user.id, action: "publish.pay_changed", targetType: "project", targetId: projectId, data: { accounts: accounts.map((a) => `${a.kind}:${a.account}`), version: latest.number } }).catch(() => undefined);
        void deps.payeesChanged?.(user.id, { projectId, url: site.url ?? result.url, accounts }).catch((e: unknown) => reportError("payee alert failed", e, { projectId }));
      }
    }
    // Counted in the background: a slow analytics write never holds up a publish.
    if (ctx.count !== false) void deps.countPublish?.(existing?.publishedAt ? "update" : "first").catch(() => undefined);
    // Resting sites stay resting: the new deployment replaced the host's flag.
    if (site.offlineAt) await deps.publisher.setResting?.(result.providerProjectId, true, result.deploymentId).catch((e: unknown) => reportError("resting switch failed", e, { projectId }));
    if (legacyProjectId && deps.legacy) await forwardOldAddress(deps, user.id, { projectId, slug, legacyProjectId, url: result.url });
    await saveShowcaseCard(deps, user.id, projectId, project.locale, latest.files["src/site.json"], build.files).catch((e: unknown) => reportError("showcase card failed", e, { projectId }));
    // Forms on the live site accept answers only in the shape published here.
    await deps.cloud?.saveForms(site.id, formScan.forms);
    if (deps.availability) await keepPublishedItems(deps.availability, user.id, projectId, latest.files["src/site.json"]).catch((e: unknown) => reportError("sold-out cleanup failed", e, { projectId }));
    console.info("publish timings", JSON.stringify({ projectId, version: latest.number, files: build.files.length, ...progress.timings() }));
    return { ok: true, site };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "unknown";
    if (msg === "Site is taken down") {
      // Taken down during the deploy: put the notice back over what was just deployed.
      const site = await deps.sites.getByProject(user.id, projectId);
      if (site) {
        // The files just went to deps.publisher (whatever the record says), and the site may
        // still live on the old host too: the notice goes everywhere it could be seen.
        const files = [{ path: "index.html", data: Buffer.from(takenDownPage()) }, { path: "404.html", data: Buffer.from(takenDownPage()) }];
        const missing: string[] = [];
        const targets = noticeTargets(site, deps.publisher, deps.legacy, { includeCurrent: true, missing });
        if (missing.length) reportError("takedown redeploy failed", new Error(`no_host:${missing.join(",")}`), { projectId });
        for (const t of targets) {
          try {
            const r = await t.host.publish({ slug, files, headers: publishedSiteHeaders(), providerProjectId: t.projectId });
            await t.host.restrictOldDeployments?.(r.providerProjectId);
          } catch (e) {
            reportError("takedown redeploy failed", e, { projectId, host: t.host.name });
          }
        }
      }
      return { ok: false, error: "taken_down" };
    }
    // disk_full: the admin alert is this report (Sentry), named so it stands out.
    reportError(msg === "disk_full" ? "publish refused: sites disk almost full" : "publish failed", error, { projectId });
    return { ok: false, error: msg === "slug_taken" ? "slug_taken" : msg === "disk_full" ? "disk_full" : "failed" };
  } finally {
    await deps.lock.release(`project:${projectId}`, token);
  }
}

/**
 * The finished site as it goes live: the version's files built in the sandbox with the owner's
 * photos, Google preview and quick details, and sample photos from our own library. Used to
 * publish and for "Download your website" (the same pages, so a download matches the live site).
 */
export async function buildLiveFiles(
  deps: Pick<PublishDeps, "sandboxes" | "assets" | "settings" | "appUrl" | "dataApiOrigin" | "publisher" | "reviews">,
  site: { ownerId: string; projectId: string; locale: "en" | "am"; files: Record<string, string>; siteKey: string | null; url: string; slug: string; name?: string; demo?: boolean },
): Promise<{ ok: true; files: PublishFile[]; reviews: ReviewsShown | null } | { ok: false; output: string; changed?: string[] }> {
  const apiOrigin = deps.dataApiOrigin ?? new URL(deps.appUrl).origin;
  const sandbox = await deps.sandboxes.open(site.projectId, site.files);
  const photos = deps.assets ? await deps.assets.files(site.ownerId, site.projectId) : [];
  if (deps.assets) await sandbox.writeAssets(photos);
  const settings = deps.settings ? await deps.settings.get(site.ownerId, site.projectId) : null;
  const seo = settings ? seoEnv(settings.seo, photos.map((p) => p.path.replace(/^public\/images\//, ""))) : undefined;
  // The owner's quick details go into the prerendered pages (no shift when the live copy loads).
  // "Closed today" is left out: it only ever applies to one day, so it always comes at runtime.
  const baked = publicPatch(settings?.business ?? null, infoLabels(), 0, { baked: true });
  // Approved customer reviews, read now: built in through the environment (never a file the
  // sandbox or the AI could change); the built pages are checked against exactly this.
  const reviews = deps.reviews && usesReviews(site.files["src/site.json"]) ? await deps.reviews(site.ownerId, site.projectId) : null;
  const build = await sandbox.buildForPublish({
    VITE_SITE_URL: site.url,
    VITE_SITE_ID: site.projectId,
    VITE_REPORT_URL: `${deps.appUrl.replace(/\/$/, "")}/${site.locale}/report?site=${encodeURIComponent(site.slug)}`,
    VITE_DATA_API_URL: apiOrigin,
    // A free demo gets no key: its forms, orders and bookings stay switched off (the Data API refuses them too).
    ...(site.siteKey && !site.demo ? { VITE_SITE_KEY: site.siteKey } : {}),
    ...(seo ? { VITE_SEO: seo } : {}),
    ...(Object.keys(baked).length ? { VITE_LIVE: JSON.stringify(baked) } : {}),
    ...(deps.publisher.setResting ? { VITE_REST_AT_HOST: "1" } : {}),
    ...(reviews?.items.length ? { VITE_REVIEWS: JSON.stringify(reviews) } : {}),
    // A free demo: its banner, and no search engine listing.
    ...(site.demo ? demoEnv(site.slug, site.name ?? "", deps.appUrl, site.locale) : {}),
  });
  if (!build.ok) return { ok: false, output: build.output };
  // What was built must be exactly what was checked: nothing may have rewritten the sandbox's
  // content, styles or special sections while the build ran (it is shared with the preview).
  const changed = await changedBuildInputs(sandbox, site.files);
  if (changed.length) {
    reportError("build inputs changed during a publish build", new Error(changed.join(",")), { projectId: site.projectId });
    return { ok: false, output: `changed during the build: ${changed.join(", ")}`, changed };
  }
  // Sample photos are published from our own library and owner photos (with their phone copies)
  // from the photo store, never from the sandbox's copy: the sandbox is shared with the preview,
  // keeps files of deleted photos and the AI can write there. A name that isn't ours is dropped,
  // so every published photo is one the photo check below sees (or a copy we made of it).
  const ours = new Map(photos.map((p) => [p.path.replace(/^public\//, ""), p.data]));
  const files = build.files.flatMap((f) => {
    if (f.path.startsWith("images/")) {
      const data = ours.get(f.path);
      return data ? [{ path: f.path, data }] : [];
    }
    const name = /^stock\/([a-z0-9-]+\.webp)$/.exec(f.path)?.[1];
    if (!f.path.startsWith("stock/")) return [f];
    const data = name ? libraryPhoto(name) : null;
    return data ? [{ path: f.path, data }] : [];
  });
  return { ok: true, files, reviews };
}

/** The showcase card from what was just published (the checked version and its built photo). */
async function saveShowcaseCard(deps: PublishDeps, ownerId: string, projectId: string, locale: "en" | "am", siteJson: string | undefined, files: PublishFile[]) {
  if (!deps.showcase) return;
  const src = publishedCardSource(siteJson, locale);
  if (!src) return;
  // The address visitors see: the owner's Business info replaces the site's own. A template's
  // sample address is never shown as where a business is.
  const info = deps.settings ? await deps.settings.get(ownerId, projectId) : null;
  const own = info?.business?.address;
  const address = (typeof own === "string" ? own : (own?.[locale] ?? own?.en ?? own?.am))?.trim() || src.address;
  const place = templateAddresses().has(address.trim()) ? null : placeOf(address);
  // Only an owner's own photo stands for a real business on the home page, never a library sample.
  const ownPhoto = src.hero?.startsWith("/images/") ?? false;
  await deps.showcase.savePublished(ownerId, projectId, { name: src.name, place, ownPhoto, locale, thumb: await makeThumb(files, src.hero) });
  deps.showcaseChanged?.();
}

let sampleAddresses: Set<string> | null = null;
/** Every address the starter and the templates come with, in both languages. */
function templateAddresses(): Set<string> {
  sampleAddresses ??= new Set(
    [readFileSync(join(TEMPLATE_ROOT, "src", "site.json"), "utf8"), ...PRESET_IDS.map((id) => presetSiteJson(id))].flatMap((json) => {
      const a = (JSON.parse(json) as { business?: { address?: string | { en?: string; am?: string } } }).business?.address;
      return (typeof a === "string" ? [a] : Object.values(a ?? {})).filter((x): x is string => typeof x === "string").map((x) => x.trim());
    }),
  );
  return sampleAddresses;
}

/** Telegram names the starter templates use as examples. Anyone could register them and receive a site's customers. */
/** One list for the publish check and the site's basket (which never sends orders to these). */
export { EXAMPLE_TELEGRAM };

type Json = Record<string, unknown>;
const isStock = (image: unknown) => typeof (image as Json | undefined)?.src === "string" && ((image as Json).src as string).startsWith("/stock/");
const texts = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v as Json).filter((x): x is string => typeof x === "string") : []);

/** Starters whose cards are invented: a studio's sample clients and projects, a shop's sample products (shown in strangers' photos, at made-up prices). */
const CLIENT_WORK_PRESETS = new Set<string>(["agency", "boutique", "architect", "dining", "folio", "estate", "voyage", "exhibit"]);

/**
 * The reviews, quotes and people a site shows, with whether each sits beside a sample photo.
 * `work` adds every card title: compared only with the sample projects of CLIENT_WORK_PRESETS.
 */
function isArtwork(image: unknown): boolean {
  return isStock(image) && String((image as Json).src).startsWith("/stock/art-card-");
}

function peopleAndQuotes(site: unknown, work = false): { text: string; samplePhoto: boolean }[] {
  const out: { text: string; samplePhoto: boolean }[] = [];
  // A studio's or person's sample name ("Kebero Studio", "Ruth Mekonnen").
  if (work) for (const t of texts((site as Json | null)?.name)) out.push({ text: `name:${t}`, samplePhoto: false });
  const pages = (site as Json | null)?.pages;
  for (const page of Array.isArray(pages) ? pages : []) {
    for (const s of (Array.isArray((page as Json).sections) ? (page as Json).sections : []) as Json[]) {
      const items = (Array.isArray(s.items) ? s.items : []) as Json[];
      // Library photos of other people's paintings and sculptures (art-card-*) are the sample works of
      // the gallery starter: shown on a live site, they would be sold or claimed as the owner's own.
      // A card's own page counts too: its gallery and story photos are shown on the live site.
      const detailPhotos = (i: Json) => {
        const d = (i.detail ?? {}) as Json;
        return [...(Array.isArray(d.photos) ? d.photos : []), ...(Array.isArray(d.blocks) ? (d.blocks as Json[]).map((b) => b.image) : [])];
      };
      const shown = [s.image, ...(Array.isArray(s.images) ? s.images : []), ...items.flatMap((i) => [i.image, ...(Array.isArray(i.photos) ? i.photos : []), ...detailPhotos(i)])];
      if (shown.some(isArtwork)) out.push({ text: "art:sample-work", samplePhoto: true });
      if (s.type === "testimonials") for (const i of items) for (const t of texts(i.quote)) out.push({ text: t, samplePhoto: false });
      if (s.type === "quote") for (const t of texts(s.quote)) out.push({ text: t, samplePhoto: Boolean(s.name) && isStock(s.image) });
      // A sample person quoted (an invented artist or founder) must not be credited with the owner's words.
      if (s.type === "quote" && work) for (const t of texts(s.name)) out.push({ text: `quoted:${t}`, samplePhoto: false });
      if (s.type === "cards" && s.layout === "people") for (const i of items) for (const t of texts(i.title)) out.push({ text: t, samplePhoto: isStock(i.image) || detailPhotos(i).some(isStock) });
      // A studio's sample clients: keeping them would claim work for businesses it never had.
      else if (s.type === "cards" && work)
        for (const i of items) {
          const price = i.price as { amountMinor?: number; currency?: string } | undefined;
          // A place tile (a name, a line, maybe a fact like "3 days"; no price or story) is compared
          // as the name with its line, so a real "Bole" or "Lalibela" card is never mistaken for the sample.
          if (!price && !i.description) {
            // Per language, from trimmed text, so key order or an edit to the other language doesn't matter.
            const title = (i.title ?? {}) as Json;
            const sub = (i.subtitle ?? {}) as Json;
            for (const lang of Object.keys(title)) {
              const a = typeof title[lang] === "string" ? (title[lang] as string).trim() : "";
              const b = typeof sub[lang] === "string" ? (sub[lang] as string).trim() : "";
              if (a) out.push({ text: `place:${lang}:${a}|${b}`, samplePhoto: false });
            }
            continue;
          }
          for (const t of texts(i.title)) out.push({ text: t, samplePhoto: false });
          // A kept sample listing or product: its library photo with its price, renamed or not.
          if (price && isStock(i.image)) out.push({ text: `listing:${(i.image as Json).src as string}|${price.amountMinor}|${price.currency}`, samplePhoto: false });
          for (const t of texts(i.description)) out.push({ text: `about:${t}`, samplePhoto: false });
          // Their facts too (place, year, area): renaming a sample project must not keep its claims.
          if (Array.isArray(i.meta) && i.meta.length) out.push({ text: `meta:${JSON.stringify(i.meta)}`, samplePhoto: false });
        }
      // Big numbers ("1,200+ shops", "15 years") are claims: a template's sample figures must not go live.
      if (s.type === "stats") for (const i of items) out.push({ text: `stat:${JSON.stringify(i.value)}|${JSON.stringify(i.label)}`, samplePhoto: false });
      // A restaurant's sample dishes and prices (only compared with CLIENT_WORK_PRESETS' menus).
      if (s.type === "menu" && work)
        for (const c of (Array.isArray(s.categories) ? s.categories : []) as Json[])
          for (const i of (Array.isArray(c.items) ? c.items : []) as Json[]) {
            for (const t of texts(i.name)) out.push({ text: `dish:${t}`, samplePhoto: false });
            for (const t of texts(i.description)) out.push({ text: `dish:${t}`, samplePhoto: false });
          }
      // A portrait hero is the person the site is about: a library photo there is a stranger's face.
      if (s.type === "hero" && s.variant === "portrait" && isStock(s.image)) out.push({ text: "hero:portrait", samplePhoto: true });
      // A sample work history (only compared with CLIENT_WORK_PRESETS' timelines).
      if (s.type === "timeline" && work) for (const i of items) out.push({ text: `timeline:${JSON.stringify([i.period, i.title])}`, samplePhoto: false });
      // A giving goal is a claim about real money: the templates' sample goals must not go live.
      const goal = (s.type === "give" ? (s as { goal?: { raised?: { amountMinor?: number }; target?: { amountMinor?: number } } }).goal : undefined);
      if (goal) out.push({ text: `goal:${goal.raised?.amountMinor}/${goal.target?.amountMinor}`, samplePhoto: false });
    }
  }
  return out;
}

let sampleTexts: Set<string> | null = null;
/** Every review, quote and person's name the starter templates show as examples. */
function templateSamples(): Set<string> {
  sampleTexts ??= new Set(PRESET_IDS.flatMap((id) => peopleAndQuotes(JSON.parse(presetSiteJson(id)), CLIENT_WORK_PRESETS.has(id)).map((p) => p.text.trim())));
  return sampleTexts;
}

/**
 * True while a site still shows a template's examples: the placeholder phone or Telegram name,
 * [bracketed] text, a template's invented reviews, quotes, staff, sample clients, numbers or giving goal, or a named person shown
 * with a sample photo (a stranger's face must never stand for someone at the business).
 */
export function hasExampleDetails(siteJson: string): boolean {
  let found = false;
  const walk = (v: unknown) => {
    if (found) return;
    if (typeof v === "string") found = /\+251 ?911 ?000 ?000/.test(v) || /\b0911 ?000 ?000\b/.test(v) || /\[[^\]\n]{2,40}\]/.test(v) || EXAMPLE_TELEGRAM.test(v.trim()) || /t\.me\/(yourbusiness|yourchurch|bolebunahouse)\b/i.test(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  try {
    const site = JSON.parse(siteJson) as unknown;
    walk(site);
    if (found) return true;
    const samples = templateSamples();
    return peopleAndQuotes(site, true).some((p) => p.samplePhoto || samples.has(p.text.trim()));
  } catch {
    return false;
  }
}
