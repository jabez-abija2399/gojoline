import { Component, type ComponentType, type ReactNode } from "react";
import { customComponent } from "../lib/custom";
import type { CustomSection, Section } from "../lib/types";
import { sectionComponents, type SectionProps } from "./components";

/**
 * A section written for this site (src/custom/<id>.tsx). The frame (anchor, spacing, page width,
 * the gap between its heading and body) is the template's; the code draws only what's inside.
 * If the code fails in a visitor's browser, the section's standard fallback (the writer's closest
 * standard section, kept in site.json) takes its place; if its script didn't load, the
 * prerendered markup stays as it was (still readable, just not interactive).
 */
export function Custom({ section, first, eager }: SectionProps<CustomSection>) {
  const Code = customComponent(section.id);
  const fallback = <Fallback section={section} first={first} eager={eager} />;
  if (!Code) return <Kept id={section.id}>{fallback}</Kept>;
  return (
    <Contained fallback={fallback}>
      <section id={section.id} data-custom={section.id} className="custom-section section">
        <div className="container-site flex flex-col gap-8 md:gap-10">
          <Code content={section.content} />
        </div>
      </section>
    </Contained>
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

class Contained extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
