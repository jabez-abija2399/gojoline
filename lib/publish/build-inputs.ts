import type { Workspace } from "@/lib/agent/workspace";

/**
 * The files a build reads that the publish checks judged: the content, the styles and every
 * special section's code. After a build, the sandbox must still hold exactly the version's copy
 * of each (nothing may have rewritten them while it ran), or the built site isn't what was checked.
 * Returns the paths that differ (empty when the build matches).
 */
export async function changedBuildInputs(sandbox: Pick<Workspace, "readFile" | "listFiles">, files: Record<string, string>): Promise<string[]> {
  const custom = (paths: string[]) => paths.filter((p) => /^src\/custom\/[^/]+$/.test(p));
  const paths = new Set(["src/site.json", ...(files["src/styles.css"] !== undefined ? ["src/styles.css"] : []), ...custom(Object.keys(files)), ...custom(await sandbox.listFiles())]);
  const changed: string[] = [];
  for (const path of paths) {
    if ((await sandbox.readFile(path)) !== (files[path] ?? null)) changed.push(path);
  }
  return changed;
}
