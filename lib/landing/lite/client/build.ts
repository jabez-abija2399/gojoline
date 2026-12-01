import { BUILD_DONE, MOMENTS, REPLIED, STEPS, THOUGHT, TYPED, buildView, compactStep, followOffset, stepState } from "@/components/landing/build-timeline";
import type { LiteSite } from "../data";
import { flagAttr as attr, setAttr, setHidden, setText, setTransform } from "./dom";
import { lessMotion } from "./motion";

const RISE = "animate-[rise-in_0.5s_ease-out]";

/** Text "written" between two moments (the React page's Reveal): the whole text keeps its size underneath. */
function typer(el: HTMLElement) {
  let raf = 0;
  let typing = "";
  return {
    /** Shows `text` whole, or starts writing it over `ms` milliseconds. */
    set(text: string, write: number | null) {
      if (write === null) {
        cancelAnimationFrame(raf);
        typing = "";
        if (el.textContent !== text || el.firstElementChild) el.textContent = text;
        return;
      }
      if (typing === text) return;
      typing = text;
      const chars = [...text];
      const ghost = document.createElement("span");
      ghost.className = "invisible";
      ghost.textContent = text;
      const caret = document.createElement("span");
      caret.className = "typing-caret absolute inset-0";
      const box = document.createElement("span");
      box.className = "relative block";
      box.append(ghost, caret);
      el.replaceChildren(box);
      const start = performance.now();
      const step = (now: number) => {
        const k = Math.min(chars.length, Math.ceil(((now - start) / write) * chars.length));
        if (k >= chars.length) return this.set(text, null);
        caret.textContent = chars.slice(0, k).join("");
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    },
  };
}

/**
 * The hero's live build (box-live-build.tsx) on the server's markup: the same moments from
 * build-timeline.ts, shown by setting `hidden`, `data-*` and `aria-pressed` on the pieces the
 * React component marked with `data-lb-*`. `onInteract`: the visitor pressed a size button.
 */
export function liveBuild(root: HTMLElement, sites: LiteSite[], onInteract: () => void) {
  const all = <T extends HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  let site = 0;
  let run = 0;
  let ms = BUILD_DONE;
  let choice: { run: number; view: "m" | "d" } | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const prompt = root.querySelector<HTMLElement>('[data-lb-text="prompt"]');
  const reply = root.querySelector<HTMLElement>('[data-lb-text="reply"]');
  const typers = { prompt: prompt && typer(prompt), reply: reply && typer(reply) };

  /** Puts the business's pictures in the three columns (computer and phone width). */
  function pictures(s: LiteSite) {
    for (const col of all("[data-lb-sections]")) {
      const width = col.dataset.lbSections as "d" | "m";
      const wrappers = col.querySelector("[data-lb-column]")?.children ?? [];
      [...wrappers].forEach((w, i) => {
        const pic = s.sections[i]?.[width];
        const img = w.querySelector("img");
        if (!pic || !img) return;
        (w as HTMLElement).style.aspectRatio = `${pic.width} / ${pic.height}`;
        img.width = pic.width;
        img.height = pic.height;
        if (pic.sizes) img.sizes = pic.sizes;
        if (pic.srcSet) img.srcset = pic.srcSet;
        img.src = pic.src;
      });
    }
  }

  function apply() {
    const s = sites[site];
    if (!s) return;
    const v = buildView(ms, run);
    const phoneView = choice && choice.run === run ? choice.view === "m" : v.autoPhone;
    const shows: Record<string, boolean> = {
      building: !v.done,
      done: v.done,
      typed: ms >= TYPED,
      thinking: ms < THOUGHT,
      thought: ms >= THOUGHT,
      replied: ms >= REPLIED,
      working: !v.done,
      "thinking-phone": ms < REPLIED,
    };
    for (const el of all("[data-lb-show]")) setHidden(el, !shows[el.dataset.lbShow ?? ""]);
    for (const el of all("[data-lb-title]")) setText(el, v.done ? s.address : s.name);
    for (const el of all("[data-lb-publish]")) attr(el, "data-on", v.done);
    for (const el of all("[data-lb-toast]")) attr(el, "data-on", v.booked);
    for (const el of all("[data-lb-progress]")) setTransform(el, `scaleX(${v.stepsDone / STEPS})`);
    for (const ol of all("[data-lb-steps]"))
      [...ol.children].forEach((li, i) => {
        setAttr(li, "data-s", stepState(i, v));
        if (ol.dataset.lbSteps === "compact") setHidden(li, i !== compactStep(v));
      });
    for (const b of all("[data-lb-size]")) setAttr(b, "aria-pressed", String((b.dataset.lbSize === "m") === phoneView));
    for (const f of all("[data-lb-frame]")) setHidden(f, (f.dataset.lbFrame === "m") !== phoneView);
    const loaded = document.readyState === "complete";
    for (const col of all("[data-lb-sections]")) {
      const width = col.dataset.lbSections as "d" | "m";
      const preload = col.dataset.lbFirst === "preload";
      const ratios = s.sections.map((x) => (x[width].height / x[width].width) * 100);
      const offset = followOffset(ratios, v.built, col.hasAttribute("data-lb-follows") && v.built < 99);
      const column = col.querySelector<HTMLElement>("[data-lb-column]");
      if (column) setTransform(column, `translateY(calc(${-offset} * 1cqw))`);
      [...(column?.children ?? [])].forEach((w, i) => {
        const shown = i < v.built && (i === 0 || !preload || loaded);
        attr(w, "data-on", shown);
        const img = w.querySelector("img");
        if (!img) return;
        setHidden(img, !shown);
        if (img.classList.contains(RISE) !== run > 0) img.classList.toggle(RISE, run > 0);
      });
    }
    const still = lessMotion();
    typers.prompt?.set(s.prompt, run > 0 && ms < TYPED && !still ? TYPED : null);
    typers.reply?.set(s.reply, run > 0 && ms >= THOUGHT && ms < REPLIED && !still ? REPLIED - THOUGHT : null);
  }

  for (const b of all("[data-lb-size]"))
    b.addEventListener("click", () => {
      choice = { run, view: b.dataset.lbSize === "m" ? "m" : "d" };
      onInteract();
      apply();
    });
  // Pictures below the phone's first one wait for the page to finish loading (and, here, for a
  // quiet moment after it: they sit below the phone's fold).
  const afterLoad = () => ("requestIdleCallback" in window ? requestIdleCallback(apply, { timeout: 2000 }) : setTimeout(apply, 200));
  if (document.readyState !== "complete") addEventListener("load", afterLoad, { once: true });

  return {
    /** Plays the build for business `i` (reduced motion: shows it finished). */
    play(i: number) {
      if (i !== site) pictures(sites[i]!);
      site = i;
      run += 1;
      timers.forEach(clearTimeout);
      timers = [];
      if (!lessMotion()) {
        ms = 0;
        timers = MOMENTS.map((at) =>
          setTimeout(() => {
            ms = at;
            apply();
          }, at),
        );
      }
      apply();
    },
  };
}
