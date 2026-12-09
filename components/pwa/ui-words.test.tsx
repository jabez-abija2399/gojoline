import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { am } from "@/lib/i18n/messages/am";
import { UiWords } from "./ui-words";

describe("UiWords", () => {
  it("marks the iPhone's English button names in the Amharic install steps as English", () => {
    const html = renderToStaticMarkup(<UiWords text={am.pwa.iosSteps} />);
    expect(html).toContain('<span lang="en">Safari</span>');
    expect(html).toContain('<span lang="en">Share</span>');
    expect(html).toContain('<span lang="en">Add to Home Screen</span>');
    // Every Latin word is inside a lang="en" span; the Amharic around it is untouched.
    expect(html.replace(/<span lang="en">[^<]*<\/span>/g, "")).not.toMatch(/[A-Za-z]/);
    expect(html).toContain("ይጫኑ።");
  });

  it("leaves text without Latin letters as it is", () => {
    expect(renderToStaticMarkup(<UiWords text="ይጫኑ።" />)).toBe("ይጫኑ።");
  });
});
