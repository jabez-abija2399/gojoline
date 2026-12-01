import { randomUUID } from "node:crypto";
import { formatReviewNumber, nextReviewStatus, type ReviewAction, type ReviewStatus } from "./status";
import type { ActResult, Review, ReviewStore, SubmitReview } from "./types";

type Row = Review & { senderHash: string | null; senderDay: string };

/** Development and e2e stand-in, with the same rules as the database store. */
export class MemoryReviewStore implements ReviewStore {
  private rows: Row[] = [];
  private counters = new Map<string, number>();
  constructor(
    private ownerOf: (projectId: string) => Promise<string | null>,
    private now: () => number = Date.now,
  ) {}

  private copy(r: Row): Review {
    const out: Partial<Row> = { ...r };
    delete out.senderHash;
    delete out.senderDay;
    return out as Review;
  }
  private async owns(ownerId: string, projectId: string) {
    return (await this.ownerOf(projectId)) === ownerId;
  }
  private async find(ownerId: string, projectId: string, seq: number) {
    return (await this.owns(ownerId, projectId)) ? this.rows.find((r) => r.projectId === projectId && r.seq === seq) : undefined;
  }

  async submit(input: SubmitReview) {
    const seq = (this.counters.get(input.projectId) ?? 0) + 1;
    this.counters.set(input.projectId, seq);
    if (this.rows.some((r) => r.projectId === input.projectId && r.status === "pending" && r.senderHash === input.senderHash && r.senderDay === input.senderDay)) return { ok: false as const, reason: "pending" as const };
    const row: Row = {
      id: randomUUID(),
      projectId: input.projectId,
      seq,
      number: formatReviewNumber(seq),
      status: "pending",
      name: input.name,
      initialsOnly: input.initialsOnly,
      rating: input.rating,
      text: input.text,
      lang: input.lang,
      contact: input.contact,
      reply: null,
      createdAt: new Date(this.now()),
      approvedAt: null,
      repliedAt: null,
      anonymisedAt: null,
      senderHash: input.senderHash,
      senderDay: input.senderDay,
    };
    this.rows.push(row);
    return { ok: true as const, review: this.copy(row) };
  }

  async senderCheck(projectId: string, senderHash: string, senderDay: string, cap: number) {
    const waiting = this.rows.filter((r) => r.projectId === projectId && r.status === "pending");
    return { pendingToday: waiting.some((r) => r.senderHash === senderHash && r.senderDay === senderDay), waiting: Math.min(waiting.length, Math.max(1, cap)) };
  }

  async list(ownerId: string, projectId: string, opts: { statuses?: readonly ReviewStatus[]; limit?: number; offset?: number } = {}) {
    const from = Math.max(Math.floor(opts.offset ?? 0), 0);
    if (!(await this.owns(ownerId, projectId))) return [];
    return this.rows
      .filter((r) => r.projectId === projectId && (opts.statuses?.length ? opts.statuses.includes(r.status) : r.status !== "deleted"))
      .sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || b.seq - a.seq)
      .slice(from, from + Math.min(Math.max(opts.limit ?? 50, 1), 200))
      .map((r) => this.copy(r));
  }

  async get(ownerId: string, projectId: string, seq: number) {
    const r = await this.find(ownerId, projectId, seq);
    return r ? this.copy(r) : null;
  }

  async act(ownerId: string, projectId: string, seq: number, action: ReviewAction): Promise<ActResult> {
    const r = await this.find(ownerId, projectId, seq);
    if (!r) return { ok: false, error: "not_found" };
    const next = nextReviewStatus(r.status, action);
    if (!next.ok) return { ok: false, error: "wrong_status", status: r.status };
    r.status = next.to;
    if (action === "approve") r.approvedAt = new Date(this.now());
    if (action === "delete") Object.assign(r, { name: null, text: null, contact: null, reply: null, repliedAt: null });
    return { ok: true, review: this.copy(r) };
  }

  async setReply(ownerId: string, projectId: string, seq: number, reply: string | null): Promise<ActResult> {
    const r = await this.find(ownerId, projectId, seq);
    if (!r) return { ok: false, error: "not_found" };
    if (r.status === "deleted") return { ok: false, error: "wrong_status", status: r.status };
    r.reply = reply;
    r.repliedAt = reply ? new Date(this.now()) : null;
    return { ok: true, review: this.copy(r) };
  }

  async findProjects(ownerId: string, seq: number) {
    const out: string[] = [];
    for (const r of this.rows) if (r.seq === seq && r.status !== "deleted" && !out.includes(r.projectId) && (await this.owns(ownerId, r.projectId))) out.push(r.projectId);
    return out;
  }

  async pending(ownerId: string, projectId: string) {
    if (!(await this.owns(ownerId, projectId))) return 0;
    return this.rows.filter((r) => r.projectId === projectId && r.status === "pending").length;
  }

  async approved(ownerId: string, projectId: string, limit: number) {
    const mine = (await this.owns(ownerId, projectId)) ? this.rows.filter((r) => r.projectId === projectId) : [];
    const all = mine.filter((r) => r.status === "approved");
    const newest = [...all].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.seq - a.seq);
    // The average counts hidden reviews' ratings too, so hiding a bad review never lifts it.
    const ratings = mine.flatMap((r) => ((r.status === "approved" || r.status === "hidden") && r.rating ? [r.rating] : []));
    return {
      items: newest.slice(0, Math.max(0, limit)).map((r) => ({ name: r.name, initialsOnly: r.initialsOnly, rating: r.rating, text: r.text, lang: r.lang, reply: r.reply, createdAt: r.createdAt })),
      count: all.length,
      rated: ratings.length,
      mean: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
    };
  }

  async anonymise(before: Date, limit = 1000) {
    const due = this.rows.filter((r) => !r.anonymisedAt && r.createdAt < before).slice(0, limit);
    for (const r of due) Object.assign(r, { contact: null, senderHash: null, anonymisedAt: new Date(this.now()) });
    return due.length;
  }

  /** Tests: move a review back in time. */
  age(seq: number, projectId: string, createdAt: Date) {
    const r = this.rows.find((x) => x.projectId === projectId && x.seq === seq);
    if (r) r.createdAt = createdAt;
  }
}
