import { sql, type SQL } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { orderLabel } from "./number";
import { isStatus, NEEDS_OWNER, TRANSITIONS, type OrderAction, type OrderActor, type OrderStatus } from "./status";
import { MAX_CLAIMS, normRef, type ActOptions, type ChangeResult, type Order, type OrderEvent, type OrderStore, type PayMethod, type PlaceOrder } from "./types";

/** Columns as the Order shape (raw statements return them under these names). */
const COLUMNS = [
    `id`,
    `project_id as "projectId"`,
    `seq`,
    `status`,
    `lines`,
    `currency`,
    `total_minor as "totalMinor"`,
    `lang`,
    `method`,
    `customer_name as "name"`,
    `customer_phone as "phone"`,
    `address`,
    `note`,
    `tx_ref as "txRef"`,
    `tx_method as "txMethod"`,
    `created_at as "createdAt"`,
    `claimed_at as "claimedAt"`,
    `confirmed_at as "confirmedAt"`,
    `paid_at as "paidAt"`,
    `ready_at as "readyAt"`,
    `delivered_at as "deliveredAt"`,
    `cancelled_at as "cancelledAt"`,
    `anonymised_at as "anonymisedAt"`,
];
const COLS = sql.raw(COLUMNS.join(", "));
/** The same, qualified (an UPDATE … FROM has two tables with these names). */
const ORDER_COLS = sql.raw(COLUMNS.map((c) => `orders.${c}`).join(", "));

const STAMP_COLUMN: Record<OrderStatus, string> = {
  placed: "created_at",
  payment_claimed: "claimed_at",
  confirmed: "confirmed_at",
  paid: "paid_at",
  ready: "ready_at",
  delivered: "delivered_at",
  cancelled: "cancelled_at",
};

function rowsOf(result: unknown): Record<string, unknown>[] {
  return (Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? [])) as Record<string, unknown>[];
}

const date = (v: unknown) => (v == null ? null : v instanceof Date ? v : new Date(String(v)));
const str = (v: unknown) => (typeof v === "string" ? v : null);

function toOrder(r: Record<string, unknown>): Order {
  const seq = Number(r.seq);
  const lines = typeof r.lines === "string" ? JSON.parse(r.lines) : r.lines;
  return {
    id: String(r.id),
    projectId: String(r.projectId),
    seq,
    number: orderLabel(seq),
    status: isStatus(r.status) ? r.status : "placed",
    lines: Array.isArray(lines) ? lines : [],
    currency: String(r.currency),
    totalMinor: Number(r.totalMinor),
    lang: r.lang === "en" || r.lang === "am" ? r.lang : null,
    method: r.method === "delivery" ? "delivery" : "pickup",
    name: str(r.name),
    phone: str(r.phone),
    address: str(r.address),
    note: str(r.note),
    txRef: str(r.txRef),
    txMethod: r.txMethod === "telebirr" || r.txMethod === "cbe" || r.txMethod === "other" ? r.txMethod : null,
    createdAt: date(r.createdAt)!,
    claimedAt: date(r.claimedAt),
    confirmedAt: date(r.confirmedAt),
    paidAt: date(r.paidAt),
    readyAt: date(r.readyAt),
    deliveredAt: date(r.deliveredAt),
    cancelledAt: date(r.cancelledAt),
    anonymisedAt: date(r.anonymisedAt),
  };
}

const inList = (list: readonly string[]) => sql.join(list.map((s) => sql`${s}`), sql`, `);

export class DbOrderStore implements OrderStore {
  constructor(private db: Database) {}

  /** The project, only when it is this owner's. */
  private owned(ownerId: string, projectId: string) {
    return sql`project_id = ${projectId} and project_id in (select id from projects where id = ${projectId} and owner_id = ${ownerId})`;
  }

  async place(input: PlaceOrder) {
    const c = input.contact;
    // One statement: the counter row's upsert locks it, so orders placed at the same moment wait
    // for each other and every one gets the next number.
    const result = await this.db.execute(sql`
      with n as (
        insert into order_counters (project_id, last) values (${input.projectId}, 1)
        on conflict (project_id) do update set last = order_counters.last + 1
        returning last
      ),
      o as (
        insert into orders (project_id, seq, token_hash, lines, currency, total_minor, lang, method, customer_name, customer_phone, address, note)
        select ${input.projectId}, n.last, ${input.tokenHash}, ${JSON.stringify(input.lines)}::jsonb, ${input.currency}, ${input.totalMinor}, ${input.lang}, ${c.method}, ${c.name}, ${c.phone}, ${c.address}, ${c.note} from n
        returning ${COLS}
      ),
      e as (
        insert into order_events (order_id, actor, kind, from_status, to_status) select id, 'customer', 'placed', null, 'placed' from o
      )
      select * from o`);
    return toOrder(rowsOf(result)[0]!);
  }

  async byToken(projectId: string, seq: number, tokenHash: string) {
    const r = rowsOf(await this.db.execute(sql`select ${COLS} from orders where project_id = ${projectId} and seq = ${seq} and token_hash = ${tokenHash} limit 1`))[0];
    return r ? toOrder(r) : null;
  }

  /**
   * One statement: the row is locked, its status checked against the action's allowed statuses,
   * changed and stamped, and the event written. Nothing changes when the status doesn't allow it.
   */
  private async change(scope: SQL, action: OrderAction, actor: OrderActor, extra: SQL | null, ref: string | null = null, opts: ActOptions = {}): Promise<ChangeResult> {
    const t = TRANSITIONS[action];
    if (t.actor !== actor) return { ok: false, error: "not_allowed" };
    const stamp = sql.raw(STAMP_COLUMN[t.to]);
    // Checked under the row lock, in the update itself: claims counted on the row; a confirm only
    // on the ID the owner saw, and only when no other order of the site claims it (unless they said so).
    const confirm = action === "confirm";
    const guards = sql.join(
      [
        action === "claim" ? sql` and orders.claims < ${MAX_CLAIMS}` : null,
        confirm && opts.seenRef !== undefined ? sql` and orders.tx_ref is not distinct from ${opts.seenRef}` : null,
        confirm && !opts.reusedOk ? sql` and (orders.tx_ref_norm is null or not exists (select 1 from orders o2 where o2.project_id = orders.project_id and o2.seq <> orders.seq and o2.tx_ref_norm = orders.tx_ref_norm))` : null,
      ].filter((x): x is SQL => x !== null),
      sql``,
    );
    const result = await this.db.execute(sql`
      with old as (
        select id, status from orders where ${scope} for update
      ),
      u as (
        update orders set status = ${t.to}, ${stamp} = now(), updated_at = now()${extra ? sql`, ${extra}` : sql``}
        from old where orders.id = old.id and old.status in (${inList(t.from)})${guards}
        returning old.status as "fromStatus", ${ORDER_COLS}
      ),
      e as (
        insert into order_events (order_id, actor, kind, from_status, to_status, ref) select id, ${actor}, ${action}, "fromStatus", ${t.to}, ${ref} from u
      )
      select * from u`);
    const row = rowsOf(result)[0];
    if (row) return { ok: true, order: toOrder(row) };
    const now = rowsOf(await this.db.execute(sql`select project_id as "projectId", seq, status, claims, tx_ref as "txRef" from orders where ${scope} limit 1`))[0];
    if (!now) return { ok: false, error: "not_found" };
    const status = isStatus(now.status) ? now.status : undefined;
    if (!status || !t.from.includes(status)) return { ok: false, error: "wrong_status", status };
    if (action === "claim" && Number(now.claims) >= MAX_CLAIMS) return { ok: false, error: "too_many_claims", status };
    const txRef = str(now.txRef);
    if (confirm && opts.seenRef !== undefined && txRef !== opts.seenRef) return { ok: false, error: "ref_changed", status };
    if (confirm && txRef) {
      const usedOn = await this.refUsedOn(String(now.projectId), txRef, Number(now.seq));
      if (usedOn.length) return { ok: false, error: "ref_reused", usedOn, status };
    }
    return { ok: false, error: "wrong_status", status };
  }

  async claim(projectId: string, seq: number, tokenHash: string, ref: string, method: PayMethod) {
    return this.change(sql`project_id = ${projectId} and seq = ${seq} and token_hash = ${tokenHash} and anonymised_at is null`, "claim", "customer", sql`tx_ref = ${ref}, tx_ref_norm = ${normRef(ref)}, tx_method = ${method}, claims = orders.claims + 1`, ref);
  }

  async list(ownerId: string, projectId: string, opts: { statuses?: readonly OrderStatus[]; limit?: number } = {}) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const statuses = opts.statuses?.length ? sql` and status in (${inList(opts.statuses)})` : sql``;
    const rows = rowsOf(await this.db.execute(sql`select ${COLS} from orders where ${this.owned(ownerId, projectId)}${statuses} order by seq desc limit ${limit}`));
    return rows.map(toOrder);
  }

  async get(ownerId: string, projectId: string, seq: number) {
    const r = rowsOf(await this.db.execute(sql`select ${COLS} from orders where ${this.owned(ownerId, projectId)} and seq = ${seq} limit 1`))[0];
    if (!r) return null;
    const order = toOrder(r);
    const events = rowsOf(await this.db.execute(sql`select actor, kind, from_status as "from", to_status as "to", ref, created_at as "at" from order_events where order_id = ${order.id} order by created_at, id limit 50`));
    return {
      order,
      events: events.map((e): OrderEvent => ({ at: date(e.at)!, actor: e.actor as OrderActor, kind: e.kind as OrderEvent["kind"], from: isStatus(e.from) ? e.from : null, to: isStatus(e.to) ? e.to : order.status, ref: str(e.ref) })),
    };
  }

  async act(ownerId: string, projectId: string, seq: number, action: OrderAction, opts: ActOptions = {}) {
    return this.change(sql`${this.owned(ownerId, projectId)} and seq = ${seq}`, action, "owner", null, null, opts);
  }

  async findProjects(ownerId: string, seq: number) {
    const rows = rowsOf(await this.db.execute(sql`select distinct o.project_id as "projectId" from orders o join projects p on p.id = o.project_id where p.owner_id = ${ownerId} and o.seq = ${seq} limit 20`));
    return rows.map((r) => String(r.projectId));
  }

  async hasAny(ownerId: string, projectId: string, day: string) {
    const r = rowsOf(
      await this.db.execute(sql`
        select (exists (select 1 from orders where ${this.owned(ownerId, projectId)})
          or exists (select 1 from order_counters where ${this.owned(ownerId, projectId)} and blocked_on = ${day}::date and blocked > 0)) as any`),
    )[0];
    return r?.any === true || r?.any === "t";
  }

  async waiting(ownerId: string, projectId: string) {
    const r = rowsOf(await this.db.execute(sql`select count(*)::int as n from orders where ${this.owned(ownerId, projectId)} and status in (${inList(NEEDS_OWNER)})`))[0];
    return Number(r?.n ?? 0);
  }

  async refUsedOn(projectId: string, ref: string, exceptSeq: number) {
    const rows = rowsOf(await this.db.execute(sql`select seq from orders where project_id = ${projectId} and tx_ref_norm = ${normRef(ref)} and seq <> ${exceptSeq} order by seq limit 10`));
    return rows.map((r) => orderLabel(Number(r.seq)));
  }

  async reusedRefs(ownerId: string, projectId: string) {
    const rows = rowsOf(
      await this.db.execute(sql`
        select tx_ref_norm as ref, array_agg(seq order by seq) as seqs from orders
        where ${this.owned(ownerId, projectId)} and tx_ref_norm is not null
        group by tx_ref_norm having count(*) > 1 limit 200`),
    );
    const seqs = (v: unknown) => (Array.isArray(v) ? v : String(v ?? "").replace(/[{}]/g, "").split(",").filter(Boolean));
    return new Map(rows.map((r) => [String(r.ref), seqs(r.seqs).map((n) => orderLabel(Number(n)))]));
  }

  async noteBlocked(projectId: string, day: string) {
    // One statement; a site with no order yet gets its counter row at 0 (its first order is still 1).
    await this.db.execute(sql`
      insert into order_counters (project_id, last, blocked_on, blocked) values (${projectId}, 0, ${day}::date, 1)
      on conflict (project_id) do update set blocked = case when order_counters.blocked_on = ${day}::date then order_counters.blocked + 1 else 1 end, blocked_on = ${day}::date`);
  }

  async blockedOn(ownerId: string, projectId: string, day: string) {
    const r = rowsOf(await this.db.execute(sql`select blocked from order_counters where ${this.owned(ownerId, projectId)} and blocked_on = ${day}::date`))[0];
    return Number(r?.blocked ?? 0);
  }

  async anonymise(before: Date, limit = 1000) {
    const rows = rowsOf(
      await this.db.execute(sql`
        with a as (
          update orders set customer_name = null, customer_phone = null, address = null, note = null, tx_ref = null, tx_ref_norm = null, anonymised_at = now()
          where id in (select id from orders where anonymised_at is null and created_at < ${before.toISOString()} order by created_at limit ${limit})
          returning id
        ),
        e as (
          update order_events set ref = null where ref is not null and order_id in (select id from a)
        )
        select id from a`),
    );
    return rows.length;
  }
}
