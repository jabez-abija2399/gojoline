import { publishMeta } from "./meta";
import type { Lang } from "./types";

/*
 * Locked: sends a customer's review to Gojoline (loaded with the review form, never with the page).
 * The owner approves it there; it appears on the site after their next publish.
 */

export interface ReviewRequest {
  name: string;
  initialsOnly: boolean;
  rating?: number;
  text: string;
  contact?: string;
  lang: Lang;
  /** The hidden trap field (people never fill it) and how long the form was open. */
  _hp: string;
  _ms: number;
}

export type ReviewResult =
  | { ok: true }
  | { ok: false; kind: "preview" | "already" | "full" | "too_many" | "content" | "links" | "numbers" | "invalid" | "down"; field?: string };

/** The review API of this site, or null (live preview, template demos). */
export function reviewApi(): string | null {
  return publishMeta.dataApiUrl && publishMeta.siteId && publishMeta.siteKey ? `${publishMeta.dataApiUrl}/api/public/sites/${publishMeta.siteId}/reviews` : null;
}

export async function sendReview(body: ReviewRequest): Promise<ReviewResult> {
  const api = reviewApi();
  if (!api) return { ok: false, kind: "preview" };
  try {
    const res = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json", "X-Site-Key": publishMeta.siteKey! }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => ({}))) as { error?: string; field?: string };
    if (data.error === "already_pending") return { ok: false, kind: "already" };
    if (data.error === "full") return { ok: false, kind: "full" };
    if (res.status === 429) return { ok: false, kind: "too_many" };
    if (data.error === "content") return { ok: false, kind: "content" };
    if (data.error === "links") return { ok: false, kind: "links" };
    if (data.error === "numbers") return { ok: false, kind: "numbers" };
    if (data.error === "invalid") return { ok: false, kind: "invalid", field: data.field };
    return { ok: false, kind: "down" };
  } catch {
    return { ok: false, kind: "down" };
  }
}
