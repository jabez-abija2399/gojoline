import type { Site } from "@/lib/sites/types";

/** How long a demo stays up after it is first published or extended. */
export const DEMO_DAYS = 7;

export interface DemoClaim {
  id: string;
  siteId: string;
  name: string;
  phone: string;
  note: string | null;
  lang: "en" | "am";
  status: "new" | "done";
  createdAt: Date;
}

export interface DemoSite {
  site: Site;
  projectName: string;
  claims: DemoClaim[];
}

/** Demo sites and their claims (admins and the public claim page only; never owner-scoped). */
export interface DemoStore {
  /** Sets when a demo rests (first publish, or an admin's extension). */
  setUntil(siteId: string, until: Date): Promise<void>;
  /** The published demo at this address, for the public claim page (null for anything else). */
  bySlug(slug: string): Promise<{ site: Site; projectName: string } | null>;
  /** Every demo site with its project name and claims, newest first. */
  list(limit: number): Promise<DemoSite[]>;
  /** Live demos whose time ran out and that aren't resting yet. */
  expired(now: Date): Promise<Site[]>;
  addClaim(input: Omit<DemoClaim, "id" | "status" | "createdAt">): Promise<DemoClaim>;
  /** Claims on this site since then, from this number when given (caps against spam). */
  recentClaims(siteId: string, since: Date, phone?: string): Promise<number>;
  /** Deletes claims older than this (personal details aren't kept forever). */
  purgeClaims(before: Date): Promise<number>;
  /** Claims nobody has called back yet (the admin tab's badge). */
  newClaims(): Promise<number>;
  markClaim(claimId: string, status: DemoClaim["status"]): Promise<void>;
  /** A verified Gojoline account by email or phone (the account a demo is given to). */
  findAccount(emailOrPhone: string): Promise<{ id: string } | null>;
  /**
   * Gives the demo's project to another account, in one transaction: the demo site's record goes
   * (its forms and claims with it; the new owner publishes at an address of their own) and the
   * project, its versions, chat, photos, settings and card become theirs. False when the site
   * isn't a demo any more or the project moved meanwhile.
   */
  giveProject(siteId: string, fromOwnerId: string, toOwnerId: string): Promise<boolean>;
}
