import { BUILD_CYCLE_MS } from "@/components/landing/build-timeline";
import { clearLandingPrompt, saveLandingPrompt } from "@/components/builder/start-prompt";
import type { SiteLanguages } from "@/components/builder/language-choice";
import { LITE_DATA_ID, type LiteData } from "../data";
import { liveBuild } from "./build";
import { setAttr, setHidden } from "./dom";
import { lessMotion } from "./motion";

/**
 * The top of the landing page (landing-stage.tsx without React): pick a kind of business and
 * the builder plays a real build for it; it plays by itself while on screen until the visitor
 * takes over or pauses it; the prompt box below is filled in, ready to build.
 */
export function stage() {
  const data = readData();
  const figure = document.querySelector<HTMLElement>("[data-stage-figure]");
  const form = document.querySelector<HTMLFormElement>("form[data-stage-form]");
  const box = document.querySelector<HTMLTextAreaElement>("#hero-prompt");
  // A description from an earlier visit to this page is dropped: only this visit's counts.
  clearLandingPrompt();
  if (form && box) promptBox(form, box, data);
  if (!data || !figure) return;
  const sites = data.sites;
  const all = <T extends HTMLElement>(sel: string) => [...document.querySelectorAll<T>(sel)];
  const select = document.querySelector<HTMLSelectElement>("[data-stage-select]");
  const pause = document.querySelector<HTMLButtonElement>("[data-stage-pause]");
  const status = document.querySelector<HTMLElement>("[data-stage-status]");
  const root = figure.querySelector<HTMLElement>("[data-lb]");

  let index = 0;
  let picked: number | null = null;
  let auto = false;
  let autoStarted = false;
  let inView = false;
  let tick = 0;
  let run = 0;
  let barKey = "";
  let timers: ReturnType<typeof setTimeout>[] = [];
  const build = root ? liveBuild(root, sites, () => setAuto(false)) : null;

  function render() {
    const s = sites[index]!;
    if (select) select.value = String(index);
    for (const icon of all("[data-stage-icon]")) icon.classList.toggle("hidden", Number(icon.dataset.stageIcon) !== index);
    // The playing chip's timer line restarts with each business, each return to view and each tab return.
    const key = `${run}-${tick}-${inView}`;
    for (const chip of all<HTMLButtonElement>("[data-stage-chip]")) {
      const i = Number(chip.dataset.stageChip);
      setAttr(chip, "aria-pressed", String(i === index));
      let bar = chip.querySelector<HTMLElement>("[data-stage-bar]");
      if (!bar) continue;
      const playing = auto && i === index;
      if (playing && key !== barKey) {
        const fresh = bar.cloneNode(true) as HTMLElement;
        bar.replaceWith(fresh);
        bar = fresh;
      }
      setHidden(bar, !playing);
      const state = inView ? "running" : "paused";
      if (bar.style.animationPlayState !== state) bar.style.animationPlayState = state;
    }
    barKey = key;
    if (pause) {
      pause.classList.toggle("invisible", !(autoStarted && picked === null));
      setAttr(pause, "aria-pressed", String(!auto));
      pause.querySelector("[data-stage-playing]")?.classList.toggle("hidden", !auto);
      pause.querySelector("[data-stage-paused]")?.classList.toggle("hidden", auto);
    }
    if (status && status.textContent !== (picked === null ? "" : s.picked)) status.textContent = picked === null ? "" : s.picked;
    setAttr(figure!, "aria-label", s.figure);
    examples(index);
    arm();
  }

  /** While playing and on screen: the next business after one whole build. */
  function arm() {
    timers.forEach(clearTimeout);
    timers = [];
    if (!auto || !inView) return;
    // Fetch the next business's picture a second early, so it's there when it swaps in.
    const next = sites[(index + 1) % sites.length]!;
    timers.push(
      setTimeout(() => {
        new Image().src = next.prefetch;
      }, BUILD_CYCLE_MS - 1200),
      setTimeout(() => {
        // A hidden tab waits; the timer starts again (full length) when it is shown.
        if (document.hidden) {
          const back = () => {
            document.removeEventListener("visibilitychange", back);
            tick += 1;
            render();
          };
          document.addEventListener("visibilitychange", back);
          return;
        }
        show((index + 1) % sites.length);
      }, BUILD_CYCLE_MS),
    );
  }

  function show(i: number) {
    index = i;
    run += 1;
    build?.play(i);
    render();
  }

  function setAuto(on: boolean) {
    auto = on;
    render();
  }

  function pick(i: number) {
    auto = false;
    picked = i;
    // Never replace the visitor's own words: only an empty box or an earlier example.
    if (box && (!box.value.trim() || sites.some((x) => x.prompt === box.value))) box.value = sites[i]!.prompt;
    show(i);
  }

  select?.addEventListener("change", () => pick(Number(select.value)));
  for (const chip of all("[data-stage-chip]")) chip.addEventListener("click", () => pick(Number(chip.dataset.stageChip)));
  pause?.addEventListener("click", () => setAuto(!auto));

  // Autoplay only for people who haven't asked for less motion, and only while it can be seen.
  if (lessMotion()) return;
  // Data saver or a slow connection: no autoplay (each business is a new picture).
  const conn = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData || /(^|-)2g|3g/.test(conn?.effectiveType ?? "")) return;
  new IntersectionObserver(
    ([e]) => {
      inView = !!e?.isIntersecting;
      render();
    },
    { threshold: 0.15 },
  ).observe(figure);
  // Starts once the page has finished loading (no animation work while it starts up).
  const begin = () =>
    setTimeout(() => {
      auto = true;
      autoStarted = true;
      // The live build plays for the business on screen first.
      show(index);
    }, 1500);
  if (document.readyState === "complete") begin();
  else addEventListener("load", begin, { once: true });
}

function readData(): LiteData | null {
  try {
    const raw = document.getElementById(LITE_DATA_ID)?.textContent;
    return raw ? (JSON.parse(raw) as LiteData) : null;
  } catch {
    return null;
  }
}

/** The empty box shows the picked business's example; typing hides it. */
let examples: (index: number) => void = () => undefined;

/**
 * The description box: the example shows while it's empty, idea chips fill it, Ctrl/Cmd+Enter
 * sends it, and sending keeps it (start-prompt.ts) while the visitor signs in.
 */
function promptBox(form: HTMLFormElement, box: HTMLTextAreaElement, data: LiteData | null) {
  let current = 0;
  examples = (index) => {
    current = index;
    for (const p of document.querySelectorAll<HTMLElement>("[data-stage-example]")) setHidden(p, !!box.value || Number(p.dataset.stageExample) !== current);
  };
  box.addEventListener("input", () => examples(current));
  box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) form.requestSubmit();
  });
  for (const idea of document.querySelectorAll<HTMLButtonElement>("[data-stage-idea]"))
    idea.addEventListener("click", () => {
      const s = data?.sites[Number(idea.dataset.stageIdea)];
      if (!s) return;
      box.value = s.prompt;
      examples(current);
      box.focus();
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
  // The box may hold words the browser kept from before (back button): the example steps aside.
  examples(current);
}
