import { z } from "zod";
import { allowedOrigin, cors } from "@/lib/cloud/cors";
import { itemNames as liveItemNames } from "@/lib/availability/service";
import { handleSubmission } from "@/lib/cloud/submit";
import { clientIp } from "@/lib/server/request";
import { after } from "next/server";
import { reportError } from "@/lib/observability/report";
import { newsletterDeps, services } from "@/lib/server/services";

/** Public Data API: published sites post their form answers here (CORS, per-site key). */
type Ctx = RouteContext<"/api/public/sites/[siteId]/forms/[formKey]">;

const ids = z.object({ siteId: z.uuid(), formKey: z.string().regex(/^[a-z][a-z0-9-]{1,40}$/) });

export async function OPTIONS(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  const cloud = services().cloud;
  if (!params.success || !cloud) return new Response(null, { status: 404 });
  const site = await cloud.publicSite(params.data.siteId);
  const origin = request.headers.get("origin");
  const allowed = allowedOrigin(site, origin);
  return new Response(null, { status: allowed ? 204 : 403, headers: cors(allowed, "POST") });
}

/** From the minute-long public cache (what the site itself shows), not a fresh query per order. */
const soldOutNow = async (projectId: string) => (await services().publicSites.get(projectId))?.soldOut ?? [];
const itemNames = async (ownerId: string, projectId: string) => {
  const svc = services();
  return svc.publish && svc.builder ? liveItemNames({ sites: svc.publish.sites, projects: svc.builder.store }, ownerId, projectId) : new Map();
};

/** Sign-up lists: the confirmation email goes out after the answer, so every answer takes the same time. */
function newsletter() {
  const deps = newsletterDeps();
  return deps ? { ...deps, defer: (task: () => Promise<void>) => after(() => task().catch((e: unknown) => reportError("newsletter email failed", e))) } : undefined;
}

export async function POST(request: Request, ctx: Ctx) {
  const params = ids.safeParse(await ctx.params);
  const cloud = services().cloud;
  if (!params.success || !cloud) return Response.json({ error: "not_found" }, { status: 404 });
  if (Number(request.headers.get("content-length") ?? 0) > 20_000) return Response.json({ error: "too_large" }, { status: 413 });
  const raw = await request.text();
  if (raw.length > 20_000) return Response.json({ error: "too_large" }, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  const result = await handleSubmission(
    { cloud, limiter: services().rateLimiter, notifier: services().notifier ?? undefined, entitlements: services().entitlements, soldOut: soldOutNow, itemNames, newsletter: newsletter() },
    {
      projectId: params.data.siteId,
      formKey: params.data.formKey,
      origin: request.headers.get("origin"),
      siteKey: request.headers.get("x-site-key"),
      ip: await clientIp(),
      body,
    },
  );
  return Response.json(result.body, { status: result.status, headers: { ...cors(result.allowOrigin, "POST"), "Cache-Control": "no-store" } });
}
