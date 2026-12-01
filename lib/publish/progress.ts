/**
 * What a publish is doing right now, for the owner's progress line, and how long each part took
 * (one log line per publish, so publish times can be read from the server's logs).
 * Stages come from the real work, in this order; nothing is timed or guessed on the client.
 */
export const PUBLISH_STAGES = ["preparing", "building", "checking", "going_live"] as const;
export type PublishStage = (typeof PUBLISH_STAGES)[number];

export type OnStage = (stage: PublishStage) => void;

export function publishProgress(onStage?: OnStage, now: () => number = () => Date.now()) {
  const started = now();
  const spent: Partial<Record<PublishStage, number>> = {};
  let current: PublishStage | null = null;
  let since = started;
  const close = () => {
    if (current) spent[current] = (spent[current] ?? 0) + now() - since;
  };
  return {
    stage(next: PublishStage) {
      close();
      current = next;
      since = now();
      try {
        onStage?.(next);
      } catch {
        // A listener that went away never stops a publish.
      }
    },
    /** Milliseconds per stage and in total. */
    timings(): Partial<Record<PublishStage, number>> & { total: number } {
      close();
      current = null;
      return { ...spent, total: now() - started };
    },
  };
}
