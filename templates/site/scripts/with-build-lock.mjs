// Runs one build at a time in a workspace: the builder's background preview build and an edit's or
// a publish's build would otherwise write the same dist/ together. A lock older than ten minutes
// (a build that was killed) is taken over.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, statSync } from "node:fs";

const LOCK = ".gojo-build.lock";
const STALE_MS = 10 * 60_000;
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const started = Date.now();
for (;;) {
  try {
    mkdirSync(LOCK);
    break;
  } catch {
    const st = statSync(LOCK, { throwIfNoEntry: false });
    if (st && Date.now() - st.mtimeMs > STALE_MS) rmSync(LOCK, { recursive: true, force: true });
    else if (Date.now() - started > STALE_MS) {
      console.error("Another build is still running.");
      process.exit(1);
    } else sleep(300);
  }
}
let code = 1;
try {
  const [cmd, ...args] = process.argv.slice(2);
  code = spawnSync(cmd, args, { stdio: "inherit" }).status ?? 1;
} finally {
  rmSync(LOCK, { recursive: true, force: true });
}
process.exit(code);
