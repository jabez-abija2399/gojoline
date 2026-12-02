import "server-only";
import { after } from "next/server";
import { reportError } from "@/lib/observability/report";

/**
 * Runs a task after the response is sent (Next's after()), so a request doesn't wait on email or
 * Telegram. Outside a request (scripts, tests) it simply runs now. Failures are reported, never thrown.
 */
export function inBackground(where: string, task: () => Promise<unknown>): void {
  const run = () => task().then(() => undefined, (e: unknown) => reportError(where, e));
  try {
    after(run);
  } catch {
    void run();
  }
}
