import { randomUUID } from "node:crypto";
import { parseContact } from "@/lib/contact";
import type { MemoryProjectStore } from "@/lib/projects/memory-store";
import type { MemorySiteStore } from "@/lib/sites/memory-store";
import type { DemoClaim, DemoStore } from "./types";

/** Development and test stand-in over the memory site and project stores. */
export class MemoryDemoStore implements DemoStore {
  readonly claims: DemoClaim[] = [];
  /** Verified accounts by email or E.164 phone (tests add them). */
  readonly accounts = new Map<string, string>();
  constructor(
    private sites: MemorySiteStore,
    private projects: MemoryProjectStore,
  ) {}

  private demos() {
    return [...this.sites.all()].filter((s) => s.demoUntil);
  }
  private nameOf(projectId: string) {
    const owner = this.projects.ownerOf(projectId);
    return owner ? this.projects.getProject(owner, projectId).then((p) => p?.name ?? "") : Promise.resolve("");
  }

  async setUntil(siteId: string, until: Date) {
    const s = await this.sites.byId(siteId);
    if (s?.demoUntil) s.demoUntil = until;
  }
  async bySlug(slug: string) {
    const site = this.demos().find((s) => s.slug === slug && s.status === "published");
    return site ? { site, projectName: await this.nameOf(site.projectId) } : null;
  }
  async list(limit: number) {
    const demos = this.demos().reverse().slice(0, limit);
    return Promise.all(demos.map(async (site) => ({ site, projectName: await this.nameOf(site.projectId), claims: this.claims.filter((c) => c.siteId === site.id).reverse() })));
  }
  async expired(now: Date) {
    return this.demos().filter((s) => s.status === "published" && !s.offlineAt && s.demoUntil! < now).sort((a, b) => +a.demoUntil! - +b.demoUntil!);
  }
  async addClaim(input: Omit<DemoClaim, "id" | "status" | "createdAt">) {
    const claim: DemoClaim = { ...input, id: randomUUID(), status: "new", createdAt: new Date() };
    this.claims.push(claim);
    return claim;
  }
  async recentClaims(siteId: string, since: Date, phone?: string) {
    return this.claims.filter((c) => c.siteId === siteId && c.createdAt >= since && (!phone || c.phone === phone)).length;
  }
  async purgeClaims(before: Date) {
    const keep = this.claims.filter((c) => c.createdAt >= before);
    const n = this.claims.length - keep.length;
    this.claims.splice(0, this.claims.length, ...keep);
    return n;
  }
  async newClaims() {
    return this.claims.filter((c) => c.status === "new").length;
  }
  async markClaim(claimId: string, status: DemoClaim["status"]) {
    const c = this.claims.find((x) => x.id === claimId);
    if (c) c.status = status;
  }
  async findAccount(emailOrPhone: string) {
    const contact = parseContact(emailOrPhone);
    const id = contact ? this.accounts.get(contact.value) : undefined;
    return id ? { id } : null;
  }
  async giveProject(siteId: string, fromOwnerId: string, toOwnerId: string) {
    const site = await this.sites.byId(siteId);
    if (!site || site.ownerId !== fromOwnerId || !site.demoUntil || site.status === "taken_down" || this.projects.ownerOf(site.projectId) !== fromOwnerId) return false;
    this.sites.drop(site.projectId);
    this.claims.splice(0, this.claims.length, ...this.claims.filter((c) => c.siteId !== siteId));
    this.projects.giveTo(site.projectId, toOwnerId);
    return true;
  }
}
