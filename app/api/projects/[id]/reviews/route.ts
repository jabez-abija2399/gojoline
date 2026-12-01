import { z } from "zod";
import { json } from "@/lib/api/guard";
import { ownerRoute } from "@/lib/api/owner";
import { ownerReviewList, REVIEW_VIEWS } from "@/lib/reviews/owner";
import { services } from "@/lib/server/services";

/** The owner's reviews for one site by view (all, waiting, approved, hidden). The dashboard renders the first page on the server. */
const query = z.object({ view: z.enum(REVIEW_VIEWS).default("all") }).strict();

export async function GET(request: Request, ctx: RouteContext<"/api/projects/[id]/reviews">) {
  const { id } = await ctx.params;
  const r = await ownerRoute(id, { mutating: false });
  if (!r.ok) return r.response;
  const q = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return json(400, { error: "invalid" });
  return json(200, await ownerReviewList(services().reviews, r.user.id, id, q.data.view));
}
