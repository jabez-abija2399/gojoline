"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud } from "lucide-react";
import type { Messages } from "@/lib/i18n";

type T = Pick<Messages["dashboard"], "publishNow" | "publishing" | "publishedNow" | "publishFailed" | "publishPaused">;
const outline = "inline-flex min-h-11 w-fit items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-medium text-ink hover:border-faint hover:bg-sunken aria-disabled:opacity-60";

/** Publishes the latest version again from the dashboard (no AI, no credits). Its own file, so panels that offer it don't load Settings. */
export function PublishNow({ t, projectId }: { t: T; projectId: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed" | "paused">("idle");
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        aria-disabled={state === "busy" || undefined}
        onClick={async () => {
          if (state === "busy") return;
          setState("busy");
          const res = await fetch(`/api/projects/${projectId}/publish`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: "" }) }).catch(() => null);
          const code = res && !res.ok ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error : null;
          setState(res?.ok ? "done" : code === "paused" ? "paused" : "failed");
          if (res?.ok) router.refresh();
        }}
        className={outline}
      >
        <UploadCloud aria-hidden="true" className="size-4" />
        {state === "busy" ? t.publishing : t.publishNow}
      </button>
      <p role={state === "failed" ? "alert" : "status"} className={state === "failed" ? "text-danger" : "text-ink"}>{state === "done" ? t.publishedNow : state === "failed" ? t.publishFailed : state === "paused" ? t.publishPaused : ""}</p>
    </div>
  );
}
