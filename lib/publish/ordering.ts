/**
 * Medicines are never sold from a site's basket (advertising and selling them online isn't
 * allowed): publishing stops when ordering is on for a pharmacy or for priced medicines.
 * The agent is told the same; this is the check that doesn't rely on it.
 */
const MEDICINE = /\b(pharmac(y|ies|ist)|drug ?store|medicines?|prescriptions?|antibiotics?|painkillers?|tablets?|capsules?|syrups?)\b|ፋርማሲ|መድኃኒት|መድሃኒት|ኪኒን|የሐኪም ማዘዣ/i;

export function orderingRestricted(siteJson: string): boolean {
  let site: { ordering?: { enabled?: unknown }; name?: unknown; tagline?: unknown; pages?: unknown };
  try {
    site = JSON.parse(siteJson);
  } catch {
    return false;
  }
  if (site?.ordering?.enabled !== true) return false;
  // The business itself, and every priced item a visitor could add to the basket.
  const words: string[] = [];
  const text = (v: unknown) => {
    if (v && typeof v === "object") for (const s of Object.values(v as Record<string, unknown>)) if (typeof s === "string") words.push(s);
  };
  text(site.name);
  text(site.tagline);
  for (const page of Array.isArray(site.pages) ? site.pages : []) {
    for (const s of Array.isArray((page as { sections?: unknown }).sections) ? ((page as { sections: unknown[] }).sections) : []) {
      const sec = s as { categories?: { items?: { name?: unknown; price?: unknown }[] }[]; items?: { title?: unknown; price?: unknown }[] };
      for (const c of sec.categories ?? []) for (const it of c.items ?? []) if (it.price) text(it.name);
      for (const it of sec.items ?? []) if (it.price) text(it.title);
    }
  }
  return words.some((w) => MEDICINE.test(w));
}
