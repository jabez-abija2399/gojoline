/** A saved version as the builder lists it, newest first. */
export interface VersionRef {
  number: number;
  summary: string;
}

const RESTORE = /^restore:(\d+)$/;

/** The version whose files this one has: bringing back version 3 makes a copy of 3 (followed through copies of copies). */
function source(n: number, byNumber: Map<number, string>): number {
  for (let i = 0; i < 50; i++) {
    const from = RESTORE.exec(byNumber.get(n) ?? "")?.[1];
    if (!from || !byNumber.has(Number(from))) return n;
    n = Number(from);
  }
  return n;
}

/**
 * Whether the live site is behind the newest saved version: the owner has changes that aren't
 * published yet. False when nothing is live (the top bar already says "Not published yet").
 * Bringing back the live version (Undo, or restore) makes a new version with the same files:
 * that is not a change to publish.
 */
export function hasUnpublishedChanges(versions: readonly VersionRef[], liveVersion: number | null): boolean {
  const newest = versions[0];
  if (!newest || liveVersion === null) return false;
  if (newest.number === liveVersion) return false;
  const byNumber = new Map(versions.map((v) => [v.number, v.summary]));
  return source(newest.number, byNumber) !== source(liveVersion, byNumber);
}
