import { z } from "zod";
import { json, guardBuilder } from "@/lib/api/guard";
import { readJsonCapped } from "@/lib/api/body";
import { applySiteLook } from "@/lib/builder/service";
import { LOOK_IDS, type LookId } from "@/lib/template/looks";

export const maxDuration = 60;

const body = z.object({ look: z.enum(LOOK_IDS as [LookId, ...LookId[]]), keepColours: z.boolean() }).strict();

/** Another look for the site in one tap: no AI, no changes used; saved as a new version. */
export async function POST(request: Request, ctx: RouteContext<"/api/projects/[id]/look">) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return json(404, { error: "not_found" });
  const g = await guardBuilder({ mutating: true, limit: { name: "free-build", perHour: 40 } });
  if (!g.ok) return g.response;
  if (g.builder.paused) return json(503, { error: "paused" });
  const raw = await readJsonCapped(request, 500);
  if (raw.tooLarge) return json(413, { error: "too_large" });
  const parsed = body.safeParse(raw.value);
  if (!parsed.success) return json(400, { error: "invalid" });
  if (!(await g.builder.store.getProject(g.owner, id))) return json(404, { error: "not_found" });
  const r = await applySiteLook(g.builder, { ownerId: g.owner, projectId: id, ...parsed.data });
  if (!r.ok) return json(r.error === "busy" ? 409 : r.error === "no_version" ? 404 : 422, { error: r.error });
  const versions = await g.builder.store.listVersions(g.owner, id);
  return json(200, { version: { number: r.version.number, summary: r.version.summary }, versions, ownColours: r.ownColours });
}

/** The look the site has now, so the picker can mark it. */
export async function GET(_request: Request, ctx: RouteContext<"/api/projects/[id]/look">) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return json(404, { error: "not_found" });
  const g = await guardBuilder({ mutating: false, limit: { name: "look-read", perHour: 240 } });
  if (!g.ok) return g.response;
  const latest = await g.builder.store.latestVersion(g.owner, id);
  if (!latest) return json(404, { error: "not_found" });
  let style: string | undefined;
  try {
    style = (JSON.parse(latest.files["src/site.json"] ?? "{}") as { theme?: { style?: string } }).theme?.style;
  } catch {
    style = undefined;
  }
  // No style set means the default (warm) look; an unknown one marks nothing.
  return json(200, { look: !style ? "warm" : (LOOK_IDS as string[]).includes(style) ? style : null });
}
