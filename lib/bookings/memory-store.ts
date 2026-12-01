import { randomUUID } from "node:crypto";
import { addisToUtc, fromMin } from "@/templates/site/src/lib/booking-time";
import { formatBookingNumber } from "./number";
import { DEFAULT_SETTINGS, type BookingService, type BookingSettings } from "./settings";
import { cellRange, emptyDay, peak, type DayLoad } from "./slots";
import { HOLDING, NEEDS_OWNER, nextBookingStatus, RELEASES, STAMP, type BookingAction, type BookingActor, type BookingStatus, type OwnerBookingAction } from "./status";
import type { AgendaSite, Booking, BookingChange, BookingEvent, BookingStore, PlaceBooking, PlaceResult } from "./types";

type Row = Booking & { tokenHash: string; events: BookingEvent[]; cellFrom: number; cellTo: number; phoneNorm: string | null; sender: string | null; holdUntil: Date };

/** Development and e2e stand-in, with the same rules as the database store. */
export class MemoryBookingStore implements BookingStore {
  private rows: Row[] = [];
  private counters = new Map<string, number>();
  private loads = new Map<string, DayLoad>();
  private setups = new Map<string, { settings: BookingSettings; services: BookingService[] }>();
  private blocks = new Map<string, string[]>();
  private refused = new Map<string, { day: string; n: number }>();
  constructor(
    private ownerOf: (projectId: string) => Promise<string | null>,
    private clock: () => number = Date.now,
  ) {}

  private async owns(ownerId: string, projectId: string) {
    return (await this.ownerOf(projectId)) === ownerId;
  }
  private copy(r: Row): Booking {
    const b: Partial<Row> = structuredClone(r);
    for (const k of ["tokenHash", "events", "cellFrom", "cellTo", "phoneNorm", "sender", "holdUntil"] as const) delete b[k];
    b.expiresAt = r.status === "requested" ? new Date(r.holdUntil) : null;
    return b as Booking;
  }
  private find(projectId: string, seq: number) {
    return this.rows.find((r) => r.projectId === projectId && r.seq === seq);
  }

  async getSetup(ownerId: string, projectId: string) {
    if (!(await this.owns(ownerId, projectId))) return null;
    return this.publicSetup(projectId);
  }
  async publicSetup(projectId: string) {
    const s = this.setups.get(projectId);
    return s ? { ...structuredClone(s), saved: true } : { settings: DEFAULT_SETTINGS, services: [], saved: false };
  }
  async saveSetup(ownerId: string, projectId: string, settings: BookingSettings, services: BookingService[]) {
    if (!(await this.owns(ownerId, projectId))) return false;
    this.setups.set(projectId, structuredClone({ settings, services }));
    return true;
  }

  async load(projectId: string, from: string, to: string) {
    const out = new Map<string, DayLoad>();
    for (const [k, v] of this.loads) {
      const at = k.lastIndexOf(":");
      const day = k.slice(at + 1);
      if (k.slice(0, at) === projectId && day >= from && day <= to) out.set(day, structuredClone(v));
    }
    return out;
  }

  async place(input: PlaceBooking): Promise<PlaceResult> {
    const p = input.projectId;
    if (this.blocks.get(p)?.includes(input.phoneNorm)) return { ok: false, reason: "blocked" };
    const open = this.rows.filter((r) => r.projectId === p && r.status === "requested");
    if (open.filter((r) => r.sender === input.sender).length >= input.maxOpen) return { ok: false, reason: "sender" };
    if (open.filter((r) => r.phoneNorm === input.phoneNorm).length >= input.maxOpen) return { ok: false, reason: "phone" };
    const { from, to } = cellRange(input.startMin, input.service.durationMin);
    const id = `${p}:${input.date}`;
    const load = this.loads.get(id) ?? { cells: emptyDay(), held: 0 };
    const need = input.people * (to - from) * 5;
    if (peak(load.cells, from, to) + input.people > input.capacity) return { ok: false, reason: "full" };
    if (load.held + need > input.heldCap) return { ok: false, reason: "busy" };
    for (let i = from; i < to; i++) load.cells[i]! += input.people;
    load.held += need;
    this.loads.set(id, load);
    const seq = (this.counters.get(p) ?? 0) + 1;
    this.counters.set(p, seq);
    const now = new Date(this.clock());
    const row: Row = {
      id: randomUUID(),
      projectId: p,
      seq,
      number: formatBookingNumber(seq),
      status: "requested",
      service: structuredClone(input.service),
      date: input.date,
      time: fromMin(input.startMin),
      endTime: fromMin(Math.min(input.startMin + input.service.durationMin, 1440)),
      startAt: new Date(addisToUtc(input.date, input.startMin)),
      endAt: new Date(addisToUtc(input.date, input.startMin + input.service.durationMin)),
      people: input.people,
      name: input.contact.name,
      phone: input.contact.phone,
      note: input.contact.note,
      lang: input.lang,
      cancelledBy: null,
      createdAt: now,
      confirmedAt: null,
      doneAt: null,
      noShowAt: null,
      cancelledAt: null,
      expiredAt: null,
      anonymisedAt: null,
      tokenHash: input.tokenHash,
      events: [{ at: now, actor: "customer", kind: "requested", from: null, to: "requested" }],
      cellFrom: from,
      cellTo: to,
      phoneNorm: input.phoneNorm,
      sender: input.sender,
      holdUntil: input.expiresAt,
      expiresAt: null,
    };
    this.rows.push(row);
    return { ok: true, booking: this.copy(row) };
  }

  async byToken(projectId: string, seq: number, tokenHash: string) {
    const r = this.find(projectId, seq);
    return r && r.tokenHash === tokenHash ? this.copy(r) : null;
  }

  private change(r: Row | undefined, action: BookingAction, actor: BookingActor, guard?: (r: Row) => boolean): BookingChange {
    if (!r) return { ok: false, error: "not_found" };
    const next = nextBookingStatus(r.status, action, actor);
    if (!next.ok) return next.error === "wrong_status" ? { ok: false, error: "wrong_status", status: r.status } : { ok: false, error: next.error };
    if (guard && !guard(r)) return { ok: false, error: "too_late", status: r.status };
    const now = new Date();
    const load = this.loads.get(`${r.projectId}:${r.date}`);
    if (load && r.status === "requested") load.held = Math.max(0, load.held - r.people * (r.cellTo - r.cellFrom) * 5);
    if (load && RELEASES.includes(next.to)) for (let i = r.cellFrom; i < r.cellTo; i++) load.cells[i] = Math.max(0, load.cells[i]! - r.people);
    r.events.push({ at: now, actor, kind: action, from: r.status, to: next.to });
    r.status = next.to;
    r[STAMP[next.to]] = now;
    if (next.to === "cancelled") r.cancelledBy = actor === "customer" ? "customer" : "owner";
    return { ok: true, booking: this.copy(r) };
  }

  async customerCancel(projectId: string, seq: number, tokenHash: string, cutoff: Date) {
    const r = this.find(projectId, seq);
    return this.change(r && r.tokenHash === tokenHash && !r.anonymisedAt ? r : undefined, "customer_cancel", "customer", (x) => x.startAt > cutoff);
  }

  async act(ownerId: string, projectId: string, seq: number, action: OwnerBookingAction) {
    if (!(await this.owns(ownerId, projectId))) return { ok: false as const, error: "not_found" as const };
    const r = this.find(projectId, seq);
    // A request whose hold has lapsed can't be confirmed, even before the hourly job marks it.
    if (r && action === "confirm" && r.status === "requested" && r.holdUntil.getTime() <= this.clock()) return { ok: false as const, error: "wrong_status" as const, status: "expired" as const };
    return this.change(r, action, "owner");
  }

  async list(ownerId: string, projectId: string, opts: { statuses?: readonly BookingStatus[]; from?: Date; to?: Date; newestFirst?: boolean; limit?: number } = {}) {
    if (!(await this.owns(ownerId, projectId))) return [];
    return this.rows
      .filter((r) => r.projectId === projectId && (!opts.statuses || opts.statuses.includes(r.status)) && (!opts.from || r.startAt >= opts.from) && (!opts.to || r.startAt < opts.to))
      .sort((a, b) => (opts.newestFirst ? -1 : 1) * (a.startAt.getTime() - b.startAt.getTime()) || a.seq - b.seq)
      .slice(0, opts.limit ?? 50)
      .map((r) => this.copy(r));
  }

  async get(ownerId: string, projectId: string, seq: number) {
    const r = (await this.owns(ownerId, projectId)) ? this.find(projectId, seq) : undefined;
    return r ? { booking: this.copy(r), events: structuredClone(r.events) } : null;
  }

  async findProjects(ownerId: string, seq: number) {
    const out: string[] = [];
    for (const r of this.rows) if (r.seq === seq && !out.includes(r.projectId) && (await this.owns(ownerId, r.projectId))) out.push(r.projectId);
    return out;
  }

  async hasAny(ownerId: string, projectId: string) {
    return (await this.owns(ownerId, projectId)) && (this.rows.some((r) => r.projectId === projectId) || (this.refused.get(projectId)?.n ?? 0) > 0);
  }

  async waiting(ownerId: string, projectId: string) {
    if (!(await this.owns(ownerId, projectId))) return 0;
    const now = Date.now();
    return this.rows.filter((r) => r.projectId === projectId && NEEDS_OWNER.includes(r.status) && r.startAt.getTime() > now).length;
  }

  async expire(now: Date, projectId?: string, limit = 500) {
    const due = this.rows.filter((r) => r.status === "requested" && r.holdUntil <= now && (!projectId || r.projectId === projectId)).slice(0, limit);
    for (const r of due) this.change(r, "expire", "system");
    return due.length;
  }

  async cancelRequestsFromPhone(ownerId: string, projectId: string, phoneNorm: string) {
    if (!(await this.owns(ownerId, projectId))) return 0;
    const due = this.rows.filter((r) => r.projectId === projectId && r.status === "requested" && r.phoneNorm === phoneNorm);
    for (const r of due) this.change(r, "cancel", "owner");
    return due.length;
  }

  async blocked(ownerId: string, projectId: string) {
    return (await this.owns(ownerId, projectId)) ? [...(this.blocks.get(projectId) ?? [])] : [];
  }

  async setBlocked(ownerId: string, projectId: string, phoneNorm: string, on: boolean) {
    if (!(await this.owns(ownerId, projectId))) return false;
    const list = (this.blocks.get(projectId) ?? []).filter((p) => p !== phoneNorm);
    if (on && list.length >= 200) return false;
    this.blocks.set(projectId, on ? [...list, phoneNorm] : list);
    return true;
  }

  async countSince(projectId: string, since: Date) {
    return this.rows.filter((r) => r.projectId === projectId && r.createdAt >= since && r.status !== "expired" && r.cancelledBy !== "customer").length;
  }

  async prune(beforeDay: string) {
    let n = 0;
    for (const k of [...this.loads.keys()]) if (k.slice(k.lastIndexOf(":") + 1) < beforeDay) {
        this.loads.delete(k);
        n++;
      }
    return n;
  }

  async noteRefused(projectId: string, day: string) {
    const r = this.refused.get(projectId);
    this.refused.set(projectId, r?.day === day ? { day, n: r.n + 1 } : { day, n: 1 });
  }

  async refusedOn(ownerId: string, projectId: string, day: string) {
    const r = this.refused.get(projectId);
    return (await this.owns(ownerId, projectId)) && r?.day === day ? r.n : 0;
  }

  async anonymise(before: Date, limit = 1000) {
    const due = this.rows.filter((r) => !r.anonymisedAt && r.startAt < before).slice(0, limit);
    for (const r of due) Object.assign(r, { name: null, phone: null, note: null, phoneNorm: null, sender: null, anonymisedAt: new Date() });
    return due.length;
  }

  private digests = new Map<string, string>();
  async digestSent(projectIds: string[], day: string) {
    return new Set(projectIds.filter((p) => this.digests.get(p) === day));
  }
  async markDigest(projectId: string, day: string) {
    this.digests.set(projectId, day);
  }

  async agenda(day: string, opts: { afterOwner?: string; owners?: number; perSite?: number } = {}): Promise<AgendaSite[]> {
    const sites = new Map<string, AgendaSite>();
    for (const r of [...this.rows].sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.seq - b.seq)) {
      if (r.date !== day || !HOLDING.includes(r.status)) continue;
      const ownerId = await this.ownerOf(r.projectId);
      if (!ownerId || (opts.afterOwner && ownerId <= opts.afterOwner)) continue;
      const s = sites.get(r.projectId) ?? { ownerId, projectId: r.projectId, bookings: [], total: 0, waiting: 0 };
      s.total++;
      if (r.status === "requested") s.waiting++;
      if (s.bookings.length < (opts.perSite ?? 25)) s.bookings.push(this.copy(r));
      sites.set(r.projectId, s);
    }
    const owners = [...new Set([...sites.values()].map((s) => s.ownerId))].sort().slice(0, opts.owners ?? 50);
    return [...sites.values()].filter((s) => owners.includes(s.ownerId)).sort((a, b) => (a.ownerId < b.ownerId ? -1 : a.ownerId > b.ownerId ? 1 : 0));
  }

  /** Tests: move a booking's start. */
  age(id: string, startAt: Date) {
    const r = this.rows.find((x) => x.id === id);
    if (r) r.startAt = startAt;
  }
}
