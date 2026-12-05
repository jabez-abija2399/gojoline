import { useSite } from "../lib/context";
import { publishMeta } from "../lib/meta";
import type { Lang } from "../lib/types";

// Kept here, not in the shared strings: only demo builds carry this component (Shell.tsx).
const TEXT: Record<Lang, { notice: string; claim: string }> = {
  en: { notice: "Free demo made by Gojoline for {name}. Not the official website of {name}.", claim: "This is my business" },
  am: { notice: "ጎጆላይን ለ{name} የሠራው ነፃ ናሙና ድረ-ገጽ ነው። የ{name} ይፋዊ ድረ-ገጽ አይደለም።", claim: "ይህ የእኔ ንግድ ነው" },
};

// Inline styles: Gojoline's notice, not the site's theme, and no stylesheet rule can hide or restyle it.
const BAR: React.CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "0.25rem 0.75rem", padding: "0.5rem 1rem", background: "#121212", color: "#fff", fontSize: "14px", lineHeight: 1.45, textAlign: "center", visibility: "visible", opacity: 1, position: "relative", zIndex: 1 };
const LINK: React.CSSProperties = { display: "inline-flex", alignItems: "center", minHeight: "44px", padding: "0 1rem", borderRadius: "999px", background: "#fff", color: "#121212", fontWeight: 600, textDecoration: "underline", textUnderlineOffset: "2px" };

/**
 * Shown only on a free demo Gojoline made for a business (publishMeta.demo): says plainly that it
 * isn't the business's official site and links to Gojoline's claim page in the page's language.
 * Not dismissible: the notice stays with every page a visitor lands on.
 */
export function DemoBanner() {
  const { site, text, lang } = useSite();
  const demo = publishMeta.demo;
  if (!demo) return null;
  const name = demo.name || text(site.name);
  const href = demo.claimUrl.replace(/\/(en|am)\/claim\//, `/${lang}/claim/`);
  return (
    <aside lang={lang} className="demo-banner" style={BAR}>
      <p style={{ margin: 0 }}>{TEXT[lang].notice.replaceAll("{name}", name)}</p>
      <a href={href} rel="nofollow noopener" className="demo-banner-link" style={LINK}>
        {TEXT[lang].claim}
      </a>
    </aside>
  );
}
