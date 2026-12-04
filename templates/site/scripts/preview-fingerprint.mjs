// What the site is built from: every file under src/ and public/ by path, size and content.
// Content, not file times: opening the builder writes the same files again (with new times), and
// that must not make the last build look out of date. The builder's preview
// (scripts/preview-from-build.ts) shows the last build only while this still matches.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const DIRS = ["src", "public"];

/**
 * @param {string} root
 * @param {Map<string, {size: number, mtimeMs: number, hash: string}>} [memo] Hashes kept between
 *   calls: a file is read again only when its size or time changed.
 * @returns {string}
 */
export function inputFingerprint(root, memo) {
  const lines = [];
  const walk = (dir, rel) => {
    let names;
    try {
      names = readdirSync(dir).sort();
    } catch {
      return;
    }
    for (const name of names) {
      const full = join(dir, name);
      const path = `${rel}/${name}`;
      const st = statSync(full, { throwIfNoEntry: false });
      if (!st) continue;
      if (st.isDirectory()) {
        walk(full, path);
        continue;
      }
      let known = memo?.get(path);
      if (!known || known.size !== st.size || known.mtimeMs !== st.mtimeMs) {
        let hash = "";
        try {
          hash = createHash("sha1").update(readFileSync(full)).digest("hex");
        } catch {
          continue;
        }
        known = { size: st.size, mtimeMs: st.mtimeMs, hash };
        memo?.set(path, known);
      }
      lines.push(`${path}\t${st.size}\t${known.hash}`);
    }
  };
  for (const d of DIRS) walk(join(root, d), d);
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}
