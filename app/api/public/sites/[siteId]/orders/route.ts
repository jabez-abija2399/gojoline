import { z } from "zod";
import { readJsonCapped } from "@/lib/api/body";
import { allowedOrigin, cors } from "@/lib/cloud/cors";
import { ipAllowed } from "@/lib/cloud/ip-limit";
import { publicOrderDeps } from "@/lib/orders/deps";
import { placeOrder } from "@/lib/orders/public";
import { clientIp } from "@/lib/server/request";
import { services } from "@/lib/server/services";

/**
 * Public Data API: a published site's basket places an order here (item keys and amounts, the
 * customer's contact). The server prices it from the published catalogue and answers with the
 * order number and the tracking link. Same guards as forms: site origin and key, limits, 20 KB.
 */
type Ctx = RouteContext<"/api/public/sites/[siteId]/orders">;
const ids = z.object({ siteId: z.uuid() });
const noStore = { "Cache-Control": "no-store" };

export async function OPTIONS(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  if (!(await ipAllowed(services().rateLimiter, "orders", await clientIp(), 60))) return new Response(null, { status: 429 });
  const site = params.success ? await services().cloud?.publicSite(params.data.siteId) : null;
  const allowed = allowedOrigin(site ?? null, request.headers.get("origin"));
  return new Response(null, { status: allowed ? 204 : 403, headers: cors(allowed, "POST") });
}

export async function POST(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  const deps = publicOrderDeps();
  if (!params.success || !deps) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });
  const ip = await clientIp();
  // A first limit by address before anything touches the database.
  if (!(await ipAllowed(deps.limiter, "orders", ip, 60))) return Response.json({ error: "too_many" }, { status: 429, headers: noStore });
  const body = await readJsonCapped(request, 20_000);
  const origin = request.headers.get("origin");
  if (body.tooLarge) {
    const site = await deps.site(params.data.siteId);
    return Response.json({ error: "too_large" }, { status: 413, headers: { ...cors(allowedOrigin(site, origin), "POST"), ...noStore } });
  }
  const result = await placeOrder(deps, { projectId: params.data.siteId, origin, siteKey: request.headers.get("x-site-key"), ip, body: body.value });
  return Response.json(result.body, { status: result.status, headers: { ...cors(result.allowOrigin, "POST"), ...noStore } });
}
