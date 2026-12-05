import { and, desc, eq, gte, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { projects, siteClaims, sites, user } from "@/lib/db/schema";
import { parseContact } from "@/lib/contact";
import type { DemoClaim, DemoSite, DemoStore } from "./types";

/** A demo is a site with a demo date (written when an admin first publishes it as one). */
const DEMO = isNotNull(sites.demoUntil);

export class DbDemoStore implements DemoStore {
  constructor(private db: Database) {}

  async setUntil(siteId: string, until: Date): Promise<void> {
    await this.db.update(sites).set({ demoUntil: until, updatedAt: new Date() }).where(and(eq(sites.id, siteId), DEMO));
  }

  async bySlug(slug: string) {
    const [row] = await this.db
      .select({ site: sites, projectName: projects.name })
      .from(sites)
      .innerJoin(projects, eq(projects.id, sites.projectId))
      .where(and(eq(sites.slug, slug), DEMO, eq(sites.status, "published")))
      .limit(1);
    return row ?? null;
  }

  async list(limit: number): Promise<DemoSite[]> {
    const rows = await this.db
      .select({ site: sites, projectName: projects.name })
      .from(sites)
      .innerJoin(projects, eq(projects.id, sites.projectId))
      .where(DEMO)
      .orderBy(desc(sites.createdAt))
      .limit(limit);
    if (!rows.length) return [];
    const claims = await this.db
      .select()
      .from(siteClaims)
      .where(sql`${siteClaims.siteId} in (${sql.join(rows.map((r) => sql`${r.site.id}`), sql`, `)})`)
      .orderBy(desc(siteClaims.createdAt))
      // Capped (30 a demo a day, deleted after 90 days); the tab shows the newest per demo.
      .limit(1000);
    return rows.map((r) => ({ ...r, claims: claims.filter((c) => c.siteId === r.site.id) }));
  }

  async expired(now: Date) {
    return this.db
      .select()
      .from(sites)
      .where(and(DEMO, eq(sites.status, "published"), isNull(sites.offlineAt), lt(sites.demoUntil, now)))
      .orderBy(sites.demoUntil)
      .limit(25);
  }

  async addClaim(input: Omit<DemoClaim, "id" | "status" | "createdAt">): Promise<DemoClaim> {
    const [row] = await this.db.insert(siteClaims).values(input).returning();
    return row!;
  }

  async recentClaims(siteId: string, since: Date, phone?: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(siteClaims)
      .where(and(eq(siteClaims.siteId, siteId), gte(siteClaims.createdAt, since), phone ? eq(siteClaims.phone, phone) : undefined));
    return Number(row?.n ?? 0);
  }

  async purgeClaims(before: Date): Promise<number> {
    const rows = await this.db.delete(siteClaims).where(lt(siteClaims.createdAt, before)).returning({ id: siteClaims.id });
    return rows.length;
  }

  async newClaims(): Promise<number> {
    const [row] = await this.db.select({ n: sql<number>`count(*)::int` }).from(siteClaims).where(eq(siteClaims.status, "new"));
    return Number(row?.n ?? 0);
  }

  async markClaim(claimId: string, status: DemoClaim["status"]): Promise<void> {
    await this.db.update(siteClaims).set({ status }).where(eq(siteClaims.id, claimId));
  }

  async findAccount(emailOrPhone: string) {
    const contact = parseContact(emailOrPhone);
    if (!contact) return null;
    const [row] = await this.db
      .select({ id: user.id })
      .from(user)
      .where(contact.kind === "email" ? and(eq(user.email, contact.value), eq(user.emailVerified, true)) : and(eq(user.phoneNumber, contact.value), eq(user.phoneNumberVerified, true)))
      .limit(1);
    return row ?? null;
  }

  async giveProject(siteId: string, fromOwnerId: string, toOwnerId: string): Promise<boolean> {
    // One statement, so one transaction (the HTTP driver has no multi-statement ones). The site's
    // record goes first (its forms, answers and claims cascade; a taken-down site is never given);
    // everything else of the project that carries an owner follows the project. Orders, bookings
    // and reviews hang off the project.
    const result = await this.db.execute(sql`
      with gone as (
        delete from sites
        where id = ${siteId} and owner_id = ${fromOwnerId} and demo_until is not null and status <> 'taken_down'
          and project_id in (select id from projects where owner_id = ${fromOwnerId})
        returning project_id, slug
      ),
      -- Abuse reports would cascade with the site: a copy of each stays in the audit log (the
      -- statement's snapshot still sees them).
      kept as (
        insert into audit_log (actor_id, action, target_type, target_id, data)
        select ${fromOwnerId}, 'report.kept', 'project', g.project_id::text,
          jsonb_build_object('slug', g.slug, 'reason', r.reason, 'details', r.details, 'contact', r.contact, 'status', r.status, 'reportedAt', r.created_at)
        from abuse_reports r cross join gone g where r.site_id = ${siteId}
        returning 1
      ),
      moved as (
        update projects set owner_id = ${toOwnerId}, updated_at = now()
        where id in (select project_id from gone) and owner_id = ${fromOwnerId}
        returning id
      ),
      m as (update messages set owner_id = ${toOwnerId} where project_id in (select id from moved) returning 1),
      v as (update project_versions set owner_id = ${toOwnerId} where project_id in (select id from moved) returning 1),
      st as (update site_settings set owner_id = ${toOwnerId} where project_id in (select id from moved) returning 1),
      a as (update project_assets set owner_id = ${toOwnerId} where project_id in (select id from moved) returning 1),
      c as (update project_cards set owner_id = ${toOwnerId} where project_id in (select id from moved) returning 1),
      r as (update custom_section_reviews set owner_id = ${toOwnerId} where project_id in (select id from moved) returning 1)
      select count(*)::int as n from moved
    `);
    const row = (Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? []))[0] as { n: number } | undefined;
    return Number(row?.n ?? 0) === 1;
  }
}
