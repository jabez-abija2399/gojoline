// First step of a build: what it is built from, before anything is read. The copy for the
// builder's preview (scripts/preview-snapshot.mjs) carries this, so a file changed while the build
// ran makes that copy out of date instead of being counted as built.
import { writeFileSync } from "node:fs";
import { inputFingerprint } from "./preview-fingerprint.mjs";

if (!process.env.VITE_SITE_ID) writeFileSync(".gojo-preview-inputs", inputFingerprint("."));
