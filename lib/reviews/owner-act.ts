import { z } from "zod";
import { MAX_REPLY } from "@/templates/site/src/lib/reviews";
import { ownerReviewJson } from "./owner";
import { MARKUP_WORDS } from "./words";
import type { TakeOffStart } from "./republish";
import { REVIEW_ACTIONS } from "./status";
import type { ReviewStore } from "./types";

const body = z.union([
  z.object({ action: z.enum(REVIEW_ACTIONS) }).strict(),
  // An empty reply removes it.
  z.object({ reply: z.string().trim().max(MAX_REPLY) }).strict(),
]);

export interface OwnerActDeps {
  store: ReviewStore;
  /** The content checks owners' own words get (keywords, then the AI check when configured). */
  checkText: (texts: string[], ctx: { userId: string; projectId: string }) => Promise<{ ok: boolean }>;
  /** Publishes the live version again (no AI) so a review taken off is gone from the site now (lib/reviews/republish.ts). */
  takeOff?: (ownerId: string, projectId: string) => Promise<TakeOffStart>;
  /** The audit trail: every delete is recorded (deleting is for abuse; hiding is the usual way). */
  audit?: (e: { actorId: string; action: string; targetType: string; targetId: string; data?: Record<string, unknown> }) => Promise<void>;
}

/**
 * The owner's action on one review, scoped to their site: approve (after the content checks: the
 * words go on the site), hide, delete, or a short public reply (checked too). Hiding or deleting a
 * review that is on the live site publishes the live version again without it, and the answer says
 * how that went (`site`). Answers the review as the dashboard shows it.
 */
export async function ownerAct(deps: OwnerActDeps, ownerId: string, projectId: string, seq: number, raw: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = body.safeParse(raw);
  if (!parsed.success) return { status: 400, body: { error: "invalid" } };
  const current = await deps.store.get(ownerId, projectId, seq);
  if (!current || current.status === "deleted") return { status: 404, body: { error: "not_found" } };
  const ctx = { userId: ownerId, projectId };
  if ("reply" in parsed.data) {
    const reply = parsed.data.reply || null;
    if (reply && (MARKUP_WORDS.test(reply) || !(await deps.checkText([reply], ctx)).ok)) return { status: 422, body: { error: "content" } };
    const r = await deps.store.setReply(ownerId, projectId, seq, reply);
    return r.ok ? { status: 200, body: { review: ownerReviewJson(r.review) } } : { status: r.error === "not_found" ? 404 : 409, body: { error: r.error } };
  }
  const action = parsed.data.action;
  if (action === "approve" && !(await deps.checkText([current.name ?? "", current.text ?? "", current.reply ?? ""], ctx)).ok) return { status: 422, body: { error: "content" } };
  const r = await deps.store.act(ownerId, projectId, seq, action);
  if (!r.ok) return { status: r.error === "not_found" ? 404 : 409, body: { error: r.error, status: r.status ?? null } };
  if (action === "delete") await deps.audit?.({ actorId: ownerId, action: "review.deleted", targetType: "project", targetId: projectId, data: { number: current.number, rating: current.rating, was: current.status } }).catch(() => undefined);
  // An approved review hidden or deleted leaves the live site: the answer says it is on its way (or why not).
  const off = current.status === "approved" && action !== "approve" && deps.takeOff ? await deps.takeOff(ownerId, projectId) : undefined;
  const site = off ? { site: off.state, ...(off.since !== undefined ? { since: off.since } : {}), ...(off.where ? { where: off.where } : {}) } : {};
  return { status: 200, body: { review: ownerReviewJson(r.review), ...site } };
}
