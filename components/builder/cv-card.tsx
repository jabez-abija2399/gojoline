"use client";

import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import type { Messages } from "@/lib/i18n";

/** A personal site from a CV: the notes it gives land in the message box, to check and send. */
export function CvCard({ t, onCv, onNotes }: { t: Messages["builder"]; onCv: (file: File) => Promise<{ notes: string } | { error: string }>; onNotes: (notes: string) => void }) {
  const [state, setState] = useState<{ busy: boolean; note?: string; error?: string }>({ busy: false });
  const errors: Record<string, string> = { too_large: t.cvTooLarge, too_long: t.cvTooLong, not_pdf: t.cvUnreadable, unreadable: t.cvUnreadable, not_cv: t.cvNotCv, rate: t.cvRate, failed: t.cvFailed, unavailable: t.cvFailed };
  return (
    <div aria-busy={state.busy} className="mt-1 flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-3">
      <p className="text-sm font-medium">{t.cvTitle}</p>
      <label className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-medium text-ink transition-colors hover:border-faint hover:bg-sunken has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-link lg:min-h-9 ${state.busy ? "cursor-default opacity-60" : ""}`}>
        {state.busy ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <FileText aria-hidden="true" className="size-4" />}
        {t.cvButton}
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          disabled={state.busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file || state.busy) return;
            setState({ busy: true });
            const r = await onCv(file);
            if ("notes" in r) {
              setState({ busy: false, note: t.cvReady });
              onNotes(r.notes);
            } else setState({ busy: false, error: errors[r.error] ?? t.cvFailed });
          }}
        />
      </label>
      <p role="status" className="text-sm text-ink-muted empty:hidden">
        {state.busy ? t.cvReading : (state.note ?? "")}
      </p>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </div>
  );
}
