import { z } from "zod";
import { json, guardBuilder } from "@/lib/api/guard";
import { currentUser } from "@/lib/auth/session";
import { isAdmin } from "@/lib/billing/service";
import { refreshTemplateUsage } from "@/lib/landing/template-usage";
import { ndjsonSender } from "@/lib/builder/stream";
import type { OnStage } from "@/lib/publish/progress";
import { publishInfo, publishSite, type PublishOutcome } from "@/lib/publish/service";
import { services } from "@/lib/server/services";

export const maxDuration = 300;

const HEARTBEAT_MS = 15_000;

async function setup(id: string, mutating: boolean) {
  if (!z.uuid().safeParse(id).success) return { error: json(404, { error: "not_found" }) } as const;
  const g = await guardBuilder({ mutating, limit: mutating ? { name: "publish", perHour: 20 } : undefined });
  if (!g.ok) return { error: g.response } as const;
  const deps = services().publish;
  const user = await currentUser();
  if (!deps || !user) return { error: json(503, { error: "unavailable" }) } as const;
  // Admins may publish demo sites (an address ending in -demo, lib/demos).
  return { deps, user: { ...user, admin: isAdmin(user) } } as const;
}

export async function GET(_request: Request, ctx: RouteContext<"/api/projects/[id]/publish">) {
  const { id } = await ctx.params;
  const s = await setup(id, false);
  if ("error" in s) return s.error;
  const info = await publishInfo(s.deps, s.user, id);
  return info ? json(200, info) : json(404, { error: "not_found" });
}

const body = z.object({ slug: z.string().trim().max(60) }).strict();

export async function POST(request: Request, ctx: RouteContext<"/api/projects/[id]/publish">) {
  const { id } = await ctx.params;
  const s = await setup(id, true);
  if ("error" in s) return s.error;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json(400, { error: "slug_format" });
  const { user, deps } = s;
  const run = async (onStage?: OnStage) => answer(id, await publishSite(deps, user, id, parsed.data.slug, { onStage }));
  if (!request.headers.get("accept")?.includes("application/x-ndjson")) {
    const a = await run();
    return json(a.status, a.body);
  }
  // The publish dialog asks for progress: one line per stage as the work reaches it, then the
  // answer. If the phone drops the connection the publish still finishes.
  let out: ReturnType<typeof ndjsonSender> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      out = ndjsonSender(controller);
      // A line at least every 15 s, so the dialog can tell a long build from a dropped connection.
      const beat = setInterval(() => out?.send({ type: "ping" }), HEARTBEAT_MS);
      try {
        const a = await run((stage) => out?.send({ type: "stage", stage }));
        out.send({ type: "result", status: a.status, ...a.body });
      } catch {
        out.send({ type: "result", status: 502, error: "failed" });
      } finally {
        clearInterval(beat);
      }
      out.close();
    },
    cancel() {
      out?.cancel();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}

/** The owner's answer for a publish outcome (scan details stay on the server). */
function answer(id: string, outcome: PublishOutcome): { status: number; body: Record<string, unknown> } {
  if (outcome.ok) {
    refreshTemplateUsage();
    services().publicSites.invalidate(id);
    return { status: 200, body: { url: outcome.site.url, slug: outcome.site.slug, publishedVersion: outcome.site.publishedVersion } };
  }
  if (outcome.issues) console.warn("publish blocked by scan", id, outcome.issues.map((i) => `${i.rule}:${i.file}`).join(","));
  // Review markup: the owner is told the page and section it is in (no other scan detail).
  // Two sections sharing an anchor: the page and the name.
  const at = outcome.error === "review_markup" ? outcome.issues?.[0] : outcome.where;
  return { status: outcome.error === "not_found" ? 404 : outcome.error === "failed" ? 502 : 409, body: { error: outcome.error, ...(at ? { where: { page: at.page ?? "/", ...(at.section ? { section: at.section.slice(0, 60) } : {}) } } : {}) } };
}
