import type { PublishOutcome } from "@/lib/publish/service";

/** How taking a review off the live site went: published again without it, couldn't be, or the site isn't live. */
export type TakeOffResult = "done" | "failed" | "not_live";

export interface TakeOffDeps {
  /** Whether the site is live now (published, not taken down). */
  isLive: (ownerId: string, projectId: string) => Promise<boolean>;
  /** Publishes the version that is live now again, no AI (lib/publish/service.ts republishLive: the project lock and every check). */
  republishLive: (ownerId: string, projectId: string) => Promise<PublishOutcome>;
  /** After a publish: the Data API forgets its cached copy of the site. */
  published?: (projectId: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

/** Another publish or an edit holds the project: wait this long, at most this many times. */
export const BUSY_WAIT_MS = 20_000;
export const TRIES = 3;

/**
 * An approved review the owner hides or deletes must leave the live site now, not at the next
 * publish: the live version (never an unpublished draft) is published again, which bakes the
 * reviews as they are now. Waits when another publish holds the project (that one may have read
 * the reviews before the change). Never fails the owner's action; the result says how it went.
 */
export async function takeOffSite(deps: TakeOffDeps, ownerId: string, projectId: string): Promise<TakeOffResult> {
  if (!(await deps.isLive(ownerId, projectId))) return "not_live";
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let i = 0; i < TRIES; i++) {
    const r = await deps.republishLive(ownerId, projectId).catch(() => ({ ok: false as const, error: "failed" as const }));
    if (r.ok) {
      deps.published?.(projectId);
      return "done";
    }
    if (r.error !== "busy") {
      console.warn("review take-off: republish refused", projectId, r.error);
      return "failed";
    }
    if (i < TRIES - 1) await sleep(BUSY_WAIT_MS);
  }
  return "failed";
}
