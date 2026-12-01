import { randomUUID } from "node:crypto";
import { addisToUtc, fromMin } from "@/templates/site/src/lib/booking-time";
import { formatBookingNumber } from "./number";
import { DEFAULT_SETTINGS, type BookingService, type BookingSettings } from "./settings";
import { cellRange, emptyDay, peak } from "./slots";
import { HOLDING, NEEDS_OWNER, nextBookingStatus, RELEASES, STAMP, type BookingAction, type BookingActor, type BookingStatus, type OwnerBookingAction } from "./status";
import type { AgendaRow, Booking, BookingChange, BookingEvent, BookingStore, PlaceBooking } from "./types";

type Row = Booking & { tokenHash: string; events: BookingEvent[]; cellFrom: number; cellTo: number };

/** Development and e2e stand-in, with the same rules as the database store. */
export class MemoryBookingStore implements BookingStore {
  private rows: Row[] = [];
  private counters = new Map<string, number>();
  private loads = new Map<string, number[]>();
  private setups = new Map<string, { settings: BookingSettings; services: BookingService[] }>();
  constructor(private ownerOf: (projectId: string) => Promise<string | null>) {}

  private async owns(ownerId: string, projectId: string) {
    return (await this.ownerOf(projectId)) === ownerId;
  }
  private copy(r: Row): Booking {
    const b: Partial<Row> = structuredClone(r);
    delete b.tokenHash;
    delete b.events;
    delete b.cellFrom;
    delete b.cellTo;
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
    const out = new Map<string, number[]>();
    for (const [k, v] of this.loads) {
      const [p, day] = [k.slice(0, k.lastIndexOf(":")), k.slice(k.lastIndexOf(":") + 1)];
      if (p === projectId && day >= from && day <= to) out.set(day, [...v]);
    }
    return out;
  }

  async place(input: PlaceBooking) {
    const { from, to } = cellRange(input.startMin, input.service.durationMin);
    const id = `${input.projectId}:${input.date}`;
    const cells = this.loads.get(id) ?? emptyDay();
    if (peak(cells, from, to) + input.people > input.capacity) return null;
    for (let i = from; i < to; i++) cells[i]! += input.people;
    this.loads.set(id, cells);
    const seq = (this.counters.get(input.projectId) ?? 0) + 1;
    this.counters.set(input.projectId, seq);
    const now = new Date();
    const row: Row = {
      id: randomUUID(),
      projectId: input.projectId,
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
    };
    this.rows.push(row);
    return this.copy(row);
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
    r.events.push({ at: now, actor, kind: action, from: r.status, to: next.to });
    r.status = next.to;
    r[STAMP[next.to]] = now;
    if (next.to === "cancelled") r.cancelledBy = actor === "customer" ? "customer" : "owner";
    if (RELEASES.includes(next.to)) {
      const cells = this.loads.get(`${r.projectId}:${r.date}`);
      if (cells) for (let i = r.cellFrom; i < r.cellTo; i++) cells[i] = Math.max(0, cells[i]! - r.people);
    }
    return { ok: true, booking: this.copy(r) };
  }

  async customerCancel(projectId: string, seq: number, tokenHash: string, cutoff: Date) {
    const r = this.find(projectId, seq);
    return this.change(r && r.tokenHash === tokenHash && !r.anonymisedAt ? r : undefined, "customer_cancel", "customer", (x) => x.startAt > cutoff);
  }

  async act(ownerId: string, projectId: string, seq: number, action: OwnerBookingAction) {
    if (!(await this.owns(ownerId, projectId))) return { ok: false as const, error: "not_found" as const };
    return this.change(this.find(projectId, seq), action, "owner");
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
    return (await this.owns(ownerId, projectId)) && this.rows.some((r) => r.projectId === projectId);
  }

  async waiting(ownerId: string, projectId: string) {
    if (!(await this.owns(ownerId, projectId))) return 0;
    const now = Date.now();
    return this.rows.filter((r) => r.projectId === projectId && NEEDS_OWNER.includes(r.status) && r.startAt.getTime() > now).length;
  }

  async expire(now: Date, projectId?: string, limit = 1000) {
    const due = this.rows.filter((r) => r.status === "requested" && r.startAt < now && (!projectId || r.projectId === projectId)).slice(0, limit);
    for (const r of due) {
      r.events.push({ at: new Date(), actor: "system", kind: "expire", from: "requested", to: "expired" });
      r.status = "expired";
      r.expiredAt = new Date();
    }
    return due.length;
  }

  async anonymise(before: Date, limit = 1000) {
    const due = this.rows.filter((r) => !r.anonymisedAt && r.startAt < before).slice(0, limit);
    for (const r of due) Object.assign(r, { name: null, phone: null, note: null, anonymisedAt: new Date() });
    return due.length;
  }

  async agenda(day: string): Promise<AgendaRow[]> {
    const out: AgendaRow[] = [];
    for (const r of [...this.rows].sort((a, b) => a.startAt.getTime() - b.startAt.getTime())) {
      if (r.date !== day || !HOLDING.includes(r.status)) continue;
      const ownerId = await this.ownerOf(r.projectId);
      if (ownerId) out.push({ ownerId, projectId: r.projectId, booking: this.copy(r) });
    }
    return out;
  }

  /** Tests: move a booking's creation back. */
  age(id: string, startAt: Date) {
    const r = this.rows.find((x) => x.id === id);
    if (r) r.startAt = startAt;
  }
}
