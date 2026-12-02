import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { newsletterSignups } from "@/lib/db/schema";

/** One sign-up to a site's email list (lib/cloud/newsletter.ts). */
export interface Signup {
  id: string;
  siteId: string;
  projectId: string;
  ownerId: string;
  formKey: string;
  email: string;
  lang: string | null;
  status: "pending" | "confirmed";
  submissionId: string | null;
  createdAt: Date;
}

export type NewSignup = Pick<Signup, "siteId" | "projectId" | "ownerId" | "formKey" | "email" | "lang"> & { confirmHash: string; unsubscribeHash: string };

export interface NewsletterStore {
  /**
   * Starts (or restarts, with new link secrets) a pending sign-up. "unchanged": nothing changes and
   * no email is sent, because the address is on the list already (confirmed, with its answer) or
   * was asked less than RESEND_AFTER_MS ago (its link keeps working: nobody else can replace it).
   */
  begin(input: NewSignup): Promise<"pending" | "unchanged">;
  /** The sign-up a confirmation or unsubscribe link points at (for the page; changes nothing). */
  find(kind: "confirm" | "unsubscribe", hash: string): Promise<Signup | null>;
  /** Confirms a pending sign-up made after `since`; null when there is none (used, expired or unknown). */
  confirm(hash: string, since: Date): Promise<Signup | null>;
  /** Links the owner's answer made on confirmation. */
  attach(id: string, submissionId: string): Promise<void>;
  /** Removes a sign-up by its unsubscribe secret; returns it (null when unknown). */
  remove(hash: string): Promise<Signup | null>;
  /** Deletes pending sign-ups started before `before`, and confirmed ones whose answer is gone; returns how many. */
  purgePending(before: Date): Promise<number>;
}

/** A pending sign-up younger than this keeps its link: a repeat sign-up sends nothing new. */
export const RESEND_AFTER_MS = 10 * 60_000;

const COLS = {
  id: newsletterSignups.id,
  siteId: newsletterSignups.siteId,
  projectId: newsletterSignups.projectId,
  ownerId: newsletterSignups.ownerId,
  formKey: newsletterSignups.formKey,
  email: newsletterSignups.email,
  lang: newsletterSignups.lang,
  status: newsletterSignups.status,
  submissionId: newsletterSignups.submissionId,
  createdAt: newsletterSignups.createdAt,
};

export class DbNewsletterStore implements NewsletterStore {
  constructor(private db: Database) {}

  async begin(input: NewSignup) {
    // One statement: a confirmed address that still has its answer, or one asked in the last 10
    // minutes, is left alone; anything else starts again as pending with new secrets.
    const rows = await this.db
      .insert(newsletterSignups)
      .values({ ...input, status: "pending" })
      .onConflictDoUpdate({
        target: [newsletterSignups.siteId, newsletterSignups.formKey, newsletterSignups.email],
        set: { status: "pending", confirmHash: input.confirmHash, unsubscribeHash: input.unsubscribeHash, lang: input.lang, submissionId: null, createdAt: sql`now()`, confirmedAt: null },
        setWhere: sql`not (${newsletterSignups.status} = 'confirmed' and ${newsletterSignups.submissionId} is not null) and not (${newsletterSignups.status} = 'pending' and ${newsletterSignups.createdAt} > now() - ${sql.raw(`interval '${RESEND_AFTER_MS / 1000} seconds'`)})`,
      })
      .returning({ id: newsletterSignups.id });
    return rows.length ? "pending" : "unchanged";
  }

  async find(kind: "confirm" | "unsubscribe", hash: string) {
    const col = kind === "confirm" ? newsletterSignups.confirmHash : newsletterSignups.unsubscribeHash;
    const [row] = await this.db.select(COLS).from(newsletterSignups).where(eq(col, hash)).limit(1);
    return row ?? null;
  }

  async confirm(hash: string, since: Date) {
    const [row] = await this.db
      .update(newsletterSignups)
      .set({ status: "confirmed", confirmedAt: new Date() })
      .where(and(eq(newsletterSignups.confirmHash, hash), eq(newsletterSignups.status, "pending"), gt(newsletterSignups.createdAt, since)))
      .returning(COLS);
    return row ?? null;
  }

  async attach(id: string, submissionId: string) {
    await this.db.update(newsletterSignups).set({ submissionId }).where(eq(newsletterSignups.id, id));
  }

  async remove(hash: string) {
    const [row] = await this.db.delete(newsletterSignups).where(eq(newsletterSignups.unsubscribeHash, hash)).returning(COLS);
    return row ?? null;
  }

  async purgePending(before: Date) {
    const rows = await this.db
      .delete(newsletterSignups)
      .where(or(and(eq(newsletterSignups.status, "pending"), lt(newsletterSignups.createdAt, before)), and(eq(newsletterSignups.status, "confirmed"), isNull(newsletterSignups.submissionId))))
      .returning({ id: newsletterSignups.id });
    return rows.length;
  }
}

/** Development and e2e. */
export class MemoryNewsletterStore implements NewsletterStore {
  private rows: (Signup & { confirmHash: string; unsubscribeHash: string })[] = [];

  async begin(input: NewSignup) {
    const at = this.rows.findIndex((r) => r.siteId === input.siteId && r.formKey === input.formKey && r.email === input.email);
    const old = at >= 0 ? this.rows[at]! : null;
    if (old?.status === "confirmed" && old.submissionId) return "unchanged";
    if (old?.status === "pending" && Date.now() - old.createdAt.getTime() < RESEND_AFTER_MS) return "unchanged";
    const row = { ...input, id: old?.id ?? crypto.randomUUID(), status: "pending" as const, submissionId: null, createdAt: new Date() };
    if (old) this.rows[at] = row;
    else this.rows.push(row);
    return "pending";
  }
  async find(kind: "confirm" | "unsubscribe", hash: string) {
    return this.rows.find((r) => (kind === "confirm" ? r.confirmHash : r.unsubscribeHash) === hash) ?? null;
  }
  async confirm(hash: string, since: Date) {
    const row = this.rows.find((r) => r.confirmHash === hash && r.status === "pending" && r.createdAt > since);
    if (!row) return null;
    row.status = "confirmed";
    return { ...row };
  }
  async attach(id: string, submissionId: string) {
    const row = this.rows.find((r) => r.id === id);
    if (row) row.submissionId = submissionId;
  }
  async remove(hash: string) {
    const row = this.rows.find((r) => r.unsubscribeHash === hash);
    if (!row) return null;
    this.rows = this.rows.filter((r) => r !== row);
    return row;
  }
  async purgePending(before: Date) {
    const n = this.rows.length;
    this.rows = this.rows.filter((r) => (r.status === "pending" ? r.createdAt >= before : r.submissionId !== null));
    return n - this.rows.length;
  }
}
