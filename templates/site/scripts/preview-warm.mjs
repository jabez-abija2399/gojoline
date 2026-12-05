// The preview's warm-up (DockerSiteSandbox.warmPreview, when a workspace was just started): builds
// the finished copy the preview loads (scripts/preview-snapshot.mjs) unless the copy already matches
// the site's files, or a build of these same files failed before (it would fail again; the
// development preview shows the site meanwhile). A real build that starts meanwhile stops this one,
// and this one gives way to a running build (scripts/build-turn.mjs).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { inputFingerprint } from "./preview-fingerprint.mjs";

const FAILED = ".gojo-preview-failed";
const GAVE_WAY = 75;
const read = (path) => {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return "";
  }
};
const now = inputFingerprint(".");
if (existsSync(".gojo-preview/index.html") && read(".gojo-preview/.built") === now) process.exit(0);
if (read(FAILED) === now) process.exit(0);
const res = spawnSync("npm", ["run", "build", "--silent"], { stdio: "inherit", env: { ...process.env, GOJO_WARM: "1" } });
if (res.status === 0) {
  rmSync(FAILED, { force: true });
  process.exit(0);
}
if (res.status === GAVE_WAY) process.exit(0);
// Stopped by a signal (a real build took over, or the time limit): not a failure of these files.
if (res.status !== null) writeFileSync(FAILED, now);
process.exit(res.status ?? 1);
