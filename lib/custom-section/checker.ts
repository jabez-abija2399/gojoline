import "server-only";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { TEMPLATE_ROOT } from "@/lib/template/files";
import type { CustomProblem } from "@/templates/site/scripts/custom-check";

/**
 * The special-section checker (templates/site/scripts/custom-check.ts, the very file the template
 * build runs) in a worker thread: TypeScript's parser takes ~0.8 s and ~85 MB to load, which must
 * neither block the app's event loop nor stay in memory while nobody writes special sections. The
 * worker starts on first use and stops after IDLE_MS. If it can't answer, the code counts as
 * refused (never as passed).
 */

const IDLE_MS = 5 * 60_000;
const CALL_MS = 20_000;

const SCRIPT = `
const { parentPort, workerData } = require("node:worker_threads");
let mod;
parentPort.on("message", async (m) => {
  try {
    mod ??= await import(workerData.url);
    const fns = { checkCustomSource: mod.checkCustomSource, codeAnchors: mod.codeAnchors, codeStrings: mod.codeStrings };
    if (!Object.hasOwn(fns, m.fn)) throw new Error("unknown function");
    parentPort.postMessage({ id: m.id, result: fns[m.fn](m.source) });
  } catch (e) {
    parentPort.postMessage({ id: m.id, error: String((e && e.message) || e) });
  }
});`;

type Fn = "checkCustomSource" | "codeAnchors" | "codeStrings";
type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout };

let worker: Worker | null = null;
let idle: NodeJS.Timeout | null = null;
let nextId = 0;
const pending = new Map<number, Pending>();

function stop(reason: string) {
  const w = worker;
  worker = null;
  for (const [id, p] of pending) {
    clearTimeout(p.timer);
    p.reject(new Error(reason));
    pending.delete(id);
  }
  void w?.terminate();
}

function start(): Worker {
  const url = pathToFileURL(join(TEMPLATE_ROOT, "scripts", "custom-check.ts")).href;
  const w = new Worker(SCRIPT, { eval: true, workerData: { url }, execArgv: ["--experimental-strip-types", "--disable-warning=ExperimentalWarning"] });
  w.unref();
  w.on("message", (m: { id: number; result?: unknown; error?: string }) => {
    const p = pending.get(m.id);
    if (!p) return;
    clearTimeout(p.timer);
    pending.delete(m.id);
    if (m.error !== undefined) p.reject(new Error(m.error));
    else p.resolve(m.result);
  });
  w.on("error", (e) => stop(`checker failed: ${e.message}`));
  w.on("exit", () => {
    if (worker === w) stop("checker stopped");
  });
  return w;
}

function call<T>(fn: Fn, source: string): Promise<T> {
  worker ??= start();
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => stop("idle"), IDLE_MS);
  idle.unref();
  const id = nextId++;
  const w = worker;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("checker timed out"));
      // A worker that stopped answering is replaced, never reused.
      if (worker === w) stop("checker timed out");
    }, CALL_MS);
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
    w.postMessage({ id, fn, source });
  });
}

/** Problems with one special section's code; a checker that can't answer is a problem too. */
export async function checkCode(source: string): Promise<CustomProblem[]> {
  try {
    return await call<CustomProblem[]>("checkCustomSource", source);
  } catch (error) {
    return [{ line: 0, message: `The code could not be checked (${error instanceof Error ? error.message : "unknown"}); it isn't used.` }];
  }
}

/** Same-page anchors the code links to. */
export async function anchorsIn(source: string): Promise<string[]> {
  return call<string[]>("codeAnchors", source);
}

/** Every string and JSX text in the code. */
export async function stringsIn(source: string): Promise<string[]> {
  return call<string[]>("codeStrings", source);
}

/** One problem per line, naming the file, for the AI to fix. */
export function formatProblems(path: string, problems: CustomProblem[]): string[] {
  return problems.map((p) => `${path}${p.line ? `:${p.line}` : ""}: ${p.message}`);
}
