// Exit 0 when the builder's preview copy was built from exactly what the workspace holds now.
import { existsSync, readFileSync } from "node:fs";
import { inputFingerprint } from "./preview-fingerprint.mjs";

let built = "";
try {
  if (existsSync(".gojo-preview/index.html")) built = readFileSync(".gojo-preview/.built", "utf8").trim();
} catch {
  built = "";
}
process.exit(built && built === inputFingerprint(".") ? 0 : 1);
