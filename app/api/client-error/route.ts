import { createHash } from "node:crypto";
import { readCapped } from "@/lib/api/body";
import { senderBucket } from "@/lib/cloud/sender";
import { sameOrigin } from "@/lib/builder/access";
import { ipAllowed } from "@/lib/cloud/ip-limit";
import { forwardClientError, sentryCapture } from "@/lib/observability/client-errors";
import { inBackground } from "@/lib/server/background";
import { clientIp } from "@/lib/server/request";
import { services } from "@/lib/server/services";

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

/**
 * A browser error from one of our own pages without Sentry's SDK (the script-light home page),
 * sent with sendBeacon (lib/observability/error-beacon.ts) and passed on to Sentry from here
 * (lib/observability/client-errors.ts). Our pages only, 1 KB at most, 10 a minute per address;
 * always answers 204 so it tells a sender nothing.
 */
export async function POST(request: Request) {
  if (!(await sameOrigin())) return done();
  const svc = services();
  const ip = await clientIp();
  if (!(await ipAllowed(svc.rateLimiter, "client-error", ip, 10).catch(() => false))) return done();
  const raw = await readCapped(request, 1024);
  if (!raw) return done();
  // The sender's network, hashed: its own hourly share of the reports.
  const sender = createHash("sha256").update(`gojo-client-error:${senderBucket(ip)}`).digest("hex").slice(0, 24);
  // Checked and sent to Sentry after the answer: the page never waits for it.
  inBackground("client error forward failed", () => forwardClientError({ limiter: svc.rateLimiter, capture: sentryCapture }, raw, sender));
  return done();
}
