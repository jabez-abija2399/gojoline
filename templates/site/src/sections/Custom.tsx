import { Component, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { customComponent } from "../lib/custom";
import { allowedFor, domViolations } from "../lib/custom-guard";
import { useSite } from "../lib/context";
import { reportCustomFallback } from "../lib/live";
import type { CustomSection, Section } from "../lib/types";
import { sectionComponents, type SectionProps } from "./components";

/**
 * A section written for this site (src/custom/<id>.tsx). The frame (anchor, spacing, page width,
 * the gap between its heading and body) is the template's; the code draws only what's inside.
 * The frame watches what the code shows: any text or link that isn't the section's own content
 * (lib/custom-guard.ts), or an error, and the writer's standard fallback (kept in site.json) takes
 * its place, and the site reports it. If its script didn't load, the prerendered markup stays.
 */
export function Custom({ section, first, eager }: SectionProps<CustomSection>) {
  const Code = customComponent(section.id);
  const fallback = <Fallback section={section} first={first} eager={eager} />;
  if (!Code) return <Kept id={section.id}>{fallback}</Kept>;
  return (
    <Contained fallback={fallback} id={section.id}>
      <Guarded section={section} Code={Code} fallback={fallback} />
    </Contained>
  );
}

function Guarded({ section, Code, fallback }: { section: CustomSection; Code: ComponentType<{ content: CustomSection["content"] }>; fallback: ReactNode }) {
  const { href, lang, site } = useSite();
  const ref = useRef<HTMLElement>(null);
  const [broken, setBroken] = useState(false);
  // href follows the page language: the allowed links are worked out again only when it changes.
  const allowed = useMemo(() => allowedFor(section, href, site.business), [section, lang, site.business]);
  useEffect(() => {
    const root = ref.current;
    if (!root || broken) return;
    const check = () => {
      if (domViolations(root, allowed).length === 0) return;
      setBroken(true);
      reportCustomFallback(section.id);
    };
    check();
    const watch = new MutationObserver(check);
    watch.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
    return () => watch.disconnect();
  }, [allowed, broken, section.id]);
  if (broken) return <>{fallback}</>;
  return (
    <section ref={ref} id={section.id} data-custom={section.id} className="custom-section section">
      <div className="container-site flex flex-col gap-8 md:gap-10">
        <Code content={section.content} />
      </div>
    </section>
  );
}

function Fallback({ section, first, eager }: SectionProps<CustomSection>) {
  const standard = section.fallback;
  if (!standard) return null;
  const Standard = sectionComponents[standard.type] as ComponentType<SectionProps<Section>>;
  return <Standard section={{ ...standard, id: standard.id ?? section.id } as Section} first={first} eager={eager} />;
}

/**
 * In the browser, a custom section whose script didn't load keeps the prerendered markup (the same
 * HTML, so the page hydrates without a mismatch); with nothing prerendered, the fallback shows.
 */
function Kept({ id, children }: { id: string; children: ReactNode }) {
  const html = typeof document === "undefined" ? undefined : document.querySelector(`[data-custom="${id}"]`)?.innerHTML;
  if (html === undefined) return <>{children}</>;
  return <section id={id} data-custom={id} className="custom-section section" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}

class Contained extends Component<{ children: ReactNode; fallback: ReactNode; id: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    reportCustomFallback(this.props.id);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
