"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { currentUser } from "@/lib/auth/session";
import { isAdmin } from "@/lib/billing/service";
import { endDemo, extendDemo, giveDemo, type DemoAction } from "@/lib/demos/service";
import { reportError } from "@/lib/observability/report";
import { services } from "@/lib/server/services";

const demoInput = z.object({
  siteId: z.uuid(),
  op: z.enum(["extend", "end", "give"]),
  account: z.string().trim().max(200).optional(),
  lang: z.enum(["en", "am"]),
});

export type DemoState = { status: "idle" | "forbidden" | "invalid" | "account_required" };

/** Admin → Demos: another week, rest now, or give the project to the owner's own account. */
export async function manageDemo(_prev: DemoState, form: FormData): Promise<DemoState> {
  const user = await currentUser();
  if (!user || !isAdmin(user)) return { status: "forbidden" };
  const parsed = demoInput.safeParse({ siteId: form.get("siteId"), op: form.get("op"), account: form.get("account") || undefined, lang: form.get("lang") });
  if (!parsed.success) return { status: "invalid" };
  const { siteId, op, account, lang } = parsed.data;
  if (op === "give" && !account) return { status: "account_required" };
  const svc = services();
  const publish = svc.publish;
  const siteAdmin = svc.moderation?.sites;
  let out: DemoAction = { ok: false, error: "unavailable" };
  if (publish && svc.demos && siteAdmin) {
    const site = await siteAdmin.byId(siteId);
    const deps = { ...publish, demos: svc.demos, siteAdmin };
    try {
      out = op === "extend" ? await extendDemo(deps, siteId) : op === "end" ? await endDemo(deps, siteId) : await giveDemo(deps, user.id, siteId, account!);
    } catch (e) {
      reportError("demo action failed", e, { op });
      out = { ok: false, error: "failed" };
    }
    if (site) svc.publicSites.invalidate(site.projectId);
  }
  revalidatePath(`/${lang}/admin`);
  redirect(`/${lang}/admin?tab=demos&done=${out.ok ? "ok" : out.error}`);
}

const claimDone = z.object({ claimId: z.uuid(), lang: z.enum(["en", "am"]) });

/** A claim the admin has called back. */
export async function markClaimDone(form: FormData): Promise<void> {
  const user = await currentUser();
  const lang = form.get("lang") === "am" ? "am" : "en";
  if (!user || !isAdmin(user)) redirect(`/${lang}/admin?tab=demos&done=failed`);
  const parsed = claimDone.safeParse({ claimId: form.get("claimId"), lang });
  const demos = services().demos;
  if (!parsed.success || !demos) redirect(`/${lang}/admin?tab=demos&done=failed`);
  try {
    await demos.markClaim(parsed.data.claimId, "done");
  } catch (e) {
    reportError("claim mark failed", e);
    redirect(`/${lang}/admin?tab=demos&done=failed`);
  }
  revalidatePath(`/${lang}/admin`);
}
