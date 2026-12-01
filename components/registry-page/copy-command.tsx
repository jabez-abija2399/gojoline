"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** An install command with a copy button. */
export function CopyCommand({ command, copy, copied }: { command: string; copy: string; copied: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-xl bg-ink py-1.5 ps-4 pe-1.5 text-white">
      <code className="min-w-0 flex-1 font-mono text-sm break-all">{command}</code>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard?.writeText(command).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 2000);
          })
        }
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-white/10 lg:min-h-9"
      >
        {done ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}
        <span aria-live="polite">{done ? copied : copy}</span>
      </button>
    </div>
  );
}
