// What the site is built from: every file under src/, public/ and scripts/ and the template's
// build files, by path, size and content.
// Content, not file times: opening the builder writes the same files again (with new times), and
// that must not make the last build look out of date. The builder's preview
// (scripts/preview-from-build.ts) shows the last build only while this still matches.
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const DIRS = ["src", "public", "scripts"];
/** Template files outside those folders that also shape the build. */
const FILES = ["index.html", "utility.html", "vite.config.ts", "package.json"];
/** A file changed within this long may change again within the same second (file times through
 * tar are whole seconds): its hash is never taken from the memo ("racy git"). */
const RACY_MS = 2000;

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
      // Links are never followed (a loop would never end) and never count as site files.
      const st = lstatSync(full, { throwIfNoEntry: false });
      if (!st || st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        walk(full, path);
        continue;
      }
      let known = memo?.get(path);
      if (!known || known.size !== st.size || known.mtimeMs !== st.mtimeMs || Date.now() - st.mtimeMs < RACY_MS) {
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
  for (const f of FILES) {
    const full = join(root, f);
    const st = lstatSync(full, { throwIfNoEntry: false });
    if (!st?.isFile()) continue;
    lines.push(`${f}\t${st.size}\t${createHash("sha1").update(readFileSync(full)).digest("hex")}`);
  }
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}
