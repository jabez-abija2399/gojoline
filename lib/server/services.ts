import { addisDay } from "@/lib/dashboard/stats";
import { DbAnalytics, MemoryAnalytics, type AnalyticsSource } from "@/lib/analytics/report";
import { DbEventStore, MemoryEventStore, type EventStore } from "@/lib/analytics/store";
import "server-only";
import { PausedLLMProvider, PausedSandboxProvider } from "@/lib/providers/sandbox/paused";
import { DockerSandboxProvider } from "@/lib/providers/sandbox/docker";
import { PausedPublishProvider } from "@/lib/providers/publish/paused";
import { DbAdminStats, MemoryAdminStats, type AdminStats } from "@/lib/admin/stats";
import type { PaymentNoticeDeps } from "@/lib/billing/notify";
import { emailSender } from "@/lib/providers/notify/pick";
import { DbSettingsStore, MemorySettingsStore } from "@/lib/billing/settings";
import { LLMContentClassifier } from "@/lib/safety/classifier";
import { HeuristicSizer, LLMRequestSizer } from "@/lib/agent/size";
import { LLMCvReader, SampleCvReader, type CvReader } from "@/lib/cv/reader";
import { ContentGuard, checkOwnerText } from "@/lib/safety/guard";
import { payeeAlert } from "@/lib/safety/payee-alert";
import { DbReportStore, MemoryReportStore, type ReportStore } from "@/lib/safety/reports";
import type { ModerationDeps } from "@/lib/safety/takedown";
import type { SiteAdminStore } from "@/lib/sites/types";
import type { UsageReport } from "@/lib/providers/llm/usage-log";
import { Redis } from "@upstash/redis";
import type { BuilderDeps } from "@/lib/builder/service";
import { getDb } from "@/lib/db/client";
import { DbProjectStore } from "@/lib/projects/db-store";
import { MemoryProjectStore } from "@/lib/projects/memory-store";
import { DbUsageLogger } from "@/lib/providers/llm/db-usage-log";
import { DbWaitlistStore } from "@/lib/waitlist/db-store";
import { AnthropicLLMProvider } from "@/lib/providers/llm/anthropic";
import { DemoLLMProvider } from "@/lib/providers/llm/demo";
import { DEFAULT_MODEL } from "@/lib/providers/llm/pricing";
import { MemoryUsageLogger, type UsageLogger } from "@/lib/providers/llm/usage-log";
import { MemorySandboxProvider } from "@/lib/providers/sandbox/memory";
import { VercelSandboxProvider } from "@/lib/providers/sandbox/vercel";
import { MemoryRateLimiter, type RateLimiter } from "@/lib/rate-limit";
import { DenyAllRateLimiter, UpstashRateLimiter } from "@/lib/rate-limit/upstash";
import { templateFiles } from "@/lib/template/files";
import { customSectionPilot } from "@/lib/custom-section/pilot";
import { DbCustomReviewStore } from "@/lib/custom-section/db-review";
import { e2eCustomPilot } from "@/lib/custom-section/e2e";
import { MemoryCustomReviewStore } from "@/lib/custom-section/review";
import { noticeReviewWaiting } from "@/lib/custom-section/review-notify";
import { adminCheck } from "@/lib/admin/admin-lookup";
import { inBackground } from "@/lib/server/background";
import type { NewsletterDeps } from "@/lib/cloud/newsletter";
import { DbNewsletterStore, MemoryNewsletterStore, type NewsletterStore } from "@/lib/cloud/newsletter-store";
import { alertAdmins, type AdminTelegramDeps } from "@/lib/admin/telegram-alerts";
import { MemoryLock, RedisLock, type Lock } from "@/lib/lock";
import { MemoryWaitlistStore, type WaitlistStore } from "@/lib/waitlist/store";
import type { PublishDeps } from "@/lib/publish/service";
import type { EntitlementsResolver } from "@/lib/billing/entitlements";
import { Billing } from "@/lib/billing/service";
import { DbBillingStore, MemoryBillingStore } from "@/lib/billing/store";
import { MemoryPublishProvider } from "@/lib/providers/publish/memory";
import { VercelPublishProvider } from "@/lib/providers/publish/vercel";
import { CloudflarePublishProvider } from "@/lib/providers/publish/cloudflare";
import { ServerPublishProvider } from "@/lib/providers/publish/server";
import { R2StorageProvider } from "@/lib/providers/storage/r2";
import sharp from "sharp";
import { MemoryStorageProvider } from "@/lib/providers/storage/memory";
import type { StorageProvider } from "@/lib/providers/storage/types";
import { LLMCaptionWriter, PlainCaptionWriter } from "@/lib/posts/captions";
import { templatePicture, type PostDeps } from "@/lib/posts/service";
import { DbPostStore, MemoryPostStore, type PostStore } from "@/lib/posts/store";
import { FakeVideoRenderer, HttpVideoRenderer } from "@/lib/posts/video";
import { FacebookPagePublisher, InstagramPublisher, TelegramPublisher, TikTokInboxPublisher } from "@/lib/posts/publishers";
import { signedMediaUrl } from "@/lib/posts/media-url";
import { ConnectionStore, type Resolved } from "@/lib/posts/connections";
import { KitStore } from "@/lib/posts/kit-store";
import { FakeTikTokDirect, TikTokDirectClient, tiktokAccessToken } from "@/lib/posts/tiktok-direct";
import { needsRenewal, renewInstagramToken } from "@/lib/posts/instagram-token";
import { reportError } from "@/lib/observability/report";
import { FakeVerifier, GraphVerifier } from "@/lib/posts/verify";
import { PRESET_IDS, presetName } from "@/lib/template/presets";
import { DbSiteStore } from "@/lib/sites/db-store";
import { MemorySiteStore } from "@/lib/sites/memory-store";
import { DbCloudStore } from "@/lib/cloud/db-store";
import { MemoryCloudStore } from "@/lib/cloud/memory-store";
import type { CloudStore, SubmissionNotifier } from "@/lib/cloud/types";
import { DbAssetStore, MemoryAssetStore } from "@/lib/cloud/assets";
import { DbCardStore, MemoryCardStore } from "@/lib/projects/cards";
import { BotApiClient, MemoryTelegramClient, type TelegramClient } from "@/lib/telegram/client";
import { DbSiteSettingsStore, MemorySiteSettingsStore, type SiteSettingsStore } from "@/lib/site-info/store";
import { MemoryVisitCounter, RedisVisitCounter } from "@/lib/visits/counter";
import { DbVisitsDailyStore, MemoryVisitsDailyStore } from "@/lib/visits/daily";
import type { VisitDeps } from "@/lib/visits/stats";
import { PublicSiteCache } from "@/lib/cloud/site-cache";
import { DbAvailabilityStore, MemoryAvailabilityStore, type AvailabilityStore } from "@/lib/availability/store";
import { DbOrderStore } from "@/lib/orders/db-store";
import { MemoryOrderStore } from "@/lib/orders/memory-store";
import type { OrderStore } from "@/lib/orders/types";
import { DbBookingStore } from "@/lib/bookings/db-store";
import { MemoryBookingStore } from "@/lib/bookings/memory-store";
import { BookingReadCache } from "@/lib/bookings/cache";
import type { BookingStore } from "@/lib/bookings/types";
import { DbReviewStore } from "@/lib/reviews/db-store";
import { MemoryReviewStore } from "@/lib/reviews/memory-store";
import { bakeReviews } from "@/lib/reviews/bake";
import type { ReviewStore } from "@/lib/reviews/types";
import { TelegramNotifier } from "@/lib/telegram/notifier";
import { DbTelegramStore, MemoryTelegramStore, type TelegramStore } from "@/lib/telegram/store";
import { DbFeedbackStore, MemoryFeedbackStore } from "@/lib/feedback/store";
import type { FeedbackStore } from "@/lib/feedback/types";
import { DbSignupSourceStore, MemorySignupSourceStore, type SignupSourceStore } from "@/lib/growth/sources";
import { DbReferralStore, MemoryReferralStore } from "@/lib/growth/referral-store";
import { Referrals } from "@/lib/growth/referrals";
import { DbShowcaseStore, MemoryShowcaseStore, type ShowcaseStore } from "@/lib/growth/showcase";
import { DbDemoStore } from "@/lib/demos/db-store";
import { MemoryDemoStore } from "@/lib/demos/memory-store";
import type { DemoStore } from "@/lib/demos/types";

// The single place that picks service implementations from the environment.
type Env = NodeJS.ProcessEnv;
const isE2E = (env: Env) => env.E2E === "1";
/** Production on Vercel or on our own server (deploy/server sets GOJO_SERVER=1): fail closed there. */
const onVercelProd = (env: Env) => env.NODE_ENV === "production" && (env.VERCEL === "1" || env.GOJO_SERVER === "1");

function pickRateLimiter(env: Env): RateLimiter {
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    return new UpstashRateLimiter(new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN }));
  }
  // Per-instance memory limits are no real limit on serverless: fail closed in production.
  if (onVercelProd(env)) {
    console.error("Rate limiter not configured: set UPSTASH_REDIS_REST_URL/TOKEN");
    return new DenyAllRateLimiter();
  }
  return new MemoryRateLimiter();
}

function redisFrom(env: Env): Redis | null {
  return env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN })
    : null;
}

function pickLock(env: Env): Lock {
  const redis = redisFrom(env);
  return redis ? new RedisLock(redis) : new MemoryLock();
}

function starterFiles(): Record<string, string> {
  return Object.fromEntries(templateFiles().flatMap((f) => (typeof f.content === "string" ? [[f.path, f.content]] : [])));
}

function pickBuilder(env: Env, usage: UsageLogger): BuilderDeps | null {
  const db = getDb(env);
  const store = db ? new DbProjectStore(db) : new MemoryProjectStore();
  const assets = db ? new DbAssetStore(db) : new MemoryAssetStore();
  const cards = db ? new DbCardStore(db) : new MemoryCardStore();
  if (isE2E(env)) {
    return { store, sandboxes: new MemorySandboxProvider(starterFiles()), llm: new DemoLLMProvider(), usage, model: DEFAULT_MODEL, lock: new MemoryLock(), assets, cards };
  }
  const key = env.SAYSITE_ANTHROPIC_API_KEY;
  // Our own server (deploy/server): workspaces run in Docker through the runner.
  if (key && db && env.SANDBOX_RUNNER_URL && env.SANDBOX_RUNNER_SECRET) {
    return { store, sandboxes: new DockerSandboxProvider({ url: env.SANDBOX_RUNNER_URL, secret: env.SANDBOX_RUNNER_SECRET }), llm: new AnthropicLLMProvider(key), usage, model: env.AGENT_MODEL || DEFAULT_MODEL, lock: pickLock(env), assets, cards };
  }
  if (!key || !env.VERCEL_TOKEN || !env.VERCEL_TEAM_ID || !env.VERCEL_PROJECT_ID) {
    // With a database, owners still see their sites, dashboards and messages; building waits.
    if (!db) return null;
    return { paused: true, store, sandboxes: new PausedSandboxProvider(), llm: new PausedLLMProvider(), usage, model: env.AGENT_MODEL || DEFAULT_MODEL, lock: pickLock(env), assets, cards };
  }
  return {
    store,
    sandboxes: new VercelSandboxProvider({
      teamId: env.VERCEL_TEAM_ID,
      projectId: env.VERCEL_PROJECT_ID,
      token: env.VERCEL_TOKEN,
      snapshotId: env.SANDBOX_SNAPSHOT_ID,
    }),
    llm: new AnthropicLLMProvider(key),
    usage,
    model: env.AGENT_MODEL || DEFAULT_MODEL,
    lock: pickLock(env),
    assets,
    cards,
  };
}

function pickPublish(env: Env, builder: BuilderDeps | null): PublishDeps | null {
  if (!builder) return null;
  const db = getDb(env);
  const sites = db ? new DbSiteStore(db) : new MemorySiteStore();
  const cloud: CloudStore = db ? new DbCloudStore(db) : new MemoryCloudStore(sites as MemorySiteStore);
  const appUrl = env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const base = { store: builder.store, sandboxes: builder.sandboxes, lock: builder.lock, assets: builder.assets, sites, cloud, appUrl, dataApiOrigin: env.DATA_API_ORIGIN || undefined, paused: builder.paused, customSections: builder.customSections };
  // A short "upload" so e2e sees the progress stream arrive before the answer.
  if (isE2E(env)) return { ...base, publisher: new MemoryPublishProvider(600) };
  const vercel = env.VERCEL_TOKEN && env.VERCEL_TEAM_ID ? new VercelPublishProvider({ token: env.VERCEL_TOKEN, teamId: env.VERCEL_TEAM_ID }) : null;
  // Our own server (deploy/server): sites on the sites volume, served by Caddy. Chosen explicitly,
  // so it wins over everything below. Sites still on Vercel move with scripts/republish-all.mts
  // (or their next publish); their old address forwards once Vercel is reachable again.
  const server = pickServerPublish(env);
  if (server) return { ...base, publisher: server, legacy: vercel };
  const cloudflare = pickCloudflarePublish(env);
  // Cloudflare once it's configured; sites still on the Vercel fallback move on their next publish.
  if (cloudflare) return { ...base, publisher: cloudflare, legacy: vercel };
  if (vercel) return { ...base, publisher: vercel };
  // No host yet (Cloudflare not set up, Vercel paused): site lists and live addresses still show,
  // and publishing says it's paused. With a real host above, publishSite still refuses while
  // building is paused, but takedowns, the offline switch and domains keep working.
  return { ...base, paused: true, publisher: new PausedPublishProvider(env.PUBLISH_BASE_DOMAIN || "") };
}

/** Sites on the server's own disk: PUBLISH_PROVIDER=server, SITES_DIR and PUBLISH_BASE_DOMAIN. */
export function pickServerPublish(env: Env): ServerPublishProvider | null {
  if (env.PUBLISH_PROVIDER !== "server" || !env.SITES_DIR || !env.PUBLISH_BASE_DOMAIN) return null;
  return new ServerPublishProvider({ sitesDir: env.SITES_DIR, baseDomain: env.PUBLISH_BASE_DOMAIN });
}

/** Sites on R2 + the sites Worker at *.PUBLISH_BASE_DOMAIN (see scripts/cloudflare-setup.mjs). */
function pickCloudflarePublish(env: Env): CloudflarePublishProvider | null {
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.PUBLISH_BASE_DOMAIN) return null;
  const storage = new R2StorageProvider({ accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, bucket: env.R2_BUCKET || "gojoline" });
  // The app's own token may only manage custom hostnames (never DNS, Workers or routes: those
  // are set up from the founder's machine with CLOUDFLARE_API_TOKEN, see the setup script).
  return new CloudflarePublishProvider({
    storage,
    baseDomain: env.PUBLISH_BASE_DOMAIN,
    apiToken: env.CLOUDFLARE_SAAS_TOKEN || undefined,
    zoneId: env.CLOUDFLARE_ZONE_ID || undefined,
    ownershipSecret: env.BETTER_AUTH_SECRET || undefined,
    // Only once the Worker that reads pointers' `from` is deployed (scripts/cloudflare-setup.mjs).
    reuseFiles: env.CLOUDFLARE_REUSE_FILES === "1",
  });
}

function pickTelegram(env: Env): Services["telegram"] {
  const db = getDb(env);
  const username = env.TELEGRAM_BOT_USERNAME || "gojoline_bot";
  if (isE2E(env)) return { store: new MemoryTelegramStore(), client: new MemoryTelegramClient(), username };
  if (!env.TELEGRAM_BOT_TOKEN) return null;
  return { store: db ? new DbTelegramStore(db) : new MemoryTelegramStore(), client: new BotApiClient(env.TELEGRAM_BOT_TOKEN), username };
}

interface Services {
  waitlist: WaitlistStore;
  rateLimiter: RateLimiter;
  usage: UsageLogger;
  /** Gojoline Cloud data (forms, submissions); null when publishing is unavailable. */
  cloud: CloudStore | null;
  /** Tells owners about new submissions (Telegram, Slice 5). */
  notifier: SubmissionNotifier | null;
  /** Telegram bot (null without TELEGRAM_BOT_TOKEN, except in e2e). */
  telegram: { store: TelegramStore; client: TelegramClient; username: string } | null;
  /** Plans, credits and manual payments. */
  billing: Billing;
  /** Plan limits per user. */
  entitlements: EntitlementsResolver;
  /** null when hosting credentials are missing. */
  publish: PublishDeps | null;
  /** null when AI or sandbox credentials are missing. */
  builder: BuilderDeps | null;
  /** AI cost totals for admins. */
  usageReport: UsageReport;
  /** Abuse reports and takedowns; null without a database or publishing. */
  moderation: ModerationDeps | null;
  /** Demo sites admins publish for businesses that haven't signed up (lib/demos); null without publishing. */
  demos: DemoStore | null;
  /** Business details and the share preview the owner edits in the dashboard. */
  siteSettings: SiteSettingsStore;
  /** Privacy-friendly visit counts (Redis live, Postgres daily; memory without them). */
  visits: VisitDeps;
  /** Content check for words owners put live from the dashboard (rules, plus AI when configured). */
  checkText: (texts: string[], ctx: { userId: string; projectId: string }) => ReturnType<typeof checkOwnerText>;
  /** Sites as the public Data API sees them, cached a minute per server (info and visits routes). */
  publicSites: PublicSiteCache;
  /** Items the owner marked sold out on their live site. */
  availability: AvailabilityStore;
  /** Orders from live sites' baskets (lib/orders). */
  orders: OrderStore;
  /** Sign-ups to sites' email lists waiting for or past their confirmation (lib/cloud/newsletter.ts). */
  newsletter: NewsletterStore;
  /** Bookings with open times (lib/bookings), and the public API's short read cache. */
  bookings: BookingStore;
  bookingReads: BookingReadCache;
  /** Customer reviews from live sites (lib/reviews); approved ones are baked in at publish. */
  reviews: ReviewStore;
  /** Owner feedback and the team's replies. */
  feedback: FeedbackStore;
  /** Admin analytics counters (link clicks, publishes); counts only. */
  analyticsEvents: EventStore;
  /** Growth loops: sign-up sources, referrals, and the public showcase (null without publishing or a database). */
  growth: { sources: SignupSourceStore; referrals: Referrals; showcase: ShowcaseStore | null };
  /** Gojoline's own daily social posts (Admin → Posts). */
  posts: PostDeps;
  /** Reads an owner's CV (PDF) into notes for a personal site; null without an AI key (outside e2e and dev). */
  cv: CvReader | null;
}

/** `ownerOf` serves the memory store only (the database joins projects instead). */
function pickVisits(env: Env, ownerOf: (projectId: string) => Promise<string | null>): VisitDeps {
  const db = getDb(env);
  const redis = isE2E(env) ? null : redisFrom(env);
  return { counter: redis ? new RedisVisitCounter(redis) : new MemoryVisitCounter(), daily: db ? new DbVisitsDailyStore(db) : new MemoryVisitsDailyStore(ownerOf) };
}

/** Claude Haiku reads CVs when a key is set; e2e and local development use fixed sample notes. */
function pickCvReader(env: NodeJS.ProcessEnv, usage: UsageLogger): CvReader | null {
  const key = env.SAYSITE_ANTHROPIC_API_KEY;
  if (key && !isE2E(env)) return new LLMCvReader(new AnthropicLLMProvider(key), usage, env.CV_MODEL || "claude-haiku-5-5");
  return isE2E(env) || env.NODE_ENV !== "production" ? new SampleCvReader() : null;
}

const globalForServices = globalThis as unknown as { gojoServices?: Services; gojoFakeTikTok?: FakeTikTokDirect };

export function services(): Services {
  if (!globalForServices.gojoServices) {
    const db = getDb(process.env);
    const usage = db ? new DbUsageLogger(db) : new MemoryUsageLogger();
    const billing = new Billing(db ? new DbBillingStore(db) : new MemoryBillingStore(), undefined, db ? new DbSettingsStore(db) : new MemorySettingsStore());
    const sources = db ? new DbSignupSourceStore(db) : new MemorySignupSourceStore();
    globalForServices.gojoServices = {
      waitlist: db ? new DbWaitlistStore(db) : new MemoryWaitlistStore(),
      rateLimiter: pickRateLimiter(process.env),
      usage,
      builder: pickBuilder(process.env, usage),
      publish: null,
      billing,
      entitlements: billing.entitlements,
      cloud: null,
      notifier: null,
      telegram: null,
      usageReport: usage as unknown as UsageReport,
      moderation: null,
      demos: null,
      siteSettings: db ? new DbSiteSettingsStore(db) : new MemorySiteSettingsStore(),
      availability: db ? new DbAvailabilityStore(db) : new MemoryAvailabilityStore(),
      newsletter: db ? new DbNewsletterStore(db) : new MemoryNewsletterStore(),
      // The memory store finds a project's owner through its published site (orders need one).
      orders: db ? new DbOrderStore(db) : new MemoryOrderStore(async (id) => (await globalForServices.gojoServices?.publish?.cloud?.publicSite(id))?.ownerId ?? null),
      bookings: null as unknown as BookingStore,
      bookingReads: null as unknown as BookingReadCache,
      reviews: null as unknown as ReviewStore,
      visits: { counter: new MemoryVisitCounter(), daily: new MemoryVisitsDailyStore(async () => null) },
      analyticsEvents: db ? new DbEventStore(db) : new MemoryEventStore(),
      checkText: (texts, ctx) => checkOwnerText(texts, null, ctx),
      publicSites: new PublicSiteCache(async () => null),
      posts: null as unknown as PostDeps,
      cv: pickCvReader(process.env, usage),
      growth: {
        sources,
        referrals: new Referrals(
          db ? new DbReferralStore(db) : new MemoryReferralStore((id) => memoryAccounts().find((u) => u.id === id) ?? null, (u, n, ref) => billing.store().addCredits(u, n, "referral", ref)),
          billing,
          sources,
        ),
        showcase: db ? new DbShowcaseStore(db) : null,
      },
      feedback: db
        ? new DbFeedbackStore(db)
        : new MemoryFeedbackStore(
            async (id) => {
              const u = await adminStats().user(id);
              return u ? { name: u.name, contact: u.contact, plan: u.plan } : null;
            },
            (e) => billing.store().audit(e),
          ),
    };
    const svc = globalForServices.gojoServices;
    billing.onApproved = (payment, adminId) => svc.growth.referrals.onPaymentApproved(payment, adminId);
    if (svc.builder) {
      svc.builder.credits = {
        consume: (u, r, n, meta) => billing.consumeEdit(u, r, n, meta),
        refund: (u, r, n, meta) => billing.giveBack(u, r, n, meta),
        refundAnswer: (u, r, n, meta) => billing.giveBackAnswer(u, r, n, meta),
        left: (u) => billing.creditsLeft(u),
        freeFirstBuild: (u, r) => billing.freeFirstBuild(u, r),
        pricing: async () => {
          const cs = await billing.credits();
          return { sizeCredits: cs.sizeCredits, capCentsPerCredit: cs.capCentsPerCredit, firstBuildCapCents: cs.firstBuildCapCents };
        },
      };
      // Claude Haiku sizes requests when an API key is set (never in e2e: the word list does).
      const key = process.env.SAYSITE_ANTHROPIC_API_KEY;
      svc.builder.sizer = key && !isE2E(process.env) ? new LLMRequestSizer(new AnthropicLLMProvider(key), usage, process.env.SIZE_MODEL || "claude-haiku-5-5") : new HeuristicSizer();
      // Custom sections (pilot): admins and CUSTOM_SECTIONS_USERS only; never in e2e (the demo model can't write code).
      if (!isE2E(process.env)) svc.builder.customSections = customSectionPilot(process.env, db);
    }
    // The memory store scopes by the builder's own project owners (dev and e2e).
    const projectStore = svc.builder?.store;
    svc.bookings = db ? new DbBookingStore(db) : new MemoryBookingStore(async (id) => (projectStore instanceof MemoryProjectStore ? projectStore.ownerOf(id) : null));
    svc.bookingReads = new BookingReadCache(svc.bookings);
    svc.reviews = db ? new DbReviewStore(db) : new MemoryReviewStore(async (id) => (projectStore instanceof MemoryProjectStore ? projectStore.ownerOf(id) : null));
    svc.publish = pickPublish(process.env, svc.builder);
    // A publish bakes the site's approved customer reviews into its pages (lib/reviews/bake.ts).
    if (svc.publish) svc.publish.reviews = (ownerId, projectId) => bakeReviews(svc.reviews, ownerId, projectId);
    if (!db && svc.publish && svc.builder) svc.growth.showcase = new MemoryShowcaseStore(svc.publish.sites as MemorySiteStore, svc.builder.store);
    // Demo sites (lib/demos): admins publish them; the memory store reads the memory sites and projects.
    if (svc.publish) {
      svc.demos = db ? new DbDemoStore(db) : svc.builder?.store instanceof MemoryProjectStore ? new MemoryDemoStore(svc.publish.sites as MemorySiteStore, svc.builder.store) : null;
      if (svc.demos) svc.publish.demos = svc.demos;
    }
    if (svc.publish && svc.growth.showcase) {
      svc.publish.showcase = svc.growth.showcase;
      svc.publish.showcaseChanged = showcaseChanged;
    }
    const settingsDb = svc.siteSettings instanceof DbSiteSettingsStore ? svc.siteSettings : null;
    svc.publicSites = new PublicSiteCache(async (id) => {
      // One query with the database (site, details and sold-out keys together).
      if (settingsDb) return settingsDb.publicEntry(id);
      const site = await svc.publish?.cloud?.publicSite(id);
      return site ? { site, business: await svc.siteSettings.publicBusiness(id), soldOut: await svc.availability.publicSoldOut(id) } : null;
    });
    svc.visits = pickVisits(process.env, async (id) => (await svc.publish?.cloud?.publicSite(id))?.ownerId ?? null);
    if (svc.publish) {
      svc.publish.entitlements = billing.entitlements;
      svc.publish.settings = svc.siteSettings;
      svc.publish.availability = svc.availability;
      svc.publish.countPublish = (kind) => svc.analyticsEvents.bump(addisDay(Date.now()), "publish", kind);
      // Special sections wait for an admin's approval of their exact code and content; admins are emailed.
      svc.publish.customReviews = { store: db ? new DbCustomReviewStore(db) : new MemoryCustomReviewStore(), waiting: async (r) => inBackground("special-section notice failed", () => noticeReviewWaiting(paymentNotices(), r)) };
      // e2e: owners join the pilot through /api/test/custom-section (publishing only; the builder never gets the tool).
      if (isE2E(process.env)) svc.publish.customSections = e2eCustomPilot();
      // Keywords always; the AI check when an API key is set (never in e2e).
      const key = process.env.SAYSITE_ANTHROPIC_API_KEY;
      const classifier = key && !isE2E(process.env) ? new LLMContentClassifier(new AnthropicLLMProvider(key), usage, process.env.SAFETY_MODEL || "claude-haiku-5-5") : null;
      svc.publish.guards = [new ContentGuard(classifier)];
      svc.checkText = (texts, ctx) => checkOwnerText(texts, classifier, ctx);
    }
    svc.cloud = svc.publish?.cloud ?? null;
    const siteAdmin = (svc.publish?.sites as unknown as SiteAdminStore | undefined) ?? (db ? new DbSiteStore(db) : null);
    if (siteAdmin) {
      const reports: ReportStore = db
        ? new DbReportStore(db)
        : new MemoryReportStore(async (id) => {
            const s = await siteAdmin.byId(id);
            return s ? { slug: s.slug, url: s.url, status: s.status } : null;
          });
      // The memory showcase leaves out reported sites, as the database one does.
      if (svc.growth.showcase instanceof MemoryShowcaseStore && reports instanceof MemoryReportStore) {
        const memoryReports = reports;
        svc.growth.showcase.reported = (id) => memoryReports.reports.some((r) => r.siteId === id && r.status === "open");
      }
      svc.moderation = { sites: siteAdmin, reports, publisher: svc.publish?.publisher ?? null, legacy: svc.publish?.legacy ?? null, lock: svc.publish?.lock, audit: (e) => billing.store().audit(e), invalidate: (id) => {
          globalForServices.gojoServices?.publicSites.invalidate(id);
          showcaseChanged();
        },
      };
    }
    svc.telegram = pickTelegram(process.env);
    if (svc.publish) {
      // Blocked publishes and payment-account changes go to the audit trail; owners hear about payee changes.
      svc.publish.audit = (e) => billing.store().audit(e);
      svc.publish.payeesChanged = payeeAlert({ db, email: emailSender(), telegram: svc.telegram });
    }
    svc.posts = pickPosts(process.env, svc, db ? new DbPostStore(db) : new MemoryPostStore(), usage);
    if (svc.telegram && svc.builder) svc.notifier = new TelegramNotifier(svc.telegram.store, svc.telegram.client, svc.builder.store);
  }
  return globalForServices.gojoServices;
}

/** The networks Admin → Posts sends to by itself, from the connections saved in Admin (or on the server). */
function buildPublishers(r: Resolved, svc: Services, env: Env, connections: ConnectionStore): Awaited<ReturnType<PostDeps["publishers"]>> {
  const out: Awaited<ReturnType<PostDeps["publishers"]>> = {};
  if (svc.telegram && r.telegram) out.telegram = new TelegramPublisher(svc.telegram.client, r.telegram.channelId);
  // Tests and dev never post to real networks.
  if (isE2E(env)) return out;
  const version = env.META_GRAPH_VERSION || "v27.0";
  if (r.facebook) out.facebook = new FacebookPagePublisher(r.facebook.pageId, r.facebook.token, version);
  // Instagram login (its own token, no Facebook Page) first; else through the Page.
  if (r.instagram?.token) out.instagram = new InstagramPublisher(r.instagram.userId, r.instagram.token, version, fetch, undefined, r.instagram.host === "facebook" ? "graph.facebook.com" : "graph.instagram.com");
  else if (r.instagram && r.facebook) out.instagram = new InstagramPublisher(r.instagram.userId, r.facebook.token, version);
  if (r.tiktok?.refreshToken) {
    out.tiktok = new TikTokInboxPublisher(r.tiktok.clientKey, r.tiktok.clientSecret, {
      get: async () => (await connections.load()).tiktok?.refreshToken ?? null,
      set: (token) => connections.saveTikTokToken(token, "system"),
    });
  }
  return out;
}

/**
 * Renews an Instagram login token saved in Admin once it is a week old (each lasts 60 days). Runs
 * once per posting run (under its lock), never on page loads; a failure waits an hour before the
 * next try, and a reconnect made meanwhile is never overwritten.
 */
async function renewInstagram(connections: ConnectionStore, env: Env): Promise<void> {
  if (isE2E(env)) return;
  const ig = (await connections.load()).instagram;
  // Business (Unified login) tokens never expire: only Instagram-login tokens are renewed.
  if (!ig?.token || ig.host === "facebook" || !ig.refreshedAt || !needsRenewal(ig.refreshedAt, Date.now(), ig.renewTriedAt)) return;
  try {
    await connections.saveInstagramToken(ig.token, await renewInstagramToken(ig.token), "system");
  } catch (e) {
    // The old token still works until it expires; reported once per try (at most hourly).
    reportError("instagram token renewal failed", e);
    await connections.saveInstagramRenewFailure(ig.token, "system").catch(() => undefined);
  }
}

/** Admin → Posts: captions by Claude Haiku when a key is set (plain ones otherwise), our Telegram channel when set. */
function pickPosts(env: Env, svc: Services, store: PostStore, usage: UsageLogger): PostDeps {
  const key = env.SAYSITE_ANTHROPIC_API_KEY;
  const db = getDb(env);
  // Admin-saved connections (tokens sealed with the server secret); the server's settings as a fallback.
  const settings = db ? new DbSettingsStore(db) : new MemorySettingsStore();
  const connections = new ConnectionStore(settings, env.BETTER_AUTH_SECRET || (env.NODE_ENV !== "production" || (isE2E(env) && !env.APP_DOMAIN) ? "dev-only-secret-not-for-production-0123456789" : ""), isE2E(env) ? { TELEGRAM_CHANNEL_ID: "@gojoline_e2e" } : env);
  // Rendered post videos (Step 3) live in R2 under posts/; memory without R2 (dev, e2e).
  const files: StorageProvider =
    !isE2E(env) && env.R2_ACCOUNT_ID && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY
      ? new R2StorageProvider({ accountId: env.R2_ACCOUNT_ID, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, bucket: env.R2_BUCKET || "gojoline" })
      : new MemoryStorageProvider();
  return {
    store,
    files,
    // Shared with the builder (Redis on the server): one post, and one plan, at a time.
    lock: svc.builder?.lock ?? new MemoryLock(),
    // The renderer service on our server; a stand-in in e2e; none elsewhere.
    video: isE2E(env) ? new FakeVideoRenderer() : env.RENDERER_URL && env.RENDERER_SECRET ? new HttpVideoRenderer(env.RENDERER_URL, env.RENDERER_SECRET) : null,
    captions: key && !isE2E(env) ? new LLMCaptionWriter(new AnthropicLLMProvider(key), usage, env.POSTS_MODEL || "claude-haiku-5-5") : new PlainCaptionWriter(),
    publishers: async () => buildPublishers(await connections.load(), svc, env, connections),
    maintain: () => renewInstagram(connections, env),
    tiktokDirect: async () => {
      if (isE2E(env)) return (globalForServices.gojoFakeTikTok ??= new FakeTikTokDirect());
      const app = (await connections.load()).tiktok;
      if (!app?.refreshToken) return null;
      // The refresh token already loaded; a rotated one is saved (and used by the next client).
      let refresh = app.refreshToken;
      const tokens = { get: async () => refresh, set: async (token: string) => ((refresh = token), await connections.saveTikTokToken(token, "system")) };
      return new TikTokDirectClient(() => tiktokAccessToken(app.clientKey, app.clientSecret, tokens));
    },
    connections,
    kit: new KitStore(settings),
    verify: isE2E(env) ? new FakeVerifier() : new GraphVerifier(env.META_GRAPH_VERSION || "v27.0"),
    mediaUrl: (id) => (env.CRON_SECRET ? signedMediaUrl((env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, ""), env.CRON_SECRET, id) : null),
    appUrl: (env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
    context: async () => ({
      templates: PRESET_IDS.map((id) => ({ id, name: presetName(id, "en"), nameAm: presetName(id, "am") })),
      sites: ((await svc.growth.showcase?.postable(60)) ?? []).map((e) => ({ siteId: e.siteId, name: e.name, url: e.url })),
    }),
    media: async (m) => {
      if (!m) return null;
      if (m.type === "template") return templatePicture(m.id);
      if (m.type === "site") {
        const entry = ((await svc.growth.showcase?.postable(60)) ?? []).find((e) => e.siteId === m.siteId);
        const thumb = entry?.thumb ? await svc.growth.showcase?.thumb(entry.thumb.key) : null;
        return thumb ? { kind: "photo", data: await sharp(thumb).jpeg({ quality: 88 }).toBuffer(), name: "site.jpg" } : null;
      }
      const data = /^posts\/[\w/-]+\.mp4$/.test(m.key) ? await files.get(m.key) : null;
      return data ? { kind: "video", data, name: "gojoline.mp4" } : null;
    },
  };
}

/** Double opt-in for sites' email lists: the confirmation email, its links and the owner's alert once confirmed. */
export function newsletterDeps(): NewsletterDeps | null {
  const svc = services();
  if (!svc.cloud) return null;
  const notifier = svc.notifier;
  return {
    store: svc.newsletter,
    cloud: svc.cloud,
    limiter: svc.rateLimiter,
    email: emailSender(),
    appUrl: (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
    // The same rule as other answers: Telegram alerts only on a plan that includes them.
    notify: notifier ? async (submission, form) => void ((await svc.entitlements(submission.ownerId)).telegramNotify && (await notifier.notify(submission, form))) : undefined,
    // The business's own name from the live version (the email says who is asking).
    siteName: async (site, lang) => {
      if (!svc.builder || site.publishedVersion == null) return null;
      const json = await svc.builder.store.versionFile(site.ownerId, site.projectId, site.publishedVersion, "src/site.json");
      const name = (JSON.parse(json ?? "{}") as { name?: Partial<Record<"en" | "am", string>> }).name;
      return name?.[lang] || name?.en || name?.am || null;
    },
    onFlood: async () => {
      reportError("newsletter: daily confirmation email cap reached", new Error("newsletter flood"));
      const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
      await alertAdmins(adminTelegram(), { en: "Sign-up confirmation emails reached today's cap; new sign-ups wait until tomorrow. Check for abuse.", am: "የምዝገባ ማረጋገጫ ኢሜይሎች የዛሬውን ገደብ ደርሰዋል፤ አዳዲስ ምዝገባዎች እስከ ነገ ይቆያሉ። አላግባብ መጠቀም ካለ ያረጋግጡ።", appUrl, path: "/admin" });
    },
  };
}

/** Admin alerts on Telegram (admins who linked theirs in Admin → Settings), each checked against the admin list when sending. */
export function adminTelegram(): AdminTelegramDeps | null {
  const tg = services().telegram;
  if (!tg) return null;
  const accounts = () => ((globalThis as unknown as { gojoAuthMemory?: { user?: { id: string; email: string; emailVerified?: boolean; phoneNumber?: string | null; phoneNumberVerified?: boolean }[] } }).gojoAuthMemory?.user ?? []);
  return { store: tg.store, client: tg.client, isAdmin: adminCheck(getDb(process.env), accounts) };
}

/** Who to tell about payments, and how (email via Resend, Telegram when linked). */
export function paymentNotices(): PaymentNoticeDeps {
  const svc = services();
  const list = (v: string | undefined) => (v ?? "").split(",").map((x) => x.trim()).filter((x) => x.includes("@"));
  return {
    email: emailSender(),
    appUrl: (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
    adminEmails: list(process.env.ADMIN_EMAILS),
    store: svc.billing.store(),
    telegram: svc.telegram,
    adminTelegram: adminTelegram(),
  };
}

/** Clears the public showcase's cache (loaded lazily: the cache module reads services()). */
function showcaseChanged(): void {
  void import("@/lib/growth/showcase-cache").then((m) => m.invalidateShowcase()).catch(() => undefined);
}

/** Accounts in the in-memory auth store (development and e2e only). */
function memoryAccounts(): { id: string; name: string; email: string; phoneNumber?: string | null; createdAt: Date }[] {
  return (globalThis as unknown as { gojoAuthMemory?: { user?: { id: string; name: string; email: string; phoneNumber?: string | null; createdAt: Date }[] } }).gojoAuthMemory?.user ?? [];
}

/** Admin analytics by day, week and month (database when available). */
export function analytics(): AnalyticsSource {
  const db = getDb(process.env);
  const events = services().analyticsEvents;
  return db ? new DbAnalytics(db, events) : new MemoryAnalytics(events, memoryAccounts);
}

/** Admin overview numbers and user list (database when available). */
export function adminStats(): AdminStats {
  const db = getDb(process.env);
  if (db) return new DbAdminStats(db);
  const svc = services();
  const memory = (globalThis as unknown as { gojoAuthMemory?: { user?: { id: string; name: string; email: string; phoneNumber?: string | null; createdAt: Date }[] } }).gojoAuthMemory;
  return new MemoryAdminStats({
    counts: async () => ({
      pendingPayments: (await svc.billing.store().pendingPayments()).length,
      openReports: ((await svc.moderation?.reports.openBySite(1000)) ?? []).reduce((n, g) => n + g.reports.length, 0),
      sitesLive: ((await svc.moderation?.sites.recent(1000)) ?? []).filter((x) => x.status === "published").length,
    }),
    accounts: () => memory?.user ?? [],
    billing: svc.billing.store(),
    projects: async (ownerId) => (await svc.builder?.store.listProjects(ownerId)) ?? [],
  });
}
