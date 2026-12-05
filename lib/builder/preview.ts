import { filesForEdit } from "@/lib/custom-section/guard";
import type { BuilderDeps } from "./service";

/**
 * Opens (or wakes) the project's sandbox with its latest version; returns the preview URL. The
 * sandbox is shared with edits, publishing and downloads, so its files are written only while the
 * project is ours: while another of them holds it, the preview just opens (that one restores the
 * files it needs, and a publish checks after its build that nothing changed them).
 */
export async function openPreview(deps: Pick<BuilderDeps, "store" | "sandboxes" | "lock" | "customSections">, ownerId: string, projectId: string): Promise<string | null> {
  const latest = await deps.store.latestVersion(ownerId, projectId);
  if (!latest) return null;
  // Special sections' code runs in the preview only as an edit would run it (pilot and today's checks).
  const pilot = deps.customSections ? await deps.customSections.enabled(ownerId).catch(() => false) : false;
  const key = `project:${projectId}`;
  const token = await deps.lock.acquire(key, 60_000);
  try {
    const sandbox = await deps.sandboxes.open(projectId, token ? await filesForEdit(latest.files, pilot) : null);
    // A workspace that was just started has no finished copy for its preview yet: build one in the
    // background (it takes its turn with this site's other builds), and the open preview switches
    // to it by itself.
    if (token && sandbox.warmPreview) void sandbox.warmPreview().catch((e: unknown) => console.warn("preview warm-up build failed", projectId, e instanceof Error ? e.message : e));
    return sandbox.previewUrl;
  } finally {
    if (token) await deps.lock.release(key, token);
  }
}
