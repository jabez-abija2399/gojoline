import { sql, type SQL } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { addisToUtc, fromMin } from "@/templates/site/src/lib/booking-time";
import { bookingLabel } from "./number";
import { parseSettings, type BookingService, type BookingSettings } from "./settings";
import { cellRange, type DayLoad } from "./slots";
import { BOOKING_TRANSITIONS, HOLDING, isBookingStatus, NEEDS_OWNER, RELEASES, type BookingAction, type BookingActor, type BookingStatus, type OwnerBookingAction } from "./status";
import type { AgendaSite, Booking, BookingChange, BookingEvent, BookingSetup, BookingStore, PlaceBooking, PlaceRefusal, PlaceResult, ServiceSnapshot } from "./types";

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
      `${c("expires_at")} as "expiresAt"`,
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
    expiresAt: r.status === "requested" ? date(r.expiresAt) : null,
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
    const rows = rowsOf(await this.db.execute(sql`select to_char(day, 'YYYY-MM-DD') as day, cells, held_minutes as held from booking_load where project_id = ${projectId} and day between ${from}::date and ${to}::date`));
    const cells = (v: unknown) => (Array.isArray(v) ? v : String(v ?? "").replace(/[{}]/g, "").split(",").filter(Boolean)).map(Number);
    return new Map(rows.map((r): [string, DayLoad] => [String(r.day), { cells: cells(r.cells), held: Number(r.held ?? 0) }]));
  }

  async place(input: PlaceBooking): Promise<PlaceResult> {
    const { from, to } = cellRange(input.startMin, input.service.durationMin);
    const startAt = new Date(addisToUtc(input.date, input.startMin)).toISOString();
    const endAt = new Date(addisToUtc(input.date, input.startMin + input.service.durationMin)).toISOString();
    const c = input.contact;
    // One transaction (migration 0033's gojo_place_booking): the site's counter row is locked first,
    // then the block list, open requests per sender and phone, room in every cell and the day's
    // hold share are checked on what is committed now, and only then is anything taken.
    const row = rowsOf(
      await this.db.execute(sql`
        select r_code as code, r_id as id, r_row as row from gojo_place_booking(
          ${input.projectId}::uuid, ${input.tokenHash}, ${input.service.key}, ${JSON.stringify(input.service)}::jsonb, ${input.date}::date, ${input.startMin}::int,
          ${startAt}::timestamptz, ${endAt}::timestamptz, ${input.expiresAt.toISOString()}::timestamptz, ${from}::int, ${to}::int, ${input.people}::int,
          ${input.capacity}::int, ${input.heldCap}::int, ${input.sender}, ${input.phoneNorm}, ${input.maxOpen}::int,
          ${c.name}, ${c.phone}, ${c.note}, ${input.lang})`),
    )[0];
    const code = String(row?.code ?? "full");
    if (code !== "ok" || !row?.row) return { ok: false, reason: (["busy", "sender", "phone", "blocked"].includes(code) ? code : "full") as PlaceRefusal };
    // The new row, as JSON from the same call (column names as stored).
    const j = json(row.row) as Record<string, unknown>;
    return {
      ok: true,
      booking: toBooking({ id: j.id, projectId: j.project_id, seq: j.seq, status: j.status, service: j.service, day: j.day, startMin: j.start_min, startAt: j.start_at, endAt: j.end_at, people: j.people, name: j.customer_name, phone: j.customer_phone, note: j.note, lang: j.lang, cancelledBy: j.cancelled_by, createdAt: j.created_at, expiresAt: j.expires_at }),
    };
  }

  async byToken(projectId: string, seq: number, tokenHash: string) {
    const r = rowsOf(await this.db.execute(sql`select ${COLS} from bookings where project_id = ${projectId} and seq = ${seq} and token_hash = ${tokenHash} limit 1`))[0];
    return r ? toBooking(r) : null;
  }

  /**
   * One statement: the row is locked, its status checked against the action, changed and stamped,
   * the event written, and the day's load put right: a request leaving "requested" gives back its
   * hold share, and a cancelled or expired booking gives back its places.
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
      ),
      r as (
        update booking_load set
          cells = ${release ? shifted(sql`booking_load.cells`, sql`u."rFrom"`, sql`u."rTo"`, sql`-u."rPeople"`) : sql`booking_load.cells`},
          held_minutes = greatest(booking_load.held_minutes - case when u."fromStatus" = 'requested' then u."rPeople" * (u."rTo" - u."rFrom") * 5 else 0 end, 0)
        from u where booking_load.project_id = u."rProject" and booking_load.day = u."rDay"
      ),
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
    // A request whose hold has lapsed can't be confirmed, even before the hourly job marks it.
    const guard = action === "confirm" ? sql`(bookings.expires_at is null or bookings.expires_at > now())` : null;
    const r = await this.change(sql`${this.owned(ownerId, projectId)} and seq = ${seq}`, action, "owner", guard);
    return !r.ok && r.error === "too_late" ? { ok: false as const, error: "wrong_status" as const, status: "expired" as const } : r;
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
    const r = rowsOf(
      await this.db.execute(sql`
        select (exists (select 1 from bookings where ${this.owned(ownerId, projectId)})
          or exists (select 1 from booking_counters where ${this.owned(ownerId, projectId)} and refused > 0)) as any`),
    )[0];
    return r?.any === true || r?.any === "t";
  }

  async waiting(ownerId: string, projectId: string) {
    const r = rowsOf(await this.db.execute(sql`select count(*)::int as n from bookings where ${this.owned(ownerId, projectId)} and status in (${inList(NEEDS_OWNER)}) and start_at > now()`))[0];
    return Number(r?.n ?? 0);
  }

  async expire(now: Date, projectId?: string, limit = 500) {
    // Each lapsed request through the same statement as any other change, so its places and hold
    // share are given back exactly once.
    const due = rowsOf(
      await this.db.execute(sql`select id from bookings where status = 'requested' and expires_at <= ${now.toISOString()}::timestamptz${projectId ? sql` and project_id = ${projectId}` : sql``} order by expires_at limit ${limit}`),
    );
    let n = 0;
    for (const r of due) if ((await this.change(sql`id = ${String(r.id)}`, "expire", "system")).ok) n++;
    return n;
  }

  async cancelRequestsFromPhone(ownerId: string, projectId: string, phoneNorm: string) {
    const due = rowsOf(await this.db.execute(sql`select seq from bookings where ${this.owned(ownerId, projectId)} and status = 'requested' and phone_norm = ${phoneNorm} limit 200`));
    let n = 0;
    for (const r of due) if ((await this.act(ownerId, projectId, Number(r.seq), "cancel")).ok) n++;
    return n;
  }

  async blocked(ownerId: string, projectId: string) {
    const rows = rowsOf(await this.db.execute(sql`select phone_norm as p from booking_blocks where ${this.owned(ownerId, projectId)} order by created_at limit 200`));
    return rows.map((r) => String(r.p));
  }

  async setBlocked(ownerId: string, projectId: string, phoneNorm: string, on: boolean) {
    const rows = on
      ? rowsOf(
          await this.db.execute(sql`
            insert into booking_blocks (project_id, phone_norm)
            select id, ${phoneNorm} from projects where id = ${projectId} and owner_id = ${ownerId}
              and (select count(*) from booking_blocks where project_id = ${projectId}) < 200
            on conflict do nothing returning project_id`),
        )
      : rowsOf(await this.db.execute(sql`delete from booking_blocks where ${this.owned(ownerId, projectId)} and phone_norm = ${phoneNorm} returning project_id`));
    return rows.length > 0 || (on && (await this.blocked(ownerId, projectId)).includes(phoneNorm));
  }

  async countSince(projectId: string, since: Date) {
    const r = rowsOf(await this.db.execute(sql`select count(*)::int as n from bookings where project_id = ${projectId} and created_at >= ${since.toISOString()}::timestamptz and status <> 'expired' and cancelled_by is distinct from 'customer'`))[0];
    return Number(r?.n ?? 0);
  }

  async prune(beforeDay: string) {
    const rows = rowsOf(await this.db.execute(sql`delete from booking_load where day < ${beforeDay}::date returning project_id`));
    return rows.length;
  }

  async noteRefused(projectId: string, day: string) {
    await this.db.execute(sql`
      insert into booking_counters (project_id, last, refused_on, refused) values (${projectId}, 0, ${day}::date, 1)
      on conflict (project_id) do update set refused = case when booking_counters.refused_on = ${day}::date then booking_counters.refused + 1 else 1 end, refused_on = ${day}::date`);
  }

  async refusedOn(ownerId: string, projectId: string, day: string) {
    const r = rowsOf(await this.db.execute(sql`select refused from booking_counters where ${this.owned(ownerId, projectId)} and refused_on = ${day}::date`))[0];
    return Number(r?.refused ?? 0);
  }

  async anonymise(before: Date, limit = 1000) {
    const rows = rowsOf(
      await this.db.execute(sql`
        update bookings set customer_name = null, customer_phone = null, phone_norm = null, sender_hash = null, note = null, anonymised_at = now()
        where id in (select id from bookings where anonymised_at is null and start_at < ${before.toISOString()}::timestamptz order by start_at limit ${limit})
        returning id`),
    );
    return rows.length;
  }

  async digestSent(projectIds: string[], day: string) {
    if (!projectIds.length) return new Set<string>();
    const rows = rowsOf(await this.db.execute(sql`select project_id as p from booking_counters where project_id in (${sql.join(projectIds.map((p) => sql`${p}::uuid`), sql`, `)}) and digest_on = ${day}::date`));
    return new Set(rows.map((r) => String(r.p)));
  }

  async markDigest(projectId: string, day: string) {
    await this.db.execute(sql`insert into booking_counters (project_id, last, digest_on) values (${projectId}, 0, ${day}::date) on conflict (project_id) do update set digest_on = ${day}::date`);
  }

  async agenda(day: string, opts: { afterOwner?: string; owners?: number; perSite?: number } = {}): Promise<AgendaSite[]> {
    const owners = Math.min(Math.max(opts.owners ?? 50, 1), 200);
    const perSite = Math.min(Math.max(opts.perSite ?? 25, 1), 100);
    // A page of owners (keyset on owner id), then each of their sites' first bookings with counts.
    const rows = rowsOf(
      await this.db.execute(sql`
        with o as (
          select distinct p.owner_id from bookings b join projects p on p.id = b.project_id
          join telegram_links tl on tl.user_id = p.owner_id
          where b.day = ${day}::date and b.status in (${inList(HOLDING)})${opts.afterOwner ? sql` and p.owner_id > ${opts.afterOwner}` : sql``}
          order by p.owner_id limit ${owners}
        ),
        x as (
          select p.owner_id as "ownerId", p.name as "siteName", tl.chat_id as "chatId", tl.locale as "chatLocale", ${columns("b.")},
            row_number() over (partition by b.project_id order by b.start_at, b.seq) as rn,
            count(*) over (partition by b.project_id) as total,
            count(*) filter (where b.status = 'requested') over (partition by b.project_id) as waiting
          from bookings b join projects p on p.id = b.project_id join telegram_links tl on tl.user_id = p.owner_id
          where b.day = ${day}::date and b.status in (${inList(HOLDING)}) and p.owner_id in (select owner_id from o)
        )
        select * from x where rn <= ${perSite} order by "ownerId", "projectId", rn`),
    );
    const out: AgendaSite[] = [];
    for (const r of rows) {
      const last = out.at(-1);
      if (last && last.projectId === String(r.projectId)) last.bookings.push(toBooking(r));
      else
        out.push({
          ownerId: String(r.ownerId),
          projectId: String(r.projectId),
          bookings: [toBooking(r)],
          total: Number(r.total),
          waiting: Number(r.waiting),
          siteName: String(r.siteName ?? ""),
          chat: r.chatId ? { chatId: String(r.chatId), locale: r.chatLocale === "am" ? "am" : "en" } : null,
        });
    }
    return out;
  }
}
