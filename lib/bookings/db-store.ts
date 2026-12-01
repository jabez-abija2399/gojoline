import { sql, type SQL } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { addisToUtc, CELLS_PER_DAY, fromMin } from "@/templates/site/src/lib/booking-time";
import { bookingLabel } from "./number";
import { parseSettings, type BookingService, type BookingSettings } from "./settings";
import { cellRange } from "./slots";
import { BOOKING_TRANSITIONS, HOLDING, isBookingStatus, NEEDS_OWNER, RELEASES, type BookingAction, type BookingActor, type BookingStatus, type OwnerBookingAction } from "./status";
import type { AgendaRow, Booking, BookingChange, BookingEvent, BookingSetup, BookingStore, PlaceBooking, ServiceSnapshot } from "./types";

/** Columns as the Booking shape, optionally qualified (an UPDATE … FROM has two tables). */
const columns = (t = "") => {
  const c = (name: string) => `${t}${name}`;
  return sql.raw(
    [
      `${c("id")}`,
      `${c("project_id")} as "projectId"`,
      `${c("seq")}`,
      `${c("status")}`,
      `${c("service")}`,
      `to_char(${c("day")}, 'YYYY-MM-DD') as "day"`,
      `${c("start_min")} as "startMin"`,
      `${c("start_at")} as "startAt"`,
      `${c("end_at")} as "endAt"`,
      `${c("people")}`,
      `${c("customer_name")} as "name"`,
      `${c("customer_phone")} as "phone"`,
      `${c("note")}`,
      `${c("lang")}`,
      `${c("cancelled_by")} as "cancelledBy"`,
      `${c("created_at")} as "createdAt"`,
      `${c("confirmed_at")} as "confirmedAt"`,
      `${c("done_at")} as "doneAt"`,
      `${c("no_show_at")} as "noShowAt"`,
      `${c("cancelled_at")} as "cancelledAt"`,
      `${c("expired_at")} as "expiredAt"`,
      `${c("anonymised_at")} as "anonymisedAt"`,
    ].join(", "),
  );
};
const COLS = columns();
const QCOLS = columns("bookings.");

const STAMP_COLUMN: Record<BookingStatus, string> = {
  requested: "created_at",
  confirmed: "confirmed_at",
  done: "done_at",
  no_show: "no_show_at",
  cancelled: "cancelled_at",
  expired: "expired_at",
};

function rowsOf(result: unknown): Record<string, unknown>[] {
  return (Array.isArray(result) ? result : ((result as { rows?: unknown[] }).rows ?? [])) as Record<string, unknown>[];
}
const date = (v: unknown) => (v == null ? null : v instanceof Date ? v : new Date(String(v)));
const str = (v: unknown) => (typeof v === "string" ? v : null);
const json = (v: unknown) => (typeof v === "string" ? (JSON.parse(v) as unknown) : v);

export function snapshotOf(v: unknown): ServiceSnapshot {
  const s = (json(v) ?? {}) as Partial<ServiceSnapshot>;
  const price = s.price && Number.isSafeInteger(s.price.amountMinor) && (s.price.currency === "ETB" || s.price.currency === "USD") ? { amountMinor: s.price.amountMinor, currency: s.price.currency } : null;
  return { key: String(s.key ?? ""), name: { ...(typeof s.name?.en === "string" ? { en: s.name.en } : {}), ...(typeof s.name?.am === "string" ? { am: s.name.am } : {}) }, durationMin: Number(s.durationMin) || 0, price };
}

function toBooking(r: Record<string, unknown>): Booking {
  const seq = Number(r.seq);
  const service = snapshotOf(r.service);
  const startMin = Number(r.startMin);
  return {
    id: String(r.id),
    projectId: String(r.projectId),
    seq,
    number: bookingLabel(seq),
    status: isBookingStatus(r.status) ? r.status : "requested",
    service,
    date: String(r.day),
    time: fromMin(startMin),
    endTime: fromMin(Math.min(startMin + service.durationMin, 24 * 60)),
    startAt: date(r.startAt)!,
    endAt: date(r.endAt)!,
    people: Number(r.people),
    name: str(r.name),
    phone: str(r.phone),
    note: str(r.note),
    lang: r.lang === "en" || r.lang === "am" ? r.lang : null,
    cancelledBy: r.cancelledBy === "owner" || r.cancelledBy === "customer" ? r.cancelledBy : null,
    createdAt: date(r.createdAt)!,
    confirmedAt: date(r.confirmedAt),
    doneAt: date(r.doneAt),
    noShowAt: date(r.noShowAt),
    cancelledAt: date(r.cancelledAt),
    expiredAt: date(r.expiredAt),
    anonymisedAt: date(r.anonymisedAt),
  };
}

const inList = (list: readonly string[]) => sql.join(list.map((s) => sql`${s}`), sql`, `);

/** The cells of a day's load with `delta` people added over [from, to) (never below zero). */
const shifted = (cells: SQL, from: SQL, to: SQL, delta: SQL) =>
  sql`(select array_agg(case when c.i > ${from} and c.i <= ${to} then greatest(c.v + ${delta}, 0) else c.v end order by c.i) from unnest(${cells}) with ordinality as c(v, i))`;

export class DbBookingStore implements BookingStore {
  constructor(private db: Database) {}

  /** The project, only when it is this owner's. */
  private owned(ownerId: string, projectId: string) {
    return sql`project_id = ${projectId} and project_id in (select id from projects where id = ${projectId} and owner_id = ${ownerId})`;
  }

  private async setup(scope: SQL): Promise<BookingSetup> {
    const [settings, services] = await Promise.all([
      this.db.execute(sql`select enabled, config from booking_settings where ${scope} limit 1`),
      this.db.execute(sql`select key, name, duration_min as "durationMin", price_minor as "priceMinor", currency from booking_services where ${scope} order by position, created_at limit 30`),
    ]);
    const row = rowsOf(settings)[0];
    const config = row ? ((json(row.config) ?? {}) as Record<string, unknown>) : null;
    return {
      settings: parseSettings(config ? { ...config, enabled: row!.enabled === true || row!.enabled === "t" } : undefined),
      services: rowsOf(services).map((s): BookingService => {
        const name = (json(s.name) ?? {}) as { en?: string; am?: string };
        const minor = s.priceMinor == null ? null : Number(s.priceMinor);
        return { key: String(s.key), name, durationMin: Number(s.durationMin), price: minor != null && (s.currency === "ETB" || s.currency === "USD") ? { amountMinor: minor, currency: s.currency } : null };
      }),
      saved: Boolean(row),
    };
  }

  async getSetup(ownerId: string, projectId: string) {
    const own = rowsOf(await this.db.execute(sql`select 1 from projects where id = ${projectId} and owner_id = ${ownerId} limit 1`));
    return own.length ? this.setup(this.owned(ownerId, projectId)) : null;
  }

  async publicSetup(projectId: string) {
    return this.setup(sql`project_id = ${projectId}`);
  }

  async saveSetup(ownerId: string, projectId: string, settings: BookingSettings, services: BookingService[]) {
    const { enabled, ...config } = settings;
    const keys = services.map((s) => s.key);
    // One statement: the settings, every service (upserted by key) and the removal of the others.
    const values = services.length
      ? sql.join(
          services.map((s, i) => sql`(${projectId}::uuid, ${s.key}, ${JSON.stringify(s.name)}::jsonb, ${s.durationMin}::int, ${s.price?.amountMinor ?? null}::bigint, ${s.price?.currency ?? null}::text, ${i}::int)`),
          sql`, `,
        )
      : null;
    const result = await this.db.execute(sql`
      with o as (select id from projects where id = ${projectId} and owner_id = ${ownerId}),
      s as (
        insert into booking_settings (project_id, enabled, config, updated_at) select id, ${enabled}, ${JSON.stringify(config)}::jsonb, now() from o
        on conflict (project_id) do update set enabled = excluded.enabled, config = excluded.config, updated_at = now()
        returning project_id
      ),
      d as (
        delete from booking_services where project_id in (select id from o)${keys.length ? sql` and key not in (${inList(keys)})` : sql``}
      )${
        values
          ? sql`,
      i as (
        insert into booking_services (project_id, key, name, duration_min, price_minor, currency, position)
        select v.p, v.k, v.n, v.d, v.m, v.c, v.pos from (values ${values}) as v(p, k, n, d, m, c, pos) where v.p in (select id from o)
        on conflict (project_id, key) do update set name = excluded.name, duration_min = excluded.duration_min, price_minor = excluded.price_minor, currency = excluded.currency, position = excluded.position
      )`
          : sql``
      }
      select count(*)::int as n from s`);
    return Number(rowsOf(result)[0]?.n ?? 0) > 0;
  }

  async load(projectId: string, from: string, to: string) {
    const rows = rowsOf(await this.db.execute(sql`select to_char(day, 'YYYY-MM-DD') as day, cells from booking_load where project_id = ${projectId} and day between ${from}::date and ${to}::date`));
    const cells = (v: unknown) => (Array.isArray(v) ? v : String(v ?? "").replace(/[{}]/g, "").split(",").filter(Boolean)).map(Number);
    return new Map(rows.map((r) => [String(r.day), cells(r.cells)]));
  }

  async place(input: PlaceBooking) {
    const { from, to } = cellRange(input.startMin, input.service.durationMin);
    const startAt = new Date(addisToUtc(input.date, input.startMin)).toISOString();
    const endAt = new Date(addisToUtc(input.date, input.startMin + input.service.durationMin)).toISOString();
    // The day's row exists first (an insert that does nothing when it is already there).
    await this.db.execute(sql`insert into booking_load (project_id, day, cells) values (${input.projectId}, ${input.date}::date, array_fill(0, array[${CELLS_PER_DAY}::int])) on conflict do nothing`);
    // One statement: the day's row is locked by the UPDATE; its WHERE checks (on the newest row,
    // after any request it waited for) that every cell still has room; only then the number is
    // taken and the booking stored. A request that finds no room changes nothing.
    const c = input.contact;
    const result = await this.db.execute(sql`
      with l as (
        update booking_load set cells = ${shifted(sql`booking_load.cells`, sql`${from}::int`, sql`${to}::int`, sql`${input.people}::int`)}
        where project_id = ${input.projectId} and day = ${input.date}::date
          and (select coalesce(max(v), 0) from unnest(booking_load.cells[${from + 1}::int:${to}::int]) as v) + ${input.people}::int <= ${input.capacity}::int
        returning project_id
      ),
      n as (
        insert into booking_counters (project_id, last) select project_id, 1 from l
        on conflict (project_id) do update set last = booking_counters.last + 1
        returning last
      ),
      b as (
        insert into bookings (project_id, seq, token_hash, service_key, service, day, start_min, start_at, end_at, cell_from, cell_to, people, customer_name, customer_phone, note, lang)
        select ${input.projectId}, n.last, ${input.tokenHash}, ${input.service.key}, ${JSON.stringify(input.service)}::jsonb, ${input.date}::date, ${input.startMin}::int, ${startAt}::timestamptz, ${endAt}::timestamptz, ${from}::int, ${to}::int, ${input.people}::int, ${c.name}, ${c.phone}, ${c.note}, ${input.lang} from n
        returning ${COLS}
      ),
      e as (
        insert into booking_events (booking_id, actor, kind, from_status, to_status) select id, 'customer', 'requested', null, 'requested' from b
      )
      select * from b`);
    const row = rowsOf(result)[0];
    return row ? toBooking(row) : null;
  }

  async byToken(projectId: string, seq: number, tokenHash: string) {
    const r = rowsOf(await this.db.execute(sql`select ${COLS} from bookings where project_id = ${projectId} and seq = ${seq} and token_hash = ${tokenHash} limit 1`))[0];
    return r ? toBooking(r) : null;
  }

  /**
   * One statement: the row is locked, its status checked against the action, changed and stamped,
   * the places given back when it is cancelled, and the event written.
   */
  private async change(scope: SQL, action: BookingAction, actor: BookingActor, guard: SQL | null = null): Promise<BookingChange> {
    const t = BOOKING_TRANSITIONS[action];
    if (t.actor !== actor) return { ok: false, error: "not_allowed" };
    const stamp = sql.raw(STAMP_COLUMN[t.to]);
    const by = t.to === "cancelled" ? sql`, cancelled_by = ${actor === "customer" ? "customer" : "owner"}` : sql``;
    const release = RELEASES.includes(t.to);
    const result = await this.db.execute(sql`
      with old as (
        select id, status from bookings where ${scope} for update
      ),
      u as (
        update bookings set status = ${t.to}, ${stamp} = now(), updated_at = now()${by}
        from old where bookings.id = old.id and old.status in (${inList(t.from)})${guard ? sql` and ${guard}` : sql``}
        returning old.status as "fromStatus", bookings.project_id as "rProject", bookings.day as "rDay", bookings.cell_from as "rFrom", bookings.cell_to as "rTo", bookings.people as "rPeople", ${QCOLS}
      ),${
        release
          ? sql`
      r as (
        update booking_load set cells = ${shifted(sql`booking_load.cells`, sql`u."rFrom"`, sql`u."rTo"`, sql`-u."rPeople"`)}
        from u where booking_load.project_id = u."rProject" and booking_load.day = u."rDay"
      ),`
          : sql``
      }
      e as (
        insert into booking_events (booking_id, actor, kind, from_status, to_status) select id, ${actor}, ${action}, "fromStatus", ${t.to} from u
      )
      select * from u`);
    const row = rowsOf(result)[0];
    if (row) return { ok: true, booking: toBooking(row) };
    const now = rowsOf(await this.db.execute(sql`select status from bookings where ${scope} limit 1`))[0];
    if (!now) return { ok: false, error: "not_found" };
    const status = isBookingStatus(now.status) ? now.status : undefined;
    if (status && t.from.includes(status) && guard) return { ok: false, error: "too_late", status };
    return { ok: false, error: "wrong_status", status };
  }

  async customerCancel(projectId: string, seq: number, tokenHash: string, cutoff: Date) {
    return this.change(sql`project_id = ${projectId} and seq = ${seq} and token_hash = ${tokenHash} and anonymised_at is null`, "customer_cancel", "customer", sql`bookings.start_at > ${cutoff.toISOString()}::timestamptz`);
  }

  async act(ownerId: string, projectId: string, seq: number, action: OwnerBookingAction) {
    return this.change(sql`${this.owned(ownerId, projectId)} and seq = ${seq}`, action, "owner");
  }

  async list(ownerId: string, projectId: string, opts: { statuses?: readonly BookingStatus[]; from?: Date; to?: Date; newestFirst?: boolean; limit?: number } = {}) {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
    const where = [
      this.owned(ownerId, projectId),
      opts.statuses?.length ? sql`status in (${inList(opts.statuses)})` : null,
      opts.from ? sql`start_at >= ${opts.from.toISOString()}::timestamptz` : null,
      opts.to ? sql`start_at < ${opts.to.toISOString()}::timestamptz` : null,
    ].filter((x): x is SQL => x !== null);
    const rows = rowsOf(await this.db.execute(sql`select ${COLS} from bookings where ${sql.join(where, sql` and `)} order by start_at ${opts.newestFirst ? sql`desc` : sql`asc`}, seq limit ${limit}`));
    return rows.map(toBooking);
  }

  async get(ownerId: string, projectId: string, seq: number) {
    const r = rowsOf(await this.db.execute(sql`select ${COLS} from bookings where ${this.owned(ownerId, projectId)} and seq = ${seq} limit 1`))[0];
    if (!r) return null;
    const booking = toBooking(r);
    const events = rowsOf(await this.db.execute(sql`select actor, kind, from_status as "from", to_status as "to", created_at as "at" from booking_events where booking_id = ${booking.id} order by created_at, id limit 50`));
    return {
      booking,
      events: events.map((e): BookingEvent => ({ at: date(e.at)!, actor: e.actor as BookingActor, kind: e.kind as BookingEvent["kind"], from: isBookingStatus(e.from) ? e.from : null, to: isBookingStatus(e.to) ? e.to : booking.status })),
    };
  }

  async findProjects(ownerId: string, seq: number) {
    const rows = rowsOf(await this.db.execute(sql`select distinct b.project_id as "projectId" from bookings b join projects p on p.id = b.project_id where p.owner_id = ${ownerId} and b.seq = ${seq} limit 20`));
    return rows.map((r) => String(r.projectId));
  }

  async hasAny(ownerId: string, projectId: string) {
    const r = rowsOf(await this.db.execute(sql`select exists (select 1 from bookings where ${this.owned(ownerId, projectId)}) as any`))[0];
    return r?.any === true || r?.any === "t";
  }

  async waiting(ownerId: string, projectId: string) {
    const r = rowsOf(await this.db.execute(sql`select count(*)::int as n from bookings where ${this.owned(ownerId, projectId)} and status in (${inList(NEEDS_OWNER)}) and start_at > now()`))[0];
    return Number(r?.n ?? 0);
  }

  async expire(now: Date, projectId?: string, limit = 1000) {
    // Past times are never offered again, so their places aren't given back (several rows of one day
    // in one UPDATE … FROM would each need the day's row).
    const rows = rowsOf(
      await this.db.execute(sql`
        with u as (
          update bookings set status = 'expired', expired_at = now(), updated_at = now()
          where id in (select id from bookings where status = 'requested' and start_at < ${now.toISOString()}::timestamptz${projectId ? sql` and project_id = ${projectId}` : sql``} order by start_at limit ${limit})
          returning id
        ),
        e as (
          insert into booking_events (booking_id, actor, kind, from_status, to_status) select id, 'system', 'expire', 'requested', 'expired' from u
        )
        select id from u`),
    );
    return rows.length;
  }

  async anonymise(before: Date, limit = 1000) {
    const rows = rowsOf(
      await this.db.execute(sql`
        update bookings set customer_name = null, customer_phone = null, note = null, anonymised_at = now()
        where id in (select id from bookings where anonymised_at is null and start_at < ${before.toISOString()}::timestamptz order by start_at limit ${limit})
        returning id`),
    );
    return rows.length;
  }

  async agenda(day: string, limit = 2000): Promise<AgendaRow[]> {
    const rows = rowsOf(
      await this.db.execute(sql`
        select p.owner_id as "ownerId", ${columns("b.")} from bookings b join projects p on p.id = b.project_id
        where b.day = ${day}::date and b.status in (${inList(HOLDING)})
        order by p.owner_id, b.project_id, b.start_at limit ${limit}`),
    );
    return rows.map((r) => ({ ownerId: String(r.ownerId), projectId: String(r.projectId), booking: toBooking(r) }));
  }
}
