import { Component, type ReactNode } from "react";
import { customComponent } from "../lib/custom";
import type { CustomSection } from "../lib/types";

/**
 * A section written for this site (src/custom/<id>.tsx). The frame (anchor, spacing, page width)
 * is the template's; the code draws only what's inside. If the code fails in a visitor's browser,
 * the section disappears and the rest of the page keeps working.
 */
export function Custom({ section }: { section: CustomSection }) {
  const Code = customComponent(section.id);
  if (!Code) return null;
  return (
    <section id={section.id} data-custom={section.id} className="custom-section section">
      <div className="container-site">
        <Contained>
          <Code content={section.content} />
        </Contained>
      </div>
    </section>
  );
}

class Contained extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
