import { z } from "zod";
import { readJsonCapped } from "@/lib/api/body";
import { allowedOrigin, cors } from "@/lib/cloud/cors";
import { ipAllowed } from "@/lib/cloud/ip-limit";
import { publicOrderDeps } from "@/lib/orders/deps";
import { claimPayment } from "@/lib/orders/public";
import { clientIp } from "@/lib/server/request";
import { services } from "@/lib/server/services";

/**
 * Public Data API: the customer adds the transfer's transaction ID to their order (with the
 * order's secret). The order becomes "payment claimed", never paid: the owner confirms after
 * checking their own statement.
 */
type Ctx = RouteContext<"/api/public/sites/[siteId]/orders/[number]/claim">;
const ids = z.object({ siteId: z.uuid(), number: z.string().max(12) });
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
  if (!(await ipAllowed(deps.limiter, "orders", ip, 60))) return Response.json({ error: "too_many" }, { status: 429, headers: noStore });
  const body = await readJsonCapped(request, 2_000);
  const origin = request.headers.get("origin");
  if (body.tooLarge) return Response.json({ error: "too_large" }, { status: 413, headers: { ...cors(allowedOrigin(await deps.site(params.data.siteId), origin), "POST"), ...noStore } });
  // The site's key and addresses from the minute-long public cache (a claim never changes the site).
  const svc = services();
  const result = await claimPayment({ ...deps, site: async (id) => (await svc.publicSites.get(id))?.site ?? null }, { projectId: params.data.siteId, origin, siteKey: request.headers.get("x-site-key"), ip, number: params.data.number, body: body.value });
  return Response.json(result.body, { status: result.status, headers: { ...cors(result.allowOrigin, "POST"), ...noStore } });
}
