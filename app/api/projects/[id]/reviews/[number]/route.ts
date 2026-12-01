import { json } from "@/lib/api/guard";
import { readJsonCapped } from "@/lib/api/body";
import { ownerRoute } from "@/lib/api/owner";
import { ownerAct } from "@/lib/reviews/owner-act";
import { parseReviewNumber } from "@/lib/reviews/status";
import { services } from "@/lib/server/services";

/**
 * Approve / Hide / Delete one review of the owner's site, or set its short public reply (the body
 * is checked in lib/reviews/owner-act.ts). Approving and replying run the content checks first.
 * Approved reviews show on the site after the next publish.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/projects/[id]/reviews/[number]">) {
  const { id, number } = await ctx.params;
  const r = await ownerRoute(id, { mutating: true, limit: { name: "reviews", perHour: 600 } });
  if (!r.ok) return r.response;
  const raw = await readJsonCapped(request, 2_000);
  if (raw.tooLarge) return json(413, { error: "too_large" });
  const seq = parseReviewNumber(number);
  if (!seq) return json(400, { error: "invalid" });
  const svc = services();
  const result = await ownerAct({ store: svc.reviews, checkText: svc.checkText }, r.user.id, id, seq, raw.value);
  return json(result.status, result.body);
}
