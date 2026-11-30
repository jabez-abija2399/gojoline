import { and, desc, eq, gt, isNull, lt, notExists, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { nudges, projects, projectVersions, sites, user } from "@/lib/db/schema";
import { simpleEmail, type EmailSender } from "@/lib/providers/notify/email";

/** An owner whose site is built but never published: one reminder, a day or more after the last change. */
export interface PublishNudge {
  userId: string;
  email: string;
  name: string;
  projectId: string;
  siteName: string;
  locale: "en" | "am";
}

export interface NudgeStore {
  /** Owners due a "publish your site" reminder now (each owner once, ever). */
  publishCandidates(now: Date, limit: number): Promise<PublishNudge[]>;
  /** Claims the reminder; false when it was already sent (so two runs never both send). */
  claim(userId: string, kind: "publish"): Promise<boolean>;
  release(userId: string, kind: "publish"): Promise<void>;
}

const DAY = 86_400_000;
/** Waited a day after the last change (they may still be working); not after two weeks (too late to matter). */
export const QUIET_FOR = DAY;
export const UP_TO = 14 * DAY;

export class DbNudgeStore implements NudgeStore {
  constructor(private db: Database) {}

  async publishCandidates(now: Date, limit: number): Promise<PublishNudge[]> {
    const last = sql<Date>`max(${projectVersions.createdAt})`;
    const rows = await this.db
      .select({ userId: user.id, email: user.email, name: user.name, projectId: projects.id, siteName: projects.name, locale: projects.locale, last })
      .from(projects)
      .innerJoin(user, eq(user.id, projects.ownerId))
      .innerJoin(projectVersions, eq(projectVersions.projectId, projects.id))
      .leftJoin(nudges, and(eq(nudges.userId, user.id), eq(nudges.kind, "publish")))
      .where(
        and(
          eq(user.emailVerified, true),
          sql`${user.email} not like '%@phone.gojoline.invalid'`,
          isNull(nudges.userId),
          // Only recent versions are read (the last change must be in the window anyway).
          gt(projectVersions.createdAt, new Date(now.getTime() - UP_TO)),
          // Never published anything (a published owner knows the way).
          notExists(this.db.select({ one: sql`1` }).from(sites).where(eq(sites.ownerId, user.id))),
        ),
      )
      .groupBy(user.id, projects.id)
      .having(and(lt(last, new Date(now.getTime() - QUIET_FOR)), gt(last, new Date(now.getTime() - UP_TO))))
      .orderBy(desc(last))
      .limit(limit * 3);
    // One reminder per owner: their most recently worked-on site.
    const seen = new Set<string>();
    return rows
      .filter((r) => !seen.has(r.userId) && seen.add(r.userId))
      .slice(0, limit)
      .map((r) => ({ userId: r.userId, email: r.email, name: r.name, projectId: r.projectId, siteName: r.siteName, locale: r.locale }));
  }

  async claim(userId: string, kind: "publish") {
    const rows = await this.db.insert(nudges).values({ userId, kind }).onConflictDoNothing().returning({ userId: nudges.userId });
    return rows.length > 0;
  }

  async release(userId: string, kind: "publish") {
    await this.db.delete(nudges).where(and(eq(nudges.userId, userId), eq(nudges.kind, kind)));
  }
}

export class MemoryNudgeStore implements NudgeStore {
  readonly sent = new Set<string>();
  constructor(private candidates: PublishNudge[] = []) {}
  async publishCandidates(_now: Date, limit: number) {
    return this.candidates.filter((c) => !this.sent.has(`${c.userId}:publish`)).slice(0, limit);
  }
  async claim(userId: string, kind: "publish") {
    const key = `${userId}:${kind}`;
    if (this.sent.has(key)) return false;
    this.sent.add(key);
    return true;
  }
  async release(userId: string, kind: "publish") {
    this.sent.delete(`${userId}:${kind}`);
  }
}

/** The reminder, in both languages, with a link straight to the site in the builder. */
export function publishEmail(n: PublishNudge, appUrl: string) {
  const link = `${appUrl.replace(/\/$/, "")}/${n.locale}/build/${n.projectId}`;
  const site = n.siteName || "your site";
  const first = n.name.trim().split(/\s+/)[0];
  const hello = first && !first.includes("@") ? first : "";
  return {
    subject: "Your site is ready to go live · ድረ-ገጽዎ ለመታተም ዝግጁ ነው",
    ...simpleEmail({
      en: [`Hello${hello ? ` ${hello}` : ""},`, `“${site}” is built but not published yet. Press Publish and it gets its own address, so customers can find it. It takes a minute and it's free.`, link, "You get this reminder once."],
      am: [`ሰላም${hello ? ` ${hello}` : ""}፣`, `«${n.siteName || "ድረ-ገጽዎ"}» ተሠርቷል፤ ግን ገና አልታተመም። «ያትሙ»ን ይጫኑ፤ ደንበኞች እንዲያገኙት የራሱ አድራሻ ይኖረዋል። አንድ ደቂቃ ይወስዳል፤ ነጻ ነው።`, link, "ይህ ማስታወሻ አንድ ጊዜ ብቻ ይላካል።"],
    }),
  };
}

/** Sends due reminders (at most `limit` a run). A failed send is released, to try again tomorrow. */
export async function sendPublishNudges(deps: { store: NudgeStore; email: EmailSender | null; appUrl: string }, now = new Date(), limit = 50): Promise<number> {
  if (!deps.email) return 0;
  let sent = 0;
  for (const n of await deps.store.publishCandidates(now, limit)) {
    if (!(await deps.store.claim(n.userId, "publish"))) continue;
    try {
      const mail = publishEmail(n, deps.appUrl);
      await deps.email.send({ to: n.email, ...mail });
      sent++;
    } catch {
      await deps.store.release(n.userId, "publish");
    }
  }
  return sent;
}
