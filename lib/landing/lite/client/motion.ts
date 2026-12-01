/** The landing page's scroll-in motion without React: count-up, in-view entrances, the marquee. */

export const lessMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const flag = (el: Element, name: string, on: boolean) => (on ? el.setAttribute(name, "true") : el.removeAttribute(name));

/** Blocks marked `data-animate` play their entrance once, the first time they scroll in (in-view.tsx). */
export function inView() {
  document.querySelectorAll<HTMLElement>("[data-animate]").forEach((el) => {
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        el.dataset.inview = "true";
        io.disconnect();
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    io.observe(el);
  });
}

/** Measured values count up from zero the first time they scroll in (count-up.tsx); never when already on screen. */
export function countUp() {
  if (lessMotion()) return;
  document.querySelectorAll<HTMLElement>("[data-count-up]").forEach((el) => {
    const shown = el.lastElementChild as HTMLElement | null;
    const value = shown?.textContent ?? "";
    const match = /\d+/.exec(value);
    if (!shown || !match) return;
    const target = Number(match[0]);
    const put = (n: number) => (shown.textContent = value.slice(0, match.index) + n + value.slice(match.index + match[0].length));
    let first = true;
    const io = new IntersectionObserver(
      ([e]) => {
        const wasFirst = first;
        first = false;
        if (!e?.isIntersecting) return;
        io.disconnect();
        if (wasFirst) return;
        const start = performance.now();
        const step = (now: number) => {
          const p = Math.min(1, (now - start) / 1100);
          if (p >= 1) shown.textContent = value;
          else {
            put(Math.round(target * (1 - (1 - p) ** 3)));
            requestAnimationFrame(step);
          }
        };
        put(0);
        requestAnimationFrame(step);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
  });
}

/**
 * The marquee (marquee-toggle.tsx): moves only while on screen, gets its seamless copy the first
 * time it comes into view, and its button pauses and plays it (WCAG 2.2.2).
 */
export function marquee() {
  document.querySelectorAll<HTMLElement>("[data-marquee]").forEach((wrap) => {
    const strip = wrap.querySelector<HTMLElement>(".marquee");
    const row = strip?.querySelector(".marquee-row");
    const button = wrap.querySelector<HTMLButtonElement>("[data-marquee-toggle]");
    let copied = false;
    new IntersectionObserver(([e]) => {
      const visible = !!e?.isIntersecting;
      flag(wrap, "data-running", visible);
      if (!visible || copied || !strip || !row || lessMotion()) return;
      copied = true;
      const copy = document.createElement("div");
      copy.setAttribute("aria-hidden", "true");
      copy.inert = true;
      copy.className = "marquee-copy flex shrink-0";
      copy.append(row.cloneNode(true));
      strip.append(copy);
    }).observe(wrap);
    button?.addEventListener("click", () => {
      const paused = button.getAttribute("aria-pressed") !== "true";
      button.setAttribute("aria-pressed", String(paused));
      flag(wrap, "data-paused", paused);
      const [play, pause] = button.querySelectorAll("svg");
      play?.classList.toggle("hidden", !paused);
      pause?.classList.toggle("hidden", paused);
    });
  });
}
