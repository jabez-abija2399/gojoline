import type { Lock } from "@/lib/lock";
import type { PublishOutcome } from "@/lib/publish/service";
import type { RateLimiter } from "@/lib/rate-limit";
import { firstAnchorClash } from "@/templates/site/src/lib/anchors";

/** How a take-off went, once it has run. */
export type TakeOffResult = "done" | "failed";

/**
 * What the owner is told at once: the live site is being published again without the review
 * (`removing`), a take-off already waiting or running will cover it (`queued`), or why not.
 */
export type TakeOffState = "removing" | "queued" | "not_live" | "unverified" | "limited" | "anchors";

export interface TakeOffStart {
  state: TakeOffState;
  /** When the live site was last published (the dashboard watches for a newer one). */
  since?: string | null;
  /** For `anchors`: the page and the name two sections share. */
  where?: { page: string; section: string };
  /** For `removing`: how this run went (the bot says so afterwards). */
  done?: Promise<TakeOffResult>;
}

export interface TakeOffDeps {
  /** The same rule as a manual publish: a verified owner. */
  isVerified: (ownerId: string) => Promise<boolean>;
  /** The live site (published, not taken down): when it was published and its site.json, or null. */
  live: (ownerId: string, projectId: string) => Promise<{ publishedAt: string | null; siteJson?: string } | null>;
  /** Publishes the version that is live now again, no AI (lib/publish/service.ts republishLive: the project lock and every check). */
  republishLive: (ownerId: string, projectId: string) => Promise<PublishOutcome>;
  lock: Lock;
  limiter: RateLimiter;
  /** Runs work after the answer (next/server `after` in a request; at once where the caller already runs in the background). */
  schedule: (task: () => Promise<void>) => void;
  /** Problems go to error tracking (Sentry). */
  report: (message: string, context: Record<string, unknown>) => void;
  /** After a publish: the Data API forgets its cached copy of the site. */
  published?: (projectId: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

/** Take-offs an owner may start in an hour (each is a full publish; also counted against the publish route's 20). */
export const TAKE_OFFS_PER_HOUR = 10;
export const PUBLISH_PER_HOUR = 20;
/** Another publish or an edit holds the project: wait this long before running again, at most this many times. */
export const BUSY_WAIT_MS = 20_000;
export const MAX_RUNS = 6;
const TTL = 15 * 60_000;
const runKey = (projectId: string) => `takeoff-run:${projectId}`;
const waitKey = (projectId: string) => `takeoff-waiting:${projectId}`;

/**
 * An approved review the owner hides or deletes must leave the live site now, not at the next
 * publish. Answers at once; the live version (never an unpublished draft) is published again in
 * the background, which bakes the reviews as they are now. Coalesced per site: a "waiting" mark
 * says another run is due, and one runner at a time runs until no mark is left, so approve→hide
 * loops cost one publish, not one each. A run that finds the project busy (another publish, an
 * edit) marks itself waiting and runs again after it.
 */
export async function requestTakeOff(deps: TakeOffDeps, ownerId: string, projectId: string): Promise<TakeOffStart> {
  if (!(await deps.isVerified(ownerId))) return { state: "unverified" };
  const live = await deps.live(ownerId, projectId);
  if (!live) return { state: "not_live" };
  const clash = firstAnchorClash(live.siteJson);
  if (clash) return { state: "anchors", where: { page: clash.page, section: clash.id } };
  const since = live.publishedAt;

  // Already waiting: the run that is due covers this change too (nothing spent).
  const mark = await deps.lock.acquire(waitKey(projectId), TTL);
  if (!mark) return { state: "queued", since };
  const own = await deps.limiter.hit(`takeoff:o:${ownerId}`, TAKE_OFFS_PER_HOUR, 3_600_000);
  const publish = own.allowed ? await deps.limiter.hit(`publish:o:${ownerId}`, PUBLISH_PER_HOUR, 3_600_000) : own;
  if (!own.allowed || !publish.allowed) {
    await deps.lock.release(waitKey(projectId), mark);
    return { state: "limited", since };
  }
  // A runner is at work: it takes the mark and runs once more.
  const runner = await deps.lock.acquire(runKey(projectId), TTL);
  if (!runner) return { state: "queued", since };
  // The run starts after the answer.
  let finished!: (r: TakeOffResult) => void;
  const done = new Promise<TakeOffResult>((r) => (finished = r));
  deps.schedule(async () => finished(await runUntilClear(deps, ownerId, projectId, runner).catch(() => "failed" as const)));
  return { state: "removing", since, done };
}

async function runUntilClear(deps: TakeOffDeps, ownerId: string, projectId: string, firstToken: string): Promise<TakeOffResult> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let token: string | null = firstToken;
  let result: TakeOffResult = "done";
  let runs = 0;
  try {
    while (token) {
      while (await deps.lock.take(waitKey(projectId))) {
        if (++runs > MAX_RUNS) {
          deps.report("review take-off: the project stayed busy", { projectId, runs });
          return (result = "failed");
        }
        const r = await deps.republishLive(ownerId, projectId).catch((e: unknown) => ({ ok: false as const, error: "failed" as const, thrown: String(e) }));
        if (r.ok) {
          result = "done";
          deps.published?.(projectId);
        } else if (r.error === "busy") {
          // Someone else holds the project (their publish may have read the reviews before the change): run again after it.
          await deps.lock.acquire(waitKey(projectId), TTL);
          await sleep(BUSY_WAIT_MS);
        } else {
          result = "failed";
          deps.report(`review take-off: republish refused (${r.error})`, { projectId, error: r.error });
        }
      }
      await deps.lock.release(runKey(projectId), token);
      token = null;
      // A mark set between the last check and the release: run again if no one else picked it up.
      const probe = await deps.lock.acquire(waitKey(projectId), TTL);
      if (probe) await deps.lock.release(waitKey(projectId), probe);
      else token = await deps.lock.acquire(runKey(projectId), TTL);
    }
    return result;
  } finally {
    if (token) await deps.lock.release(runKey(projectId), token);
  }
}
