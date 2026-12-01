import { createHash, randomUUID } from "node:crypto";

/**
 * The human check on special sections: a site version that has one is published only after an
 * admin approved that exact code and content (by hash). Any change needs a new approval; admins'
 * own sites too (two steps on purpose).
 */

/** "superseded": a newer request for the same project replaced it before anyone decided (its preview is dropped). */
export type ReviewStatus = "pending" | "approved" | "rejected" | "superseded";

/** One special section as the admin sees it: its code and the content it shows. */
export interface ReviewSection {
  id: string;
  name: string;
  code: string;
  /** The section's content and its standard fallback, as saved in site.json. */
  content: unknown;
  fallback: unknown;
}

/** The sections as the build rendered them (prerendered HTML, en and am) plus the site's CSS. */
export interface ReviewPreview {
  sections: { id: string; html: Partial<Record<"en" | "am", string>> }[];
  css: string;
}

export interface CustomReview {
  id: string;
  projectId: string;
  ownerId: string;
  /** The site's address, for the admin's context. */
  slug: string;
  hash: string;
  status: ReviewStatus;
  sections: ReviewSection[];
  preview: ReviewPreview;
  note: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  /** When admins were emailed about it (at most one email per project an hour). */
  notifiedAt: Date | null;
  createdAt: Date;
}

export type ReviewRequest = Pick<CustomReview, "projectId" | "ownerId" | "slug" | "hash" | "sections" | "preview">;
export type DecideResult = "ok" | "not_found" | "already_reviewed";

export interface CustomReviewStore {
  find(projectId: string, hash: string): Promise<CustomReview | null>;
  /**
   * Records a request once per project and hash (`created` false when it already existed), and
   * supersedes the project's other pending requests: one open request per project. A superseded
   * request for this hash opens again.
   */
  request(input: ReviewRequest): Promise<{ review: CustomReview; created: boolean }>;
  /** Whether admins were emailed about any request of this project since then. */
  notifiedSince(projectId: string, since: Date): Promise<boolean>;
  markNotified(id: string, at: Date): Promise<void>;
  get(id: string): Promise<CustomReview | null>;
  pending(limit: number): Promise<CustomReview[]>;
  countPending(): Promise<number>;
  /** Only a pending request can be decided. */
  decide(id: string, status: "approved" | "rejected", adminId: string, note: string | null): Promise<DecideResult>;
}

export interface CustomReviewDeps {
  store: CustomReviewStore;
  /** Tells admins a new request is waiting (never fails a publish). */
  waiting?: (review: CustomReview) => Promise<void>;
}

/** Admins hear about one project at most this often. */
export const NOTIFY_EVERY_MS = 60 * 60_000;

/** Caps what one request stores: a section's prerendered HTML and the site's CSS. */
export const MAX_PREVIEW_HTML = 60_000;
export const MAX_PREVIEW_CSS = 300_000;

/** The special sections of a version, in page order, with their code. Empty when it has none. */
export function reviewSections(files: Record<string, string>): ReviewSection[] {
  let site: { pages?: { sections?: Record<string, unknown>[] }[] };
  try {
    site = JSON.parse(files["src/site.json"] ?? "{}") as typeof site;
  } catch {
    return [];
  }
  return (site.pages ?? []).flatMap((p) =>
    (p.sections ?? []).flatMap((s) => {
      if (s.type !== "custom") return [];
      const id = typeof s.id === "string" ? s.id : "";
      return [{ id, name: typeof s.name === "string" ? s.name : id, code: files[`src/custom/${id}.tsx`] ?? "", content: s.content ?? null, fallback: s.fallback ?? null }];
    }),
  );
}

/** JSON with sorted keys, so the same content always hashes the same. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .filter((k) => o[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** What an approval covers: every special section's code, content and fallback. */
export function reviewHash(sections: ReviewSection[]): string {
  return createHash("sha256").update(canonical(sections)).digest("hex");
}

/** The rendered sections from a build's pages (the first page in each language that shows one). */
export function reviewPreview(built: { path: string; data: Buffer }[], ids: string[]): ReviewPreview {
  const sections = ids.map((id) => ({ id, html: {} as Partial<Record<"en" | "am", string>> }));
  for (const f of built) {
    if (!f.path.endsWith(".html")) continue;
    const html = f.data.toString("utf8");
    const lang = /<html[^>]*\blang="(en|am)"/.exec(html)?.[1] as "en" | "am" | undefined;
    if (!lang) continue;
    for (const s of sections) {
      if (s.html[lang]) continue;
      const at = html.indexOf(`data-custom="${s.id}"`);
      if (at === -1) continue;
      const start = html.lastIndexOf("<section", at);
      const end = html.indexOf("</section>", at);
      if (start === -1 || end === -1) continue;
      s.html[lang] = html.slice(start, end + "</section>".length).slice(0, MAX_PREVIEW_HTML);
    }
  }
  const css = built
    .filter((f) => /^assets\/[^/]+\.css$/.test(f.path))
    .map((f) => f.data.toString("utf8"))
    .join("\n")
    .slice(0, MAX_PREVIEW_CSS);
  return { sections, css };
}

export type ReviewGate = "none" | "approved" | "pending" | "rejected" | "unavailable";

/**
 * Before a version with special sections goes live: approved → publish; otherwise a request is
 * recorded (admins told once) and the publish waits. Rejected stays rejected until the code or
 * content changes (a new hash, a new request).
 */
export async function reviewGate(
  deps: CustomReviewDeps | undefined,
  input: { projectId: string; ownerId: string; slug: string; files: Record<string, string>; built: { path: string; data: Buffer }[] },
): Promise<{ gate: ReviewGate; review?: CustomReview }> {
  const sections = reviewSections(input.files);
  if (sections.length === 0) return { gate: "none" };
  if (!deps) return { gate: "unavailable" };
  const hash = reviewHash(sections);
  const found = await deps.store.find(input.projectId, hash);
  if (found?.status === "approved") return { gate: "approved", review: found };
  if (found?.status === "rejected") return { gate: "rejected", review: found };
  if (found?.status === "pending") return { gate: "pending", review: found };
  const preview = reviewPreview(input.built, sections.map((s) => s.id));
  const { review, created } = await deps.store.request({ projectId: input.projectId, ownerId: input.ownerId, slug: input.slug, hash, sections, preview });
  const now = new Date();
  if (created && deps.waiting && !(await deps.store.notifiedSince(input.projectId, new Date(now.getTime() - NOTIFY_EVERY_MS)))) {
    await deps.store.markNotified(review.id, now);
    await deps.waiting(review).catch(() => undefined);
  }
  return { gate: review.status === "approved" ? "approved" : review.status === "rejected" ? "rejected" : "pending", review };
}

/** In memory (tests, e2e, development without a database). */
export class MemoryCustomReviewStore implements CustomReviewStore {
  private rows: CustomReview[] = [];

  async find(projectId: string, hash: string) {
    return this.rows.find((r) => r.projectId === projectId && r.hash === hash) ?? null;
  }

  async request(input: ReviewRequest) {
    for (const r of this.rows) if (r.projectId === input.projectId && r.hash !== input.hash && r.status === "pending") Object.assign(r, { status: "superseded", preview: { sections: [], css: "" } });
    const found = await this.find(input.projectId, input.hash);
    if (found && found.status !== "superseded") return { review: found, created: false };
    if (found) {
      Object.assign(found, { ...input, status: "pending", note: null, reviewedBy: null, reviewedAt: null, createdAt: new Date() });
      return { review: found, created: true };
    }
    const review: CustomReview = { ...input, id: randomUUID(), status: "pending", note: null, reviewedBy: null, reviewedAt: null, notifiedAt: null, createdAt: new Date() };
    this.rows.push(review);
    return { review, created: true };
  }

  async notifiedSince(projectId: string, since: Date) {
    return this.rows.some((r) => r.projectId === projectId && r.notifiedAt !== null && r.notifiedAt >= since);
  }

  async markNotified(id: string, at: Date) {
    const r = this.rows.find((x) => x.id === id);
    if (r) r.notifiedAt = at;
  }

  async get(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }

  async pending(limit: number) {
    return this.rows.filter((r) => r.status === "pending").slice(0, limit);
  }

  async countPending() {
    return this.rows.filter((r) => r.status === "pending").length;
  }

  async decide(id: string, status: "approved" | "rejected", adminId: string, note: string | null): Promise<DecideResult> {
    const r = this.rows.find((x) => x.id === id);
    if (!r) return "not_found";
    if (r.status !== "pending") return "already_reviewed";
    Object.assign(r, { status, reviewedBy: adminId, reviewedAt: new Date(), note });
    return "ok";
  }
}
