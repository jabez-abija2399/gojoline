import { after } from "next/server";
import { json } from "@/lib/api/guard";
import { sameOrigin } from "@/lib/builder/access";
import { ipBucket } from "@/lib/cloud/submit";
import { claimInput, submitClaim } from "@/lib/demos/service";
import { clientIp } from "@/lib/server/request";
import { paymentNotices, services } from "@/lib/server/services";

/** "This is my business" on a free demo: anyone, no account; limited per network and per demo. */
export async function POST(request: Request) {
  if (!(await sameOrigin())) return json(403, { error: "failed" });
  const svc = services();
  if (!svc.demos) return json(503, { error: "failed" });
  const network = ipBucket(await clientIp());
  // Generous: mobile networks put many people behind one address. Each number is capped too (lib/demos).
  const [hour, day] = await Promise.all([svc.rateLimiter.hit(`claim:ip:${network}`, 10, 3_600_000), svc.rateLimiter.hit(`claim:ipday:${network}`, 30, 86_400_000)]);
  if (!hour.allowed || !day.allowed) return json(429, { error: "rate_limited" });
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > 4_000) return json(413, { error: "failed" });
  const raw = await request.text().catch(() => "");
  if (raw.length > 4_000) return json(413, { error: "failed" });
  let data: unknown = null;
  try {
    data = JSON.parse(raw);
  } catch {
    /* fails validation below */
  }
  const parsed = claimInput.safeParse(data);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return json(400, { error: field === "name" ? "name" : field === "phone" ? "phone" : "failed" });
  }
  const notices = paymentNotices();
  const demos = svc.demos;
  // The claim is saved before the answer; the admin notices go out after it.
  const out = await submitClaim(
    { demos, email: notices.email, adminEmails: notices.adminEmails, adminTelegram: notices.adminTelegram, appUrl: notices.appUrl, defer: (task) => after(() => task) },
    parsed.data,
  );
  // The same number again: we already have it, which the page says as good news.
  if (!out.ok && out.error === "too_many") return json(200, { ok: true, repeat: true });
  if (!out.ok) return json(out.error === "not_found" ? 404 : out.error === "busy" ? 429 : 400, { error: out.error });
  return json(201, { ok: true });
}
