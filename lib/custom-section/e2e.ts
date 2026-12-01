import { MemoryCustomSectionLog } from "./log";
import type { CustomSectionPilot } from "./pilot";

const g = globalThis as unknown as { gojoE2ECustomUsers?: Set<string> };
const users = () => (g.gojoE2ECustomUsers ??= new Set());

/** e2e only: owners put in the pilot by /api/test/custom-section (the demo model can't write code). */
export function e2eCustomPilot(): CustomSectionPilot {
  return { log: new MemoryCustomSectionLog(), enabled: async (id) => users().has(id) };
}

export function joinE2ECustomPilot(userId: string): void {
  users().add(userId);
}

/** A small special section that passes the checker: a heading and a numbered list from its content. */
export const E2E_CUSTOM_CODE = `import { SectionHead, useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";

type Content = { heading: Text; steps: { title: Text }[] };

export default function RoastSteps({ content }: CustomProps<Content>) {
  const { text } = useSite();
  return (
    <div className="mx-auto max-w-3xl px-4">
      <SectionHead heading={content.heading} />
      <ol className="grid gap-3 sm:grid-cols-3">
        {content.steps.map((s, i) => (
          <li key={i} className="rounded-xl border p-4">
            <span className="font-bold">{i + 1}</span> {text(s.title)}
          </li>
        ))}
      </ol>
    </div>
  );
}
`;

const say = (en: string, am: string) => ({ en, am });

export const E2E_CUSTOM_SECTION = {
  type: "custom",
  id: "roast-steps",
  name: "Roast steps",
  content: { heading: say("How we roast", "እንዴት እንቆላለን"), steps: [{ title: say("Pick", "መምረጥ") }, { title: say("Roast", "መቁላት") }, { title: say("Brew", "ማፍላት") }] },
  fallback: { type: "steps", heading: say("How we roast", "እንዴት እንቆላለን"), items: [{ title: say("Pick", "መምረጥ") }, { title: say("Roast", "መቁላት") }, { title: say("Brew", "ማፍላት") }] },
};
