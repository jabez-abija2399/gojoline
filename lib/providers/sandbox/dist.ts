import type { PublishFile } from "@/lib/providers/publish/types";

/** Most files a publish takes from a build (the first 500, as always). */
export const MAX_BUILT_FILES = 500;

/** The build output as publish files: regular files under dist/, paths relative to it. Throws on a repeated path. */
export function distFromArchive(entries: { path: string; data: Buffer }[]): PublishFile[] {
  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.path)) throw new Error("archive: repeated path");
    seen.add(e.path);
  }
  return entries
    .filter((e) => e.path.startsWith("dist/") && e.path.length > 5)
    .slice(0, MAX_BUILT_FILES)
    .map((e) => ({ path: e.path.slice(5), data: e.data }));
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
