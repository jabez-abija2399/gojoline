/**
 * Install steps name the iPhone's own buttons ("Share", "Add to Home Screen", Safari). iOS has no
 * Amharic, so the owner sees them in English and the Amharic steps quote them as they appear; each
 * run of Latin letters is marked lang="en" so screen readers say it in English (harmless in English).
 */
export function UiWords({ text }: { text: string }) {
  const parts = text.split(/([A-Za-z](?:[A-Za-z ]*[A-Za-z])?)/);
  return <>{parts.map((p, i) => (i % 2 === 1 ? <span key={i} lang="en">{p}</span> : p))}</>;
}
