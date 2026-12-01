import { MAX_PACK_BYTES } from "@/deploy/server/runner/lib";
import type { PublishFile } from "@/lib/providers/publish/types";
import { MAX_FILE_BYTES } from "@/lib/publish/scan";

/** Most files a publish takes from a build; a build with more fails (never a silent cut). */
export const MAX_BUILT_FILES = 500;
/** Most bytes a build may hand to a publish (the runner's archive cap; the scan's 15 MB cap comes after). */
export const MAX_BUILT_BYTES = MAX_PACK_BYTES;

/** A build that made more files than a site may publish. */
export class TooManyFiles extends Error {
  constructor(readonly count: number) {
    super("too_many_files");
  }
}

/** What the owner's build log says for a build with too many files (the agent reads it too). */
export const tooManyFilesOutput = (count: number) => `The built site has ${count} files; at most ${MAX_BUILT_FILES} can be published. Use fewer pages or photos.`;

/** The build output as publish files: regular files under dist/, paths relative to it. Throws on a repeated path or too many files. */
export function distFromArchive(entries: { path: string; data: Buffer }[]): PublishFile[] {
  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.path)) throw new Error("archive: repeated path");
    seen.add(e.path);
  }
  const files = entries.filter((e) => e.path.startsWith("dist/") && e.path.length > 5);
  if (files.length > MAX_BUILT_FILES) throw new TooManyFiles(files.length);
  return files.map((e) => ({ path: e.path.slice(5), data: e.data }));
}

/**
 * The fallback's file list (`find dist -type f -printf "%s %p\n"`): checked before anything is
 * read. Throws TooManyFiles, or `site_too_large` for a file over the scan's cap or a total over
 * MAX_BUILT_BYTES.
 */
export function checkedListing(listing: string): string[] {
  const entries = listing
    .split("\n")
    .map((s) => /^(\d+) (dist\/.+)$/.exec(s.trim()))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ size: Number(m[1]), path: m[2]! }));
  if (entries.length > MAX_BUILT_FILES) throw new TooManyFiles(entries.length);
  if (entries.some((e) => e.size > MAX_FILE_BYTES) || entries.reduce((n, e) => n + e.size, 0) > MAX_BUILT_BYTES) throw new Error("site_too_large");
  return entries.map((e) => e.path);
}

/** Runs `fn` over `items`, at most `limit` at a time, keeping their order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
