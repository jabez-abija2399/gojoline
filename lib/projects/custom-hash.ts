import { reviewHash, reviewSections } from "@/lib/custom-section/review";

/** The special sections' review hash of a version's files, or null when it has none (stored as project_versions.custom_hash). */
export function versionCustomHash(files: Record<string, string>): string | null {
  const sections = reviewSections(files);
  return sections.length ? reviewHash(sections) : null;
}
