/**
 * The features list (feature-tabs.tsx): picking one opens its description (under it on phones)
 * and shows its picture beside the list on large screens.
 */
export function features() {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("button[data-feature]")];
  let stage = document.querySelector<HTMLElement>("[data-feature-stage]");
  for (const button of buttons)
    button.addEventListener("click", () => {
      const key = button.dataset.feature;
      for (const b of buttons) {
        const on = b === button;
        b.setAttribute("aria-expanded", String(on));
        const panel = document.getElementById(`feature-${b.dataset.feature}`);
        if (panel) panel.hidden = !on;
      }
      // The large-screen picture: the same one the phone panel holds, popped in afresh.
      const picture = document.querySelector(`[data-feature-panel="${key}"]`);
      if (stage && picture) {
        const fresh = stage.cloneNode(false) as HTMLElement;
        fresh.append(...[...picture.childNodes].map((n) => n.cloneNode(true)));
        stage.replaceWith(fresh);
        stage = fresh;
      }
      // On phones the row above closes and this one moves: keep it in view.
      const row = button.closest("li");
      requestAnimationFrame(() => row?.scrollIntoView({ block: "nearest" }));
    });
}
