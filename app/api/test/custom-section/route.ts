import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/auth/session";
import { E2E_CUSTOM_CODE, E2E_CUSTOM_SECTION, joinE2ECustomPilot } from "@/lib/custom-section/e2e";
import { services } from "@/lib/server/services";
import { testRoutesOpen } from "@/lib/server/test-routes";

const body = z.object({ projectId: z.uuid(), heading: z.string().max(60).optional() }).strict();

/**
 * e2e only: puts the signed-in owner in the special-sections pilot and saves a new version of
 * their project with a special section (the demo model can't write code). `heading` changes its
 * content, for "a change needs a new approval". 404 everywhere else (same rule as /api/test/answers).
 */
export async function POST(request: Request) {
  if (!testRoutesOpen()) return new NextResponse(null, { status: 404 });
  const user = await currentUser();
  const parsed = body.safeParse(await request.json().catch(() => null));
  const store = services().builder?.store;
  if (!user || !parsed.success || !store) return new NextResponse(null, { status: 404 });
  const latest = await store.latestVersion(user.id, parsed.data.projectId);
  if (!latest) return new NextResponse(null, { status: 404 });
  const site = JSON.parse(latest.files["src/site.json"] ?? "{}") as { pages?: { sections?: { type?: string }[] }[] };
  const section = parsed.data.heading ? { ...E2E_CUSTOM_SECTION, content: { ...E2E_CUSTOM_SECTION.content, heading: { en: parsed.data.heading, am: parsed.data.heading } } } : E2E_CUSTOM_SECTION;
  const first = site.pages?.[0];
  if (!first) return new NextResponse(null, { status: 404 });
  first.sections = [...(first.sections ?? []).filter((s) => s.type !== "custom"), section];
  joinE2ECustomPilot(user.id);
  const version = await store.addVersion(user.id, { projectId: parsed.data.projectId, summary: "Special section (e2e)", files: { ...latest.files, "src/site.json": JSON.stringify(site, null, 2), "src/custom/roast-steps.tsx": E2E_CUSTOM_CODE } });
  return NextResponse.json({ version: version.number });
}
