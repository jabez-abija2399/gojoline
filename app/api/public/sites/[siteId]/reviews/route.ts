import { z } from "zod";
import { readJsonCapped } from "@/lib/api/body";
import { allowedOrigin, cors } from "@/lib/cloud/cors";
import { ipAllowed } from "@/lib/cloud/ip-limit";
import { publicReviewDeps } from "@/lib/reviews/deps";
import { submitReview } from "@/lib/reviews/public";
import { clientIp } from "@/lib/server/request";
import { services } from "@/lib/server/services";

/**
 * Public Data API: a published site's "Write a review" form posts here (name, initials only,
 * rating, words, optional private contact). Same guards as orders and bookings: the site's own
 * address and key, limits, 4 KB. Stored as pending for the owner; there is no public read
 * (approved reviews are baked into the site at publish).
 */
type Ctx = RouteContext<"/api/public/sites/[siteId]/reviews">;
const ids = z.object({ siteId: z.uuid() });
const noStore = { "Cache-Control": "no-store" };

export async function OPTIONS(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  if (!(await ipAllowed(services().rateLimiter, "reviews", await clientIp(), 60))) return new Response(null, { status: 429 });
  const site = params.success ? await services().cloud?.publicSite(params.data.siteId) : null;
  const allowed = allowedOrigin(site ?? null, request.headers.get("origin"));
  return new Response(null, { status: allowed ? 204 : 403, headers: cors(allowed, "POST") });
}

export async function POST(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  const deps = publicReviewDeps();
  if (!params.success || !deps) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  const ip = await clientIp();
  if (!(await ipAllowed(deps.limiter, "reviews", ip, 60))) return Response.json({ error: "too_many" }, { status: 429, headers: noStore });
  const body = await readJsonCapped(request, 4_000);
  const origin = request.headers.get("origin");
  if (body.tooLarge) return Response.json({ error: "too_large" }, { status: 413, headers: { ...cors(allowedOrigin(await deps.site(params.data.siteId), origin), "POST"), ...noStore } });
  const result = await submitReview(deps, { projectId: params.data.siteId, origin, siteKey: request.headers.get("x-site-key"), ip, body: body.value });
  return Response.json(result.body, { status: result.status, headers: { ...cors(result.allowOrigin, "POST"), ...noStore } });
}
