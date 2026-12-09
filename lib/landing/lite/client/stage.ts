import { clearLandingPrompt, saveLandingPrompt } from "@/components/builder/start-prompt";
import type { SiteLanguages } from "@/components/builder/language-choice";
import { stickyStart } from "@/components/landing/sticky-start";
import { CHIPS_PER_SET } from "@/lib/landing/chips";
import { LITE_DATA_ID, type LiteData } from "../data";
import { setAttr, setHidden } from "./dom";

/**
 * The top of the landing page (hero-start.tsx without React): the trade chips fill the box with
 * an example and show that business's site; the box keeps the description while the visitor signs
 * in; on phones a bottom button brings the box back once it has scrolled away.
 */
export function stage() {
  const data = readData();
  const form = document.querySelector<HTMLFormElement>("form[data-stage-form]");
  const box = document.querySelector<HTMLTextAreaElement>("#hero-prompt");
  // A description from an earlier visit to this page is dropped: only this visit's counts.
  clearLandingPrompt();
  if (!form || !box) return;
  const sites = data?.sites ?? [];
  const all = <T extends HTMLElement>(sel: string) => [...document.querySelectorAll<T>(sel)];
  const figure = document.querySelector<HTMLElement>("[data-stage-figure]");
  const status = document.querySelector<HTMLElement>("[data-stage-status]");
  let index = 0;

  /** The empty box shows the picked business's example; typing hides it. */
  const examples = () => {
    for (const p of all("[data-stage-example]")) setHidden(p, !!box.value || Number(p.dataset.stageExample) !== index);
  };

  function pick(i: number) {
    const s = sites[i];
    if (!s) return;
    index = i;
    // Never replace the visitor's own words: only an empty box or an earlier example.
    const fill = !box!.value.trim() || sites.some((x) => x.prompt === box!.value);
    if (fill) box!.value = s.prompt;
    for (const chip of all("[data-stage-chip]")) setAttr(chip, "aria-pressed", String(Number(chip.dataset.stageChip) === i));
    for (const mock of all("[data-stage-mock]")) setHidden(mock, Number(mock.dataset.stageMock) !== i);
    if (figure) setAttr(figure, "aria-label", s.figure);
    if (status) status.textContent = fill ? s.picked : s.kept;
    examples();
  }

  for (const chip of all("[data-stage-chip]")) chip.addEventListener("click", () => pick(Number(chip.dataset.stageChip)));
  // "More examples" (tablet width up): the next set of chips; phones swipe through them all.
  let set = 0;
  const chips = all("[data-stage-chip]");
  const sets = Math.ceil(chips.length / CHIPS_PER_SET);
  document.querySelector("[data-stage-shuffle]")?.addEventListener("click", () => {
    set = (set + 1) % sets;
    const shown: string[] = [];
    for (const chip of chips) {
      const on = Math.floor(Number(chip.dataset.stageChip) / CHIPS_PER_SET) === set;
      chip.toggleAttribute("data-off", !on);
      if (on) shown.push(chip.textContent?.trim() ?? "");
    }
    if (status && data) status.textContent = data.setShown.replace("{list}", shown.join(", "));
  });
  box.addEventListener("input", examples);
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) form.requestSubmit();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const locale = document.documentElement.lang === "am" ? "am" : "en";
    const next = `/${locale}/build`;
    const checked = form.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.value ?? locale;
    const languages = checked.split("+").filter((l): l is "en" | "am" => l === "en" || l === "am") as SiteLanguages;
    const text = box.value;
    if (text.trim()) saveLandingPrompt({ text, languages: languages.length ? languages : [locale] });
    location.assign(form.hasAttribute("data-signed-in") ? next : `/${locale}/sign-in?next=${next}`);
  });

  // The closing band's box (final-start.tsx): the same hand-off, in the page's language.
  const final = document.querySelector<HTMLFormElement>("form[data-final-start]");
  final?.addEventListener("submit", (e) => {
    e.preventDefault();
    const locale = document.documentElement.lang === "am" ? "am" : "en";
    const next = `/${locale}/build`;
    const text = final.querySelector("textarea")?.value ?? "";
    if (text.trim()) saveLandingPrompt({ text, languages: [locale] });
    location.assign(final.hasAttribute("data-signed-in") ? next : `/${locale}/sign-in?next=${next}`);
  });
  final?.querySelector("textarea")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) final.requestSubmit();
  });

  const sticky = document.querySelector<HTMLAnchorElement>("[data-sticky-start]");
  if (sticky) {
    stickyStart(form, (on) => setHidden(sticky, !on));
    sticky.addEventListener("click", (e) => {
      e.preventDefault();
      box.scrollIntoView({ block: "center" });
      box.focus({ preventScroll: true });
    });
  }
  // The box may hold words the browser kept from before (back button): the example steps aside.
  examples();
}

function readData(): LiteData | null {
  try {
    const raw = document.getElementById(LITE_DATA_ID)?.textContent;
    return raw ? (JSON.parse(raw) as LiteData) : null;
  } catch {
    return null;
  }
}
