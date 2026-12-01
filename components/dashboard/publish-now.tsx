"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud } from "lucide-react";
import type { Messages } from "@/lib/i18n";
import { publishErrorText, publishWhereOf, type PublishWhere } from "@/lib/publish/error-text";

type T = Pick<Messages["dashboard"], "publishNow" | "publishing" | "publishedNow" | "publishFailed" | "publishPaused">;
const outline = "inline-flex min-h-11 w-fit items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-medium text-ink hover:border-faint hover:bg-sunken aria-disabled:opacity-60";

/**
 * Publishes the latest version again from the dashboard (no AI, no credits). Its own file, so
 * panels that offer it don't load Settings. One live region that never changes its role; the
 * button goes once the site is published. With `errors` (builder.publishErrors), a refusal that
 * has its own words (such as review markup, with the page and section) shows them.
 */
export function PublishNow({ t, projectId, errors }: { t: T; projectId: string; errors?: Record<string, string> }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed" | "paused">("idle");
  const [refusal, setRefusal] = useState<{ code: string; where?: PublishWhere } | null>(null);
  const said = useRef<HTMLParagraphElement>(null);
  const failedText = refusal && errors?.[refusal.code] ? publishErrorText(errors, refusal.code, refusal.where) : t.publishFailed;
  return (
    <div className="flex flex-col gap-2">
      {state !== "done" && (
        <button
          type="button"
          aria-disabled={state === "busy" || undefined}
          onClick={async () => {
            if (state === "busy") return;
            setState("busy");
            setRefusal(null);
            const res = await fetch(`/api/projects/${projectId}/publish`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: "" }) }).catch(() => null);
            const data = res && !res.ok ? ((await res.json().catch(() => null)) as { error?: string; where?: unknown } | null) : null;
            const code = data?.error;
            if (code) setRefusal({ code, where: publishWhereOf(data?.where) });
            setState(res?.ok ? "done" : code === "paused" ? "paused" : "failed");
            // The button goes: focus stays on the words that say it worked.
            if (res?.ok) requestAnimationFrame(() => said.current?.focus());
            if (res?.ok) router.refresh();
          }}
          className={outline}
        >
          <UploadCloud aria-hidden="true" className="size-4" />
          {state === "busy" ? t.publishing : t.publishNow}
        </button>
      )}
      <p ref={said} tabIndex={-1} aria-live="polite" className={state === "failed" ? "font-semibold text-danger" : "text-ink"}>
        {state === "done" ? t.publishedNow : state === "failed" ? failedText : state === "paused" ? t.publishPaused : ""}
      </p>
    </div>
  );
}
