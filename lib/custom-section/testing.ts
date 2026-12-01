import { MemoryWorkspace } from "@/lib/agent/workspace";
import { textBlock, toolUseBlock } from "@/lib/providers/llm/fake";

/** Shared by the custom-section tests: a small site, a section that passes, and a workspace whose build fails on BROKEN. */
export const say = (en: string, am: string) => ({ en, am });
export const testSite = {
  name: say("Selam Coffee", "ሰላም ቡና"),
  languages: ["en", "am"],
  theme: { style: "warm" },
  pages: [
    {
      path: "/",
      title: say("Home", "መነሻ"),
      sections: [
        { type: "hero", heading: say("Selam Coffee", "ሰላም ቡና") },
        { type: "form", id: "booking" },
        { type: "cta", heading: say("Visit us", "ይጎብኙን") },
      ],
    },
  ],
};

export const goodCode = `import { useState } from "react";
import { SectionHead, buttons, useSite } from "../custom-api";
import type { CustomProps, Text } from "../custom-api";

type Content = { heading: Text; steps: { title: Text }[]; more: Text };

export default function RoastSteps({ content }: CustomProps<Content>) {
  const { text } = useSite();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <SectionHead heading={content.heading} />
      <ol>{(open ? content.steps : content.steps.slice(0, 1)).map((s, i) => <li key={i}>{text(s.title)}</li>)}</ol>
      <button type="button" className={buttons.outline} onClick={() => setOpen(!open)}>{text(content.more)}</button>
    </div>
  );
}
`;

export const goodContent = { heading: say("From bean to cup", "ከፍሬ እስከ ስኒ"), steps: [{ title: say("Pick", "መልቀም") }, { title: say("Roast", "መቁላት") }], more: say("Show all", "ሁሉንም አሳይ") };
export const fallback = { type: "steps", heading: say("From bean to cup", "ከፍሬ እስከ ስኒ"), items: [{ title: say("Pick", "መልቀም") }, { title: say("Roast", "መቁላት") }] };

export const submit = (input: Record<string, unknown>) => ({ content: [textBlock("Here it is."), toolUseBlock("submit_custom_section", { name: "Roast steps", code: goodCode, content: goodContent, fallback, ...input })] });

/** A workspace whose build fails while the code contains BROKEN (or site.json isn't JSON). */
export function workspace(extra: Record<string, string> = {}) {
  return new MemoryWorkspace({ "src/site.json": JSON.stringify(testSite, null, 2), ...extra }, (files) => {
    const code = [...files].filter(([p]) => p.startsWith("src/custom/")).map(([, c]) => c).join("\n");
    try {
      JSON.parse(files.get("src/site.json") ?? "");
    } catch {
      return { ok: false, output: "src/site.json is not valid JSON" };
    }
    return code.includes("BROKEN") ? { ok: false, output: "src/custom/roast-steps.tsx(4,1): error TS2304: Cannot find name 'BROKEN'." } : { ok: true, output: "" };
  });
}

