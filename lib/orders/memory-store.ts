import { randomUUID } from "node:crypto";
import { formatOrderNumber } from "./number";
import { nextStatus, NEEDS_OWNER, STAMP, type OrderAction, type OrderActor } from "./status";
import { MAX_CLAIMS, normRef, type ActOptions, type ChangeResult, type Order, type OrderEvent, type OrderStore, type PayMethod, type PlaceOrder } from "./types";

type Row = Order & { tokenHash: string; events: OrderEvent[] };

/** Development and e2e stand-in, with the same rules as the database store. */
export class MemoryOrderStore implements OrderStore {
  private rows: Row[] = [];
  private counters = new Map<string, number>();
  private blocked = new Map<string, { day: string; n: number }>();
  constructor(private ownerOf: (projectId: string) => Promise<string | null>) {}

  private copy(r: Row): Order {
    const order: Partial<Row> = structuredClone(r);
    delete order.tokenHash;
    delete order.events;
    return order as Order;
  }
  private async owns(ownerId: string, projectId: string) {
    return (await this.ownerOf(projectId)) === ownerId;
  }
  private find(projectId: string, seq: number) {
    return this.rows.find((r) => r.projectId === projectId && r.seq === seq);
  }

  async place(input: PlaceOrder) {
    const seq = (this.counters.get(input.projectId) ?? 0) + 1;
    this.counters.set(input.projectId, seq);
    const now = new Date();
    const row: Row = {
      id: randomUUID(),
      projectId: input.projectId,
      seq,
      number: formatOrderNumber(seq),
      status: "placed",
      lines: structuredClone(input.lines),
      currency: input.currency,
      totalMinor: input.totalMinor,
      lang: input.lang,
      method: input.contact.method,
      name: input.contact.name,
      phone: input.contact.phone,
      address: input.contact.address,
      note: input.contact.note,
      txRef: null,
      txMethod: null,
      createdAt: now,
      claimedAt: null,
      confirmedAt: null,
      paidAt: null,
      readyAt: null,
      deliveredAt: null,
      cancelledAt: null,
      anonymisedAt: null,
      tokenHash: input.tokenHash,
      events: [{ at: now, actor: "customer", kind: "placed", from: null, to: "placed" }],
    };
    this.rows.push(row);
    return this.copy(row);
  }

  async byToken(projectId: string, seq: number, tokenHash: string) {
    const r = this.find(projectId, seq);
    return r && r.tokenHash === tokenHash ? this.copy(r) : null;
  }

  private change(r: Row | undefined, action: OrderAction, actor: OrderActor, extra?: (r: Row) => void, ref?: string, opts: ActOptions = {}): ChangeResult {
    if (!r) return { ok: false, error: "not_found" };
    const next = nextStatus(r.status, action, actor);
    if (!next.ok) return next.error === "wrong_status" ? { ok: false, error: next.error, status: r.status } : { ok: false, error: next.error };
    if (action === "claim" && r.events.filter((e) => e.kind === "claim").length >= MAX_CLAIMS) return { ok: false, error: "too_many_claims", status: r.status };
    if (action === "confirm" && opts.seenRef !== undefined && r.txRef !== opts.seenRef) return { ok: false, error: "ref_changed", status: r.status };
    if (action === "confirm" && !opts.reusedOk && r.txRef) {
      const usedOn = this.rows.filter((x) => x.projectId === r.projectId && x.seq !== r.seq && x.txRef && normRef(x.txRef) === normRef(r.txRef!)).map((x) => x.number);
      if (usedOn.length) return { ok: false, error: "ref_reused", usedOn, status: r.status };
    }
    const now = new Date();
    r.events.push({ at: now, actor, kind: action, from: r.status, to: next.to, ...(ref ? { ref } : {}) });
    r.status = next.to;
    r[STAMP[next.to]] = now;
    extra?.(r);
    return { ok: true, order: this.copy(r) };
  }

  async claim(projectId: string, seq: number, tokenHash: string, ref: string, method: PayMethod) {
    const r = this.find(projectId, seq);
    // An anonymised order can't take a claim (it would store a reference again).
    return this.change(r && r.tokenHash === tokenHash && !r.anonymisedAt ? r : undefined, "claim", "customer", (x) => {
      x.txRef = ref;
      x.txMethod = method;
    }, ref);
  }

  async refUsedOn(projectId: string, ref: string, exceptSeq: number) {
    return this.rows.filter((r) => r.projectId === projectId && r.seq !== exceptSeq && r.txRef !== null && normRef(r.txRef) === normRef(ref)).map((r) => r.number);
  }

  async reusedRefs(ownerId: string, projectId: string) {
    const out = new Map<string, string[]>();
    if (!(await this.owns(ownerId, projectId))) return out;
    for (const r of this.rows) if (r.projectId === projectId && r.txRef) out.set(normRef(r.txRef), [...(out.get(normRef(r.txRef)) ?? []), r.number]);
    for (const [k, v] of out) if (v.length < 2) out.delete(k);
    return out;
  }

  async noteBlocked(projectId: string, day: string) {
    const b = this.blocked.get(projectId);
    this.blocked.set(projectId, b?.day === day ? { day, n: b.n + 1 } : { day, n: 1 });
  }

  async blockedOn(ownerId: string, projectId: string, day: string) {
    const b = this.blocked.get(projectId);
    return (await this.owns(ownerId, projectId)) && b?.day === day ? b.n : 0;
  }

  async list(ownerId: string, projectId: string, opts: { statuses?: readonly string[]; limit?: number } = {}) {
    if (!(await this.owns(ownerId, projectId))) return [];
    return this.rows
      .filter((r) => r.projectId === projectId && (!opts.statuses || opts.statuses.includes(r.status)))
      .sort((a, b) => b.seq - a.seq)
      .slice(0, opts.limit ?? 50)
      .map((r) => this.copy(r));
  }

  async get(ownerId: string, projectId: string, seq: number) {
    const r = (await this.owns(ownerId, projectId)) ? this.find(projectId, seq) : undefined;
    return r ? { order: this.copy(r), events: structuredClone(r.events) } : null;
  }

  async act(ownerId: string, projectId: string, seq: number, action: OrderAction, opts: ActOptions = {}) {
    if (!(await this.owns(ownerId, projectId))) return { ok: false as const, error: "not_found" as const };
    return this.change(this.find(projectId, seq), action, "owner", undefined, undefined, opts);
  }

  async findProjects(ownerId: string, seq: number) {
    const out: string[] = [];
    for (const r of this.rows) if (r.seq === seq && !out.includes(r.projectId) && (await this.owns(ownerId, r.projectId))) out.push(r.projectId);
    return out;
  }

  async hasAny(ownerId: string, projectId: string, day: string) {
    if (!(await this.owns(ownerId, projectId))) return false;
    return this.rows.some((r) => r.projectId === projectId) || (this.blocked.get(projectId)?.day === day && (this.blocked.get(projectId)?.n ?? 0) > 0);
  }

  async waiting(ownerId: string, projectId: string) {
    if (!(await this.owns(ownerId, projectId))) return 0;
    return this.rows.filter((r) => r.projectId === projectId && NEEDS_OWNER.includes(r.status)).length;
  }

  async anonymise(before: Date, limit = 1000) {
    const due = this.rows.filter((r) => !r.anonymisedAt && r.createdAt < before).slice(0, limit);
    for (const r of due) {
      Object.assign(r, { name: null, phone: null, address: null, note: null, txRef: null, anonymisedAt: new Date() });
      for (const e of r.events) if (e.ref) e.ref = null;
    }
    return due.length;
  }

  /** Tests: move an order back in time. */
  age(id: string, createdAt: Date) {
    const r = this.rows.find((x) => x.id === id);
    if (r) r.createdAt = createdAt;
  }
}
