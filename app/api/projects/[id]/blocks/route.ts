import { z } from "zod";
import { json, guardBuilder } from "@/lib/api/guard";
import { readJsonCapped } from "@/lib/api/body";
import { addSiteBlock } from "@/lib/builder/service";
import { BLOCK_IDS, MAX_SECTIONS, blockCatalogue } from "@/lib/template/blocks";

export const maxDuration = 60;

const body = z
  .object({
    block: z.enum(BLOCK_IDS),
    // The same shape as a page path in the site schema; it must also be a page the site has.
    page: z.string().max(120).regex(/^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/),
    // Where among the page's sections (1 = under the first); left out, the suggested place.
    position: z.number().int().min(1).max(MAX_SECTIONS).optional(),
  })
  .strict();

/** A section added in one tap: starter content, no AI, no changes used; saved as a new version. */
export async function POST(request: Request, ctx: RouteContext<"/api/projects/[id]/blocks">) {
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
  const r = await addSiteBlock(g.builder, { ownerId: g.owner, projectId: id, ...parsed.data });
  if (!r.ok) {
    const status = r.error === "busy" ? 409 : r.error === "no_version" ? 404 : r.error === "no_page" ? 400 : 422;
    return json(status, { error: r.error });
  }
  const versions = await g.builder.store.listVersions(g.owner, id);
  return json(200, { version: { number: r.version.number, summary: r.version.summary }, versions, position: r.position });
}

/** The blocks the gallery offers, and the site's pages with the sections on each (to pick where). */
export async function GET(_request: Request, ctx: RouteContext<"/api/projects/[id]/blocks">) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return json(404, { error: "not_found" });
  const g = await guardBuilder({ mutating: false, limit: { name: "block-read", perHour: 240 } });
  if (!g.ok) return g.response;
  const latest = await g.builder.store.latestVersion(g.owner, id);
  if (!latest) return json(404, { error: "not_found" });
  const catalogue = blockCatalogue(latest.files["src/site.json"] ?? "");
  if (!catalogue) return json(422, { error: "invalid_site" });
  return json(200, catalogue);
}
