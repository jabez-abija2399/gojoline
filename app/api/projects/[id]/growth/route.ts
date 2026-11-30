import { z } from "zod";
import { json } from "@/lib/api/guard";
import { ownerRoute } from "@/lib/api/owner";
import { readJsonCapped } from "@/lib/api/body";
import { GROW_STEPS } from "@/lib/dashboard/grow";
import { services } from "@/lib/server/services";

const body = z.object({ step: z.enum(GROW_STEPS), done: z.boolean() }).strict();

/** Marks one "Get customers" step done or not (the owner's own checklist; nothing goes live). */
export async function PUT(request: Request, ctx: RouteContext<"/api/projects/[id]/growth">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: true, limit: { name: "growth-steps", perHour: 120 } });
  if (!r.ok) return r.response;
  const raw = await readJsonCapped(request, 1_000);
  if (raw.tooLarge) return json(413, { error: "too_large" });
  const parsed = body.safeParse(raw.value);
  if (!parsed.success) return json(400, { error: "invalid" });
  const store = services().siteSettings;
  const done = new Set(await store.growthDone(r.user.id, id));
  if (parsed.data.done) done.add(parsed.data.step);
  else done.delete(parsed.data.step);
  await store.setGrowthDone(r.user.id, id, [...done]);
  return json(200, { done: [...done] });
}
