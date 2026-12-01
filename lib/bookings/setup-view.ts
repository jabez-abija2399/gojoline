import "server-only";
import { services } from "@/lib/server/services";
import type { BookingServiceInput, BookingSettings } from "./settings";
import type { BookingService } from "./settings";
import { suggestServices } from "./suggest";

/** What the dashboard's booking setup shows (rendered on the server, refreshed after a save). */
export interface BookingSetupView {
  settings: BookingSettings;
  services: BookingService[];
  saved: boolean;
  /** The site is live, and its live version has a booking section. */
  live: boolean;
  onSite: boolean;
  /** Services found on the live site to start from. */
  suggestions: BookingServiceInput[];
  /** The owner's opening hours (Business info), to copy as booking hours. */
  openingHours: Partial<Record<string, { open: string; close: string } | null>> | null;
  /** Phones blocked from booking (last 9 digits). */
  blocked: string[];
}

/** A published version never changes: what it says about bookings is kept per server. */
const fromVersion = new Map<string, { onSite: boolean; suggestions: BookingServiceInput[] }>();

/** Owner-scoped (null when the project isn't this owner's). */
export async function bookingSetupView(ownerId: string, projectId: string): Promise<BookingSetupView | null> {
  const svc = services();
  const [setup, site, settings, blocked] = await Promise.all([
    svc.bookings.getSetup(ownerId, projectId),
    svc.publish?.sites.getByProject(ownerId, projectId) ?? null,
    svc.siteSettings.get(ownerId, projectId).catch(() => null),
    svc.bookings.blocked(ownerId, projectId),
  ]);
  if (!setup) return null;
  const live = site?.status === "published" && site.publishedVersion != null;
  let version = live ? fromVersion.get(`${projectId}:${site.publishedVersion}`) : undefined;
  if (live && !version && svc.builder) {
    const json = await svc.builder.store.versionFile(ownerId, projectId, site.publishedVersion!, "src/site.json").catch(() => null);
    version = { onSite: Boolean(json && /"type"\s*:\s*"booking"/.test(json)), suggestions: suggestServices(json) };
    if (json !== null) {
      if (fromVersion.size > 500) fromVersion.delete(fromVersion.keys().next().value!);
      fromVersion.set(`${projectId}:${site.publishedVersion}`, version);
    }
  }
  return {
    settings: setup.settings,
    services: setup.services,
    saved: setup.saved,
    live,
    onSite: version?.onSite ?? false,
    suggestions: version?.suggestions ?? [],
    openingHours: (settings?.business?.hours as BookingSetupView["openingHours"]) ?? null,
    blocked,
  };
}
