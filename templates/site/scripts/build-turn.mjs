// The build's first step: builds of this workspace take turns.
// A build marks `.gojo-build` with the process running the whole build (npm's shell, our parent)
// and whether it is a preview warm-up (GOJO_WARM=1, scripts/preview-warm.mjs). A real build that
// finds a warm-up running stops it (its result would be thrown away), and waits for a real build.
// A warm-up gives way to any running build. The mark is held by a live process, never by a file
// alone: a build that was killed (a timeout, a restart) leaves a mark naming a dead process, which
// the next build takes over, so a turn is never stuck.
import { readFileSync, rmSync, writeFileSync } from "node:fs";

const MARK = ".gojo-build";
/** A warm-up that found another build running: nothing went wrong. */
export const GAVE_WAY = 75;
const WAIT_MS = 330_000;
const me = process.ppid;
const warm = process.env.GOJO_WARM === "1";

/** [state, process group] of a process, or null when it is gone. */
function stat(pid) {
  try {
    const s = readFileSync(`/proc/${pid}/stat`, "utf8");
    const f = s.slice(s.lastIndexOf(")") + 2).split(" ");
    return [f[0], Number(f[2])];
  } catch {
    try {
      process.kill(pid, 0);
      return ["R", 0];
    } catch (e) {
      return e?.code === "EPERM" ? ["R", 0] : null;
    }
  }
}
const alive = (pid) => {
  const st = stat(pid);
  return st !== null && st[0] !== "Z" && st[0] !== "X";
};

const deadline = Date.now() + WAIT_MS;
for (;;) {
  try {
    writeFileSync(MARK, `${me} ${warm ? "warm" : "build"}`, { flag: "wx" });
    break;
  } catch (e) {
    if (e?.code !== "EEXIST") throw e;
  }
  let held = "";
  try {
    held = readFileSync(MARK, "utf8");
  } catch {
    continue;
  }
  const [pidText, kind] = held.split(" ");
  const pid = Number(pidText);
  if (!Number.isInteger(pid) || pid <= 1 || pid === me || !alive(pid) || Date.now() > deadline) {
    // Free (or held far past any build's time limit): take it over, unless it changed meanwhile.
    try {
      if (readFileSync(MARK, "utf8") === held) rmSync(MARK, { force: true });
    } catch {
      /* gone already */
    }
    continue;
  }
  if (warm) {
    console.error("Another build of this site is running: the preview warm-up gives way.");
    process.exit(GAVE_WAY);
  }
  if (kind === "warm") {
    // The warm-up's whole build (its process group), never ours.
    const group = stat(pid)?.[1] ?? 0;
    const ours = stat(process.pid)?.[1] ?? 0;
    try {
      process.kill(group > 1 && group !== ours ? -group : pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  }
  await new Promise((r) => setTimeout(r, 250));
}
