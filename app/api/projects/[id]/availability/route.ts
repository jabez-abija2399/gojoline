import { z } from "zod";
import { json } from "@/lib/api/guard";
import { readJsonCapped } from "@/lib/api/body";
import { ownerRoute } from "@/lib/api/owner";
import { itemKey } from "@/lib/availability/keys";
import { ownerAvailability, setItemSoldOut, type AvailabilityDeps } from "@/lib/availability/service";
import { services } from "@/lib/server/services";

/**
 * "Sold out" switches for the live site's priced items (no AI, no rebuild): the site shows them
 * within about a minute through the public `/info` answer.
 */
const body = z.object({ key: itemKey, soldOut: z.boolean() }).strict();

function deps(builder: { store: AvailabilityDeps["projects"] }): AvailabilityDeps | null {
  const sites = services().publish?.sites;
  return sites ? { store: services().availability, sites, projects: builder.store } : null;
}

export async function GET(_request: Request, ctx: RouteContext<"/api/projects/[id]/availability">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  const d = deps(r.builder);
  if (!d) return json(200, { live: false, items: [] });
  return json(200, await ownerAvailability(d, r.user.id, id));
}

export async function PUT(request: Request, ctx: RouteContext<"/api/projects/[id]/availability">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: true, limit: { name: "availability", perHour: 600 } });
  if (!r.ok) return r.response;
  const raw = await readJsonCapped(request, 1_000);
  if (raw.tooLarge) return json(413, { error: "too_large" });
  const parsed = body.safeParse(raw.value);
  if (!parsed.success) return json(400, { error: "invalid" });
  const d = deps(r.builder);
  if (!d) return json(409, { error: "not_live" });
  const result = await setItemSoldOut(d, r.user.id, id, parsed.data.key, parsed.data.soldOut);
  if (!result.ok) return json(result.error === "unknown_item" ? 404 : 409, { error: result.error });
  services().publicSites.invalidate(id);
  return json(200, { item: result.item });
}
