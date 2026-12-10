"use client";

import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import { announcedStep, currentStep, stepLabels } from "./timeline-label";
import { isSlowStep, type Timeline } from "./timeline-state";

export type { Timeline, TimelineKey } from "./timeline-state";
export { nextTimeline, startTimeline, isSlowStep, SLOW_STEP_MS } from "./timeline-state";

/**
 * What the AI is doing right now, step by step, with a running clock. Only fixed step labels and
 * whitelisted section names: the model's own text (working notes such as colour checks) never shows.
 */
export function BuildTimeline({ t, timeline, leave }: { t: Messages["builder"]; timeline: Timeline; /** "You can close this page…" (with Telegram when the owner gets alerts there). */ leave?: string }) {
  const [now, setNow] = useState(() => timeline.startedAt);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const seconds = Math.max(0, Math.round((now - timeline.startedAt) / 1000));
  const label = stepLabels(t, timeline);
  // When the current step began (a new step, or a new round of the same step, starts the clock again).
  const stepId = `${timeline.steps.length}-${currentStep(timeline)}`;
  const [since, setSince] = useState({ id: stepId, at: timeline.startedAt });
  // Adjusted while rendering (React's pattern for state that follows a prop), at the clock's last tick.
  if (since.id !== stepId) setSince({ id: stepId, at: now });
  const slow = since.id === stepId && isSlowStep(now - since.at);
  // "You can close this page" only once a step runs long (quick changes stay quiet), then it stays.
  const [showLeave, setShowLeave] = useState(false);
  if (slow && leave && !showLeave) setShowLeave(true);
  // Screen readers hear only the step, once when it changes (not section names or streamed text),
  // and the reassurance (with the note) once when a step runs long.
  const announced = slow ? (leave ? `${t.tlSlow}${t.tlSentenceEnd} ${leave}` : t.tlSlow) : announcedStep(t, timeline);

  return (
    <div role="group" aria-label={t.tlTitle} className="msg-in relative flex w-full max-w-[90%] shrink-0 flex-col gap-3 self-start overflow-hidden rounded-2xl rounded-bl-sm border border-line bg-white px-4 pt-4 pb-3 shadow-sm">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 overflow-hidden bg-sunken">
        <span className="progress-slide block h-full w-1/3 rounded-full bg-ink" />
      </span>
      <div className="flex items-center justify-between gap-4">
        <p className="font-semibold">{t.tlTitle}</p>
        <span className="text-sm tabular-nums text-ink-muted" aria-hidden="true">{t.tlElapsed.replace("{s}", String(seconds))}</span>
      </div>
      <p role="status" className="sr-only">
        {announced}
      </p>
      <ol aria-live="off" className="flex flex-col gap-2">
        {timeline.steps.map((s, i) => (
          <li key={`${s.key}-${i}`} className="flex items-center gap-3">
            <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center rounded-full ${s.done ? "bg-ink text-white" : "bg-sunken text-ink"}`}>
              {s.done ? <Check className="size-4" /> : <Loader2 className="size-4 animate-spin" />}
            </span>
            <span className={s.done ? "text-ink-muted" : "font-medium text-ink"}>
              {label[s.key]}
              {s.key === "write" && timeline.edits > 1 && <span className="text-ink-muted"> · {t.tlEdits.replace("{n}", String(timeline.edits))}</span>}
              <span className="sr-only">{s.done ? ` (${t.tlDone})` : ` (${t.tlNow})`}</span>
            </span>
          </li>
        ))}
      </ol>
      {slow && (
        <p aria-hidden="true" className="text-sm text-ink-muted">
          {t.tlSlow}
        </p>
      )}
      {showLeave && (
        <p aria-hidden="true" className="border-t border-line pt-2 text-sm text-ink-muted">
          {leave}
        </p>
      )}
    </div>
  );
}

/** After this long on one step the card says the AI is still working, so it never looks frozen. */
