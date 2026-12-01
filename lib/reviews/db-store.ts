import { sql, type SQL } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { isReviewStatus, REVIEW_TRANSITIONS, reviewLabel, type ReviewAction, type ReviewStatus } from "./status";
import type { ActResult, ApprovedReviews, Review, ReviewStore, SubmitReview } from "./types";

const COLUMNS = [
  `id`,
  `project_id as "projectId"`,
  `seq`,
  `status`,
  `name`,
  `initials_only as "initialsOnly"`,
  `rating`,
  `text`,
  `lang`,
  `contact`,
  `reply`,
  `created_at as "createdAt"`,
  `approved_at as "approvedAt"`,
  `replied_at as "repliedAt"`,
  `anonymised_at as "anonymisedAt"`,
];
const COLS = sql.raw(COLUMNS.join(", "));
const REVIEW_COLS = sql.raw(COLUMNS.map((c) => `reviews.${c}`).join(", "));

function rowsOf(result: unknown): Record<string, unknown>[] {
  return (Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? [])) as Record<string, unknown>[];
}
const date = (v: unknown) => (v == null ? null : v instanceof Date ? v : new Date(String(v)));
const str = (v: unknown) => (typeof v === "string" ? v : null);
const inList = (list: readonly string[]) => sql.join(list.map((s) => sql`${s}`), sql`, `);

function toReview(r: Record<string, unknown>): Review {
  const seq = Number(r.seq);
  return {
    id: String(r.id),
    projectId: String(r.projectId),
    seq,
    number: reviewLabel(seq),
    status: isReviewStatus(r.status) ? r.status : "pending",
    name: str(r.name),
    initialsOnly: r.initialsOnly === true || r.initialsOnly === "t",
    rating: r.rating == null ? null : Number(r.rating),
    text: str(r.text),
    lang: r.lang === "en" || r.lang === "am" ? r.lang : null,
    contact: str(r.contact),
    reply: str(r.reply),
    createdAt: date(r.createdAt)!,
    approvedAt: date(r.approvedAt),
    repliedAt: date(r.repliedAt),
    anonymisedAt: date(r.anonymisedAt),
  };
}

export class DbReviewStore implements ReviewStore {
  constructor(private db: Database) {}

  /** The project, only when it is this owner's. */
  private owned(ownerId: string, projectId: string) {
    return sql`project_id = ${projectId} and project_id in (select id from projects where id = ${projectId} and owner_id = ${ownerId})`;
  }

  async submit(input: SubmitReview) {
    // One statement: the counter's upsert gives the number (its row lock orders simultaneous
    // reviews); the partial unique index refuses a second pending review from this sender today
    // (a refused one leaves a gap in the numbers, which is harmless).
    const result = await this.db.execute(sql`
      with n as (
        insert into review_counters (project_id, last) values (${input.projectId}, 1)
        on conflict (project_id) do update set last = review_counters.last + 1
        returning last
      )
      insert into reviews (project_id, seq, name, initials_only, rating, text, lang, contact, sender_hash, sender_day)
      select ${input.projectId}, n.last, ${input.name}, ${input.initialsOnly}, ${input.rating}, ${input.text}, ${input.lang}, ${input.contact}, ${input.senderHash}, ${input.senderDay}::date from n
      on conflict (project_id, sender_hash, sender_day) where status = 'pending' do nothing
      returning ${COLS}`);
    const row = rowsOf(result)[0];
    return row ? { ok: true as const, review: toReview(row) } : { ok: false as const, reason: "pending" as const };
  }

  async senderCheck(projectId: string, senderHash: string, senderDay: string, cap: number) {
    const r = rowsOf(
      await this.db.execute(sql`
        select
          exists(select 1 from reviews where project_id = ${projectId} and status = 'pending' and sender_hash = ${senderHash} and sender_day = ${senderDay}::date) as "pendingToday",
          (select count(*)::int from (select 1 from reviews where project_id = ${projectId} and status = 'pending' limit ${Math.max(1, cap)}) w) as waiting`),
    )[0];
    return { pendingToday: r?.pendingToday === true || r?.pendingToday === "t", waiting: Number(r?.waiting ?? 0) };
  }

  async list(ownerId: string, projectId: string, opts: { statuses?: readonly ReviewStatus[]; limit?: number; offset?: number } = {}) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const offset = Math.min(Math.max(Math.floor(opts.offset ?? 0), 0), 100_000);
    const statuses = opts.statuses?.length ? sql` and status in (${inList(opts.statuses)})` : sql` and status <> 'deleted'`;
    // Waiting ones first, then newest.
    const rows = rowsOf(await this.db.execute(sql`select ${COLS} from reviews where ${this.owned(ownerId, projectId)}${statuses} order by (status = 'pending') desc, seq desc limit ${limit} offset ${offset}`));
    return rows.map(toReview);
  }

  async get(ownerId: string, projectId: string, seq: number) {
    const r = rowsOf(await this.db.execute(sql`select ${COLS} from reviews where ${this.owned(ownerId, projectId)} and seq = ${seq} limit 1`))[0];
    return r ? toReview(r) : null;
  }

  /** One statement: the status checked and changed together; nothing changes when it doesn't allow the action. */
  private async change(ownerId: string, projectId: string, seq: number, set: SQL, from: readonly ReviewStatus[]): Promise<ActResult> {
    const rows = rowsOf(await this.db.execute(sql`update reviews set ${set}, updated_at = now() where ${this.owned(ownerId, projectId)} and seq = ${seq} and status in (${inList(from)}) returning ${REVIEW_COLS}`));
    if (rows[0]) return { ok: true, review: toReview(rows[0]) };
    const now = await this.get(ownerId, projectId, seq);
    return now ? { ok: false, error: "wrong_status", status: now.status } : { ok: false, error: "not_found" };
  }

  async act(ownerId: string, projectId: string, seq: number, action: ReviewAction) {
    const t = REVIEW_TRANSITIONS[action];
    const set =
      action === "delete"
        ? sql`status = 'deleted', name = null, text = null, contact = null, reply = null, replied_at = null`
        : action === "approve"
          ? sql`status = 'approved', approved_at = now()`
          : sql`status = ${t.to}`;
    return this.change(ownerId, projectId, seq, set, t.from);
  }

  async setReply(ownerId: string, projectId: string, seq: number, reply: string | null) {
    return this.change(ownerId, projectId, seq, reply ? sql`reply = ${reply}, replied_at = now()` : sql`reply = null, replied_at = null`, ["pending", "approved", "hidden"]);
  }

  async findProjects(ownerId: string, seq: number) {
    const rows = rowsOf(await this.db.execute(sql`select distinct r.project_id as "projectId" from reviews r join projects p on p.id = r.project_id where p.owner_id = ${ownerId} and r.seq = ${seq} and r.status <> 'deleted' limit 20`));
    return rows.map((r) => String(r.projectId));
  }

  async pending(ownerId: string, projectId: string) {
    const r = rowsOf(await this.db.execute(sql`select count(*)::int as n from reviews where ${this.owned(ownerId, projectId)} and status = 'pending'`))[0];
    return Number(r?.n ?? 0);
  }

  async approved(ownerId: string, projectId: string, limit: number): Promise<ApprovedReviews> {
    const [items, stats] = await Promise.all([
      this.db.execute(sql`select name, initials_only as "initialsOnly", rating, text, lang, reply, created_at as "createdAt" from reviews where ${this.owned(ownerId, projectId)} and status = 'approved' order by created_at desc, seq desc limit ${Math.max(0, limit)}`),
      // The average counts hidden reviews' ratings too, so hiding a bad review never lifts it.
      this.db.execute(sql`select count(*) filter (where status = 'approved')::int as count, count(rating)::int as rated, avg(rating)::float8 as mean from reviews where ${this.owned(ownerId, projectId)} and status in ('approved', 'hidden')`),
    ]);
    const s = rowsOf(stats)[0] ?? {};
    return {
      items: rowsOf(items).map((r) => {
        const x = toReview({ ...r, id: "", projectId, seq: 1, status: "approved" });
        return { name: x.name, initialsOnly: x.initialsOnly, rating: x.rating, text: x.text, lang: x.lang, reply: x.reply, createdAt: x.createdAt };
      }),
      count: Number(s.count ?? 0),
      rated: Number(s.rated ?? 0),
      mean: s.mean == null ? null : Number(s.mean),
    };
  }

  async anonymise(before: Date, limit = 1000) {
    const rows = rowsOf(
      await this.db.execute(sql`
        update reviews set contact = null, sender_hash = null, anonymised_at = now()
        where id in (select id from reviews where anonymised_at is null and created_at < ${before.toISOString()} order by created_at limit ${limit})
        returning id`),
    );
    return rows.length;
  }
}
