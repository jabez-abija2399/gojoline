// The builder's preview, warmed: when the workspace has no copy of a finished build for its current
// files (a workspace that was just started), builds one; nothing to do when the copy is current.
// The app runs it after opening the preview, never at the same time as another build of this site
// (lib/providers/sandbox/docker.ts), and the open preview switches to the copy by itself.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { inputFingerprint } from "./preview-fingerprint.mjs";

let built = "";
try {
  if (existsSync(".gojo-preview/index.html")) built = readFileSync(".gojo-preview/.built", "utf8").trim();
} catch {
  built = "";
}
if (built && built === inputFingerprint(".")) process.exit(0);
process.exit(spawnSync("npm", ["run", "build", "--silent"], { stdio: "inherit" }).status ?? 1);
