import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import sharp from "sharp";
import type { Database } from "@/lib/db/client";
import { abuseReports, projects, sites, siteShowcase, telegramLinks, user } from "@/lib/db/schema";
import type { ProjectStore } from "@/lib/projects/types";
import type { Site, SiteAdminStore, SiteStore } from "@/lib/sites/types";
export { placeOf } from "./places";

/**
 * The public showcase (2026-11-18): live sites whose owners opted in (off by default). Only
 * published sites are listed (so they passed the publish checks), never taken down, resting or
 * hidden by an admin. What a card shows (name and photo) is saved at publish from the published
 * version only, never from the draft or the project's name.
 */
export interface ShowcaseThumb {
  key: string;
  width: number;
  height: number;
}

export interface ShowcaseEntry {
  siteId: string;
  /** Server-side only (never rendered): one home page card per owner. */
  ownerId: string;
  name: string;
  url: string;
  /** The preset the site started from (its sector), if any. */
  templateId: string | null;
  /** The area from the published address ("Bole, Addis Ababa"), only when the owner agreed to show it. */
  place: string | null;
  /** The owner agreed to the wording that puts the site on Gojoline's home page too. */
  onHome: boolean;
  /** When they agreed to it (ISO): the home page lists the newest agreements first, so a republish never jumps the queue. */
  homeSince: string | null;
  /** The card's photo is the owner's own, not a library sample (the home page shows only those). */
  ownPhoto: boolean;
  /** The site's language: its name and place are read in it. */
  locale: "en" | "am" | null;
  thumb: ShowcaseThumb | null;
  /** ISO time (the list is cached as JSON). */
  publishedAt: string | null;
}

export interface AdminShowcaseEntry extends ShowcaseEntry {
  hidden: boolean;
}

export interface PublishedCard {
  name: string;
  place: string | null;
  ownPhoto: boolean;
  locale: "en" | "am";
  thumb: (ShowcaseThumb & { data: Buffer }) | null;
}

/** A live site whose owner could be asked to be featured (never agreed to posts, never asked). */
export interface InviteCandidate {
  siteId: string;
  projectId: string;
  ownerId: string;
  name: string;
  url: string;
  /** The site's own language (for the link and the message when the owner has no Telegram). */
  locale: "en" | "am";
  /** The owner has a linked Telegram or a verified email: an invitation can reach them. */
  reachable: boolean;
}

export interface ShowcaseStore {
  /**
   * The owner's choice for one of their sites (home: agreed to the wording that names the home
   * page and the area); null when the project has no site.
   */
  optedIn(ownerId: string, projectId: string): Promise<{ on: boolean; home: boolean } | null>;
  /**
   * Owner-scoped. False when the project has no site. `home`: the owner saw the current wording
   * (it names the home page and the area); without it an opt-in keeps any earlier home consent.
   */
  setOptIn(ownerId: string, projectId: string, on: boolean, home?: boolean): Promise<boolean>;
  /** Saved at every publish (owner-scoped), from the published version. */
  savePublished(ownerId: string, projectId: string, card: PublishedCard): Promise<void>;
  /** What the public page lists, newest first. */
  list(limit: number): Promise<ShowcaseEntry[]>;
  /** Of those, the sites whose owners also agreed to Gojoline's posts and videos (current wording). */
  postable(limit: number): Promise<ShowcaseEntry[]>;
  /** A thumbnail's bytes, only while a listed site uses it. */
  thumb(key: string): Promise<Buffer | null>;
  /** Every opted-in live site, hidden ones too (admin). */
  adminList(limit: number): Promise<AdminShowcaseEntry[]>;
  /** Admin: hide or show again. False when the site doesn't exist. */
  setHidden(siteId: string, hidden: boolean): Promise<boolean>;
  /** Live, online, not hidden sites without posts consent whose owner was never invited, newest first. */
  invitable(limit: number): Promise<InviteCandidate[]>;
  /** Marks these sites as asked, before the message goes out; returns only those this call marked (a parallel run gets none). */
  claimInvite(siteIds: string[]): Promise<string[]>;
  /** Undoes a claim when the message couldn't be sent, so a later click tries again. */
  releaseInvite(siteIds: string[]): Promise<void>;
}

type Text = string | { en?: string; am?: string } | undefined;

/** The published name, address and hero photo path of a site.json (the version that passed the checks). */
export function publishedCardSource(siteJson: string | undefined, locale: "en" | "am"): { name: string; address: string; hero: string | null } | null {
  try {
    const site = JSON.parse(siteJson ?? "") as { name?: Text; business?: { address?: Text }; pages?: { path?: string; sections?: { type?: string; image?: { src?: unknown } }[] }[] };
    const pick = (t: Text) => (typeof t === "string" ? t : (t?.[locale] ?? t?.en ?? t?.am ?? ""));
    const name = pick(site.name).trim().slice(0, 80);
    if (!name) return null;
    const home = site.pages?.find((p) => p.path === "/") ?? site.pages?.[0];
    const src = home?.sections?.find((s) => s.type === "hero")?.image?.src;
    const hero = typeof src === "string" && /^\/(images\/[a-z0-9-]{1,60}\.webp|stock\/[a-z0-9-]+\.webp)$/.test(src) ? src : null;
    return { name, address: pick(site.business?.address), hero };
  } catch {
    return null;
  }
}

export const THUMB_WIDTH = 640;

/** A ~640 px WebP of the published hero photo (the bytes visitors of the site get), keyed by its hash. */
export async function makeThumb(files: { path: string; data: Buffer }[], hero: string | null): Promise<PublishedCard["thumb"]> {
  const file = hero ? files.find((f) => f.path === hero.slice(1)) : undefined;
  if (!file) return null;
  const { data, info } = await sharp(file.data, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: THUMB_WIDTH, height: 400, fit: "cover", withoutEnlargement: false })
    .webp({ quality: 70 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, key: createHash("sha256").update(data).digest("hex").slice(0, 32) };
}

/** Live, online, not hidden, not an admin's demo, and no report about it waiting for review. */
const listed = and(
  eq(sites.showcase, true),
  eq(sites.status, "published"),
  isNull(sites.offlineAt),
  isNull(sites.showcaseHiddenAt),
  isNull(sites.demoUntil),
  sql`${sites.url} is not null`,
  sql`not exists (select 1 from ${abuseReports} where ${abuseReports.siteId} = ${sites.id} and ${abuseReports.status} = 'open')`,
);

export class DbShowcaseStore implements ShowcaseStore {
  constructor(private db: Database) {}

  async optedIn(ownerId: string, projectId: string) {
    const [row] = await this.db.select({ on: sites.showcase, home: sites.placeConsentAt }).from(sites).where(and(eq(sites.ownerId, ownerId), eq(sites.projectId, projectId))).limit(1);
    return row ? { on: row.on, home: row.on && row.home !== null } : null;
  }

  async setOptIn(ownerId: string, projectId: string, on: boolean, home = false) {
    // Opting in agrees to the wording the owner saw: showcase and posts, and the home page and area
    // only when that wording named them (a page loaded before it didn't). Opting out ends them all.
    const now = new Date();
    // The first agreement is kept: saving again never moves a site up the home page.
    const set = on ? { showcase: true, postsConsentAt: now, ...(home ? { placeConsentAt: sql`coalesce(${sites.placeConsentAt}, now())` } : {}) } : { showcase: false, postsConsentAt: null, placeConsentAt: null };
    const rows = await this.db.update(sites).set(set).where(and(eq(sites.ownerId, ownerId), eq(sites.projectId, projectId))).returning({ id: sites.id });
    return rows.length > 0;
  }

  async savePublished(ownerId: string, projectId: string, card: PublishedCard) {
    const [site] = await this.db.select({ id: sites.id }).from(sites).where(and(eq(sites.ownerId, ownerId), eq(sites.projectId, projectId))).limit(1);
    if (!site) return;
    const values = { name: card.name, place: card.place, ownPhoto: card.ownPhoto, locale: card.locale, thumb: card.thumb?.data ?? null, thumbKey: card.thumb?.key ?? null, thumbWidth: card.thumb?.width ?? null, thumbHeight: card.thumb?.height ?? null, updatedAt: new Date() };
    await this.db.insert(siteShowcase).values({ siteId: site.id, ...values }).onConflictDoUpdate({ target: siteShowcase.siteId, set: values });
  }

  private select() {
    return this.db
      .select({ siteId: sites.id, name: siteShowcase.name, place: siteShowcase.place, ownPhoto: siteShowcase.ownPhoto, locale: siteShowcase.locale, placeConsentAt: sites.placeConsentAt, url: sites.url, templateId: projects.templateId, thumbKey: siteShowcase.thumbKey, thumbWidth: siteShowcase.thumbWidth, thumbHeight: siteShowcase.thumbHeight, publishedAt: sites.publishedAt, ownerId: sites.ownerId, hiddenAt: sites.showcaseHiddenAt })
      .from(sites)
      .innerJoin(siteShowcase, eq(siteShowcase.siteId, sites.id))
      .innerJoin(projects, eq(projects.id, sites.projectId));
  }

  private toEntry(r: { siteId: string; ownerId: string; name: string; place: string | null; ownPhoto: boolean; locale: string | null; placeConsentAt: Date | null; url: string | null; templateId: string | null; thumbKey: string | null; thumbWidth: number | null; thumbHeight: number | null; publishedAt: Date | null }): ShowcaseEntry {
    // The area and the home page only for owners who agreed to the wording that names them.
    const locale = r.locale === "en" || r.locale === "am" ? r.locale : null;
    return { siteId: r.siteId, ownerId: r.ownerId, name: r.name, place: r.placeConsentAt ? r.place : null, onHome: r.placeConsentAt !== null, homeSince: r.placeConsentAt?.toISOString() ?? null, ownPhoto: r.ownPhoto, locale, url: r.url ?? "", templateId: r.templateId, thumb: r.thumbKey && r.thumbWidth && r.thumbHeight ? { key: r.thumbKey, width: r.thumbWidth, height: r.thumbHeight } : null, publishedAt: r.publishedAt?.toISOString() ?? null };
  }

  async list(limit: number) {
    const rows = await this.select().where(listed).orderBy(desc(sites.publishedAt)).limit(limit);
    return rows.map((r) => this.toEntry(r));
  }

  async postable(limit: number) {
    const rows = await this.select().where(and(listed, isNotNull(sites.postsConsentAt))).orderBy(desc(sites.publishedAt)).limit(limit);
    return rows.map((r) => this.toEntry(r));
  }

  async thumb(key: string) {
    const [r] = await this.db
      .select({ thumb: siteShowcase.thumb })
      .from(siteShowcase)
      .innerJoin(sites, eq(sites.id, siteShowcase.siteId))
      .where(and(eq(siteShowcase.thumbKey, key), listed))
      .limit(1);
    return r?.thumb ?? null;
  }

  async adminList(limit: number) {
    const rows = await this.select()
      .where(and(eq(sites.showcase, true), eq(sites.status, "published")))
      .orderBy(desc(sites.publishedAt))
      .limit(limit);
    return rows.map((r) => ({ ...this.toEntry(r), hidden: r.hiddenAt !== null }));
  }

  async setHidden(siteId: string, hidden: boolean) {
    const rows = await this.db.update(sites).set({ showcaseHiddenAt: hidden ? new Date() : null }).where(eq(sites.id, siteId)).returning({ id: sites.id });
    return rows.length > 0;
  }

  async invitable(limit: number) {
    const rows = await this.db
      .select({
        siteId: sites.id,
        projectId: sites.projectId,
        ownerId: sites.ownerId,
        url: sites.url,
        card: siteShowcase.name,
        locale: projects.locale,
        reachable: sql<boolean>`(exists (select 1 from ${telegramLinks} where ${telegramLinks.userId} = ${sites.ownerId}) or (${user.emailVerified} and ${user.email} not like '%@phone.gojoline.invalid'))`,
      })
      .from(sites)
      .innerJoin(projects, eq(projects.id, sites.projectId))
      .innerJoin(user, eq(user.id, sites.ownerId))
      .leftJoin(siteShowcase, eq(siteShowcase.siteId, sites.id))
      .where(
        and(
          eq(sites.status, "published"),
          isNull(sites.offlineAt),
          isNull(sites.showcaseHiddenAt),
          isNull(sites.postsConsentAt),
          isNull(sites.featureInvitedAt),
          isNotNull(sites.url),
          // Not while a report about the site is waiting for review.
          sql`not exists (select 1 from ${abuseReports} where ${abuseReports.siteId} = ${sites.id} and ${abuseReports.status} = 'open')`,
        ),
      )
      .orderBy(desc(sites.publishedAt))
      .limit(limit);
    // The name only from the published card (never the draft project's name); else the address is used.
    return rows.map((r) => ({ siteId: r.siteId, projectId: r.projectId, ownerId: r.ownerId, url: r.url ?? "", name: r.card ?? "", locale: r.locale, reachable: !!r.reachable }));
  }

  async claimInvite(siteIds: string[]) {
    if (siteIds.length === 0) return [];
    const rows = await this.db.update(sites).set({ featureInvitedAt: new Date() }).where(and(inArray(sites.id, siteIds), isNull(sites.featureInvitedAt))).returning({ id: sites.id });
    return rows.map((r) => r.id);
  }

  async releaseInvite(siteIds: string[]) {
    if (siteIds.length === 0) return;
    await this.db.update(sites).set({ featureInvitedAt: null }).where(inArray(sites.id, siteIds));
  }
}

/** Development and e2e: keeps the showcase fields beside the in-memory sites. */
export class MemoryShowcaseStore implements ShowcaseStore {
  private on = new Set<string>();
  /** When the owner agreed to the home page wording. */
  private home = new Map<string, Date>();
  private hidden = new Set<string>();
  private invited = new Set<string>();
  private cards = new Map<string, PublishedCard>();
  /** Whether a site has a report waiting for review (set where the report store is made). */
  reported: (siteId: string) => boolean = () => false;
  constructor(
    private sites: SiteStore & SiteAdminStore,
    private projects: ProjectStore,
  ) {}

  async optedIn(ownerId: string, projectId: string) {
    const s = await this.sites.getByProject(ownerId, projectId);
    return s ? { on: this.on.has(s.id), home: this.on.has(s.id) && this.home.has(s.id) } : null;
  }
  async setOptIn(ownerId: string, projectId: string, on: boolean, home = false) {
    const s = await this.sites.getByProject(ownerId, projectId);
    if (!s) return false;
    if (on) {
      this.on.add(s.id);
      if (home && !this.home.has(s.id)) this.home.set(s.id, new Date());
    } else {
      this.on.delete(s.id);
      this.home.delete(s.id);
    }
    return true;
  }
  async savePublished(ownerId: string, projectId: string, card: PublishedCard) {
    const s = await this.sites.getByProject(ownerId, projectId);
    if (s) this.cards.set(s.id, card);
  }
  private async entries(): Promise<(AdminShowcaseEntry & { site: Site; data: Buffer | null })[]> {
    const all = (await this.sites.recent(1000)).filter((s) => this.on.has(s.id) && s.status === "published" && this.cards.has(s.id));
    const out = await Promise.all(
      all.map(async (s) => {
        const p = await this.projects.getProject(s.ownerId, s.projectId);
        const card = this.cards.get(s.id)!;
        const thumb = card.thumb ? { key: card.thumb.key, width: card.thumb.width, height: card.thumb.height } : null;
        const home = this.home.get(s.id);
        return { siteId: s.id, ownerId: s.ownerId, name: card.name, place: home ? card.place : null, onHome: !!home, homeSince: home?.toISOString() ?? null, ownPhoto: card.ownPhoto, locale: card.locale, url: s.url ?? "", templateId: p?.templateId ?? null, thumb, publishedAt: s.publishedAt?.toISOString() ?? null, hidden: this.hidden.has(s.id), site: s, data: card.thumb?.data ?? null };
      }),
    );
    return out.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  }
  private isListed(e: { siteId: string; hidden: boolean; url: string; site: Site }) {
    return !e.hidden && !!e.url && !e.site.offlineAt && !e.site.demoUntil && !this.reported(e.siteId);
  }
  async list(limit: number) {
    return (await this.entries()).filter((e) => this.isListed(e)).slice(0, limit).map((e) => this.entry(e));
  }
  private entry(e: AdminShowcaseEntry): ShowcaseEntry {
    return { siteId: e.siteId, ownerId: e.ownerId, name: e.name, place: e.place, onHome: e.onHome, homeSince: e.homeSince, ownPhoto: e.ownPhoto, locale: e.locale, url: e.url, templateId: e.templateId, thumb: e.thumb, publishedAt: e.publishedAt };
  }
  async postable(limit: number) {
    // Every opt-in here was made under the current wording.
    return this.list(limit);
  }
  async thumb(key: string) {
    return (await this.entries()).find((e) => this.isListed(e) && e.thumb?.key === key)?.data ?? null;
  }
  async adminList(limit: number) {
    return (await this.entries()).slice(0, limit).map((e) => ({ ...this.entry(e), hidden: e.hidden }));
  }
  async setHidden(siteId: string, hidden: boolean) {
    if (!(await this.sites.byId(siteId))) return false;
    if (hidden) this.hidden.add(siteId);
    else this.hidden.delete(siteId);
    return true;
  }
  async invitable(limit: number) {
    const all = (await this.sites.recent(1000)).filter((s) => s.status === "published" && !s.offlineAt && !!s.url && !this.hidden.has(s.id) && !this.on.has(s.id) && !this.invited.has(s.id));
    // Development and e2e have no real contacts: every owner counts as reachable here.
    return all.slice(0, limit).map((s) => ({ siteId: s.id, projectId: s.projectId, ownerId: s.ownerId, url: s.url ?? "", name: this.cards.get(s.id)?.name ?? "", locale: "en" as const, reachable: true }));
  }
  async claimInvite(siteIds: string[]) {
    const fresh = siteIds.filter((id) => !this.invited.has(id));
    for (const id of fresh) this.invited.add(id);
    return fresh;
  }
  async releaseInvite(siteIds: string[]) {
    for (const id of siteIds) this.invited.delete(id);
  }
}
