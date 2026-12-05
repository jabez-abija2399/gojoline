/** Fingerprint of what the site is built from (src/ and public/, by path, size and content). */
export function inputFingerprint(root: string, memo?: Map<string, { size: number; mtimeMs: number; hash: string }>): string;
