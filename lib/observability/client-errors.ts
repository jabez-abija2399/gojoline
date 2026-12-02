import { createHash } from "node:crypto";
import { z } from "zod";
import type { RateLimiter } from "@/lib/rate-limit";
import { scrub } from "./error-beacon";

/**
 * Browser errors sent by pages without Sentry's SDK (lib/observability/error-beacon.ts), checked
 * and passed on to Sentry from the server. Only fixed page names are accepted; the message and
 * script path are cut again here (no query strings, no fragments), and nothing about the sender
 * is kept or sent. Each message reaches Sentry at most once in 10 minutes, and all of them at most
 * 60 times an hour, so a broken page is noticed without filling Sentry's quota.
 */
export const CLIENT_PAGES = ["lite-home"] as const;

const report = z
  .object({
    p: z.enum(CLIENT_PAGES),
    m: z.string().min(1).max(300),
    s: z.string().max(200).optional(),
    l: z.number().int().min(0).max(10_000_000).optional(),
  })
  .strict();

export type ClientError = { page: (typeof CLIENT_PAGES)[number]; message: string; source: string | null; line: number | null };

export interface ClientErrorDeps {
  limiter: RateLimiter;
  /** Sends one error to Sentry. */
  capture: (error: ClientError) => void | Promise<void>;
}

export const SAME_MESSAGE_MS = 10 * 60_000;
export const PER_HOUR = 60;
/** One sender's share of the hour, so nobody can use up the whole PER_HOUR alone. */
export const PER_SENDER_HOUR = 10;

/** No control characters (no line breaks to forge log lines), and cut like the browser cuts. */
const clean = (text: string, max: number) => scrub(text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " "), max).trim();

/** Returns true when the report was passed on. `sender`: a hash of the sender's network. Never throws on bad input. */
export async function forwardClientError(deps: ClientErrorDeps, raw: string, sender = "unknown"): Promise<boolean> {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return false;
  }
  const parsed = report.safeParse(value);
  if (!parsed.success) return false;
  const message = clean(parsed.data.m, 300);
  if (!message) return false;
  // A script path on our own site only (a full address is cut to its path; others are dropped).
  const source = parsed.data.s?.startsWith("/") ? clean(parsed.data.s, 200) || null : null;
  const key = createHash("sha256").update(`${parsed.data.p}\n${message}\n${source ?? ""}`).digest("hex").slice(0, 24);
  if (!(await deps.limiter.hit(`client-error:sender:${sender}`, PER_SENDER_HOUR, 3_600_000)).allowed) return false;
  const fresh = await deps.limiter.hit(`client-error:once:${key}`, 1, SAME_MESSAGE_MS);
  if (!fresh.allowed) return false;
  if (!(await deps.limiter.hit("client-error:all", PER_HOUR, 3_600_000)).allowed) return false;
  await deps.capture({ page: parsed.data.p, message, source, line: parsed.data.l ?? null });
  return true;
}

/** The Sentry side: one message event, tagged with the page; no request data. Flushed, as it runs after the response. */
export async function sentryCapture(error: ClientError): Promise<void> {
  console.error("client error", error.page, error.message);
  if (!process.env.SENTRY_DSN) return;
  const Sentry = await import("@sentry/nextjs").catch(() => null);
  if (!Sentry) return;
  Sentry.captureMessage(`[${error.page}] ${error.message}`, { level: "error", tags: { where: "client", page: error.page }, extra: { source: error.source, line: error.line } });
  await Sentry.flush(2000).catch(() => undefined);
}
