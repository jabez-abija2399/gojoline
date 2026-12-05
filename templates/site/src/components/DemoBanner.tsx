import { useSite } from "../lib/context";
import { uiText } from "../lib/i18n";
import { publishMeta } from "../lib/meta";

/**
 * Shown only on a free demo Gojoline made for a business (publishMeta.demo): says plainly that it
 * isn't the business's official site and links to Gojoline's claim page. Not dismissible: the
 * notice must stay with every page a visitor lands on.
 */
export function DemoBanner() {
  const { site, text, lang } = useSite();
  const demo = publishMeta.demo;
  if (!demo) return null;
  const name = demo.name || text(site.name);
  return (
    <aside lang={lang} className="demo-banner flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-[#14110f] px-4 py-2 text-center text-[13px] leading-snug text-white">
      <p>{uiText("demoNotice", lang).replace("{name}", name)}</p>
      <a href={demo.claimUrl} rel="nofollow noopener" className="inline-flex min-h-[32px] items-center rounded-full bg-white px-3 font-semibold text-[#14110f] underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
        {uiText("demoClaim", lang)}
      </a>
    </aside>
  );
}
