import { z } from "zod";
import { json } from "@/lib/api/guard";
import { ownerRoute } from "@/lib/api/owner";
import { readJsonCapped } from "@/lib/api/body";
import { GROW_STEPS } from "@/lib/dashboard/grow";
import { services } from "@/lib/server/services";

/** The whole list each time: two quick taps can't undo each other (the last list wins). */
const body = z.object({ done: z.array(z.enum(GROW_STEPS)).max(GROW_STEPS.length) }).strict();

/** Saves which "Get customers" steps are done (the owner's own checklist; nothing goes live). */
export async function PUT(request: Request, ctx: RouteContext<"/api/projects/[id]/growth">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: true, limit: { name: "growth-steps", perHour: 120 } });
  if (!r.ok) return r.response;
  const raw = await readJsonCapped(request, 1_000);
  if (raw.tooLarge) return json(413, { error: "too_large" });
  const parsed = body.safeParse(raw.value);
  if (!parsed.success) return json(400, { error: "invalid" });
  const done = [...new Set(parsed.data.done)];
  try {
    await services().siteSettings.setGrowthDone(r.user.id, id, done);
  } catch (e) {
    // A settings row that isn't this owner's: say not found, as for any project that isn't theirs.
    if (e instanceof Error && e.message === "not_owner") return json(404, { error: "not_found" });
    throw e;
  }
  return json(200, { done });
}
