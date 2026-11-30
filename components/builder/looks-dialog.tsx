"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, Loader2, X } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/config";
import { LOOK_IDS, LOOKS, type LookId } from "@/lib/template/look-ids";

type T = Messages["builder"];
export type LookApplied = { name: string; ownColours: boolean; keepColours: boolean };

/**
 * Every look in a grid of real thumbnails (the starter each comes from). One tap applies it:
 * no AI and no changes used, saved as a new version so Undo brings the old look back.
 */
export function LooksDialog({ t, locale, projectId, open, onClose, onApplied }: { t: T; locale: Locale; projectId: string; open: boolean; onClose: () => void; onApplied: (data: { versions: unknown; version: { number: number } }, info: LookApplied) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [current, setCurrent] = useState<LookId | null>(null);
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState<LookId | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setError(null);
      d.showModal();
      fetch(`/api/projects/${projectId}/look`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { look?: LookId } | null) => setCurrent(data?.look ?? null))
        .catch(() => undefined);
    }
    if (!open && d.open) d.close();
  }, [open, projectId]);

  async function apply(look: LookId) {
    if (busy) return;
    setBusy(look);
    setError(null);
    const res = await fetch(`/api/projects/${projectId}/look`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ look, keepColours: keep }) }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      setError(res?.status === 409 ? t.lookBusy : t.lookFailed);
      return;
    }
    const data = (await res.json()) as { versions: unknown; version: { number: number }; ownColours: boolean };
    setCurrent(look);
    onApplied(data, { name: t.lookNames[look], ownColours: data.ownColours, keepColours: keep });
    onClose();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="looks-title"
      aria-describedby="looks-intro"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto max-h-[92dvh] w-[min(96vw,44rem)] overflow-y-auto rounded-2xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-scrim open:animate-[pop-in_0.2s_ease-out]"
    >
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="looks-title" className="text-lg font-semibold">
              {t.lookTitle}
            </h2>
            <p id="looks-intro" className="text-sm text-ink-muted">
              {t.lookIntro}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={Boolean(busy)} aria-label={t.close} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink disabled:opacity-50 lg:size-9">
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-sm font-medium lg:min-h-9">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="size-5 accent-ink" />
          {t.lookKeep}
        </label>
        <p role="status" className="text-sm text-ink-muted empty:hidden">
          {busy ? t.lookApplying : ""}
        </p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-busy={Boolean(busy)}>
          {LOOK_IDS.map((look) => {
            const now = current === look;
            return (
              <li key={look}>
                <button
                  type="button"
                  onClick={() => void apply(look)}
                  disabled={Boolean(busy)}
                  aria-current={now ? "true" : undefined}
                  className={`group flex w-full flex-col gap-2 rounded-xl border p-1.5 text-start transition-colors disabled:cursor-default ${now ? "border-ink" : "border-line hover:border-faint"} ${busy && busy !== look ? "opacity-50" : ""}`}
                >
                  <span className="relative block overflow-hidden rounded-lg bg-sunken">
                    <Image src={`/templates/${LOOKS[look]}/${locale}-card.webp`} alt="" width={640} height={400} sizes="(min-width: 640px) 220px, 46vw" className="h-auto w-full transition-transform duration-300 group-hover:scale-[1.03]" />
                    {busy === look && (
                      <span className="absolute inset-0 flex items-center justify-center bg-white/70">
                        <Loader2 aria-hidden="true" className="size-6 animate-spin" />
                      </span>
                    )}
                  </span>
                  <span className="flex min-h-7 items-center justify-between gap-2 px-1 pb-0.5 text-sm font-medium">
                    {t.lookNames[look]}
                    {now && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-white">
                        <Check aria-hidden="true" className="size-3" />
                        {t.lookCurrent}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
