/**
 * How the phone menu (a native <details>) closes: Escape, a tap outside, focus leaving it, or
 * choosing a link (the bar is sticky, so an open menu would otherwise follow the page). Shared by
 * the React menu (phone-menu.tsx) and the script-light home page. Returns the clean-up.
 */
export function wirePhoneMenu(el: HTMLDetailsElement): () => void {
  const close = () => {
    el.open = false;
  };
  const outside = (e: PointerEvent) => {
    if (el.open && !el.contains(e.target as Node)) close();
  };
  const escape = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !el.open) return;
    close();
    el.querySelector("summary")?.focus();
  };
  const left = (e: FocusEvent) => {
    if (el.open && !el.contains(e.relatedTarget as Node | null)) close();
  };
  const chosen = (e: MouseEvent) => {
    if ((e.target as Element).closest("a")) close();
  };
  document.addEventListener("pointerdown", outside);
  document.addEventListener("keydown", escape);
  el.addEventListener("focusout", left);
  el.addEventListener("click", chosen);
  return () => {
    document.removeEventListener("pointerdown", outside);
    document.removeEventListener("keydown", escape);
    el.removeEventListener("focusout", left);
    el.removeEventListener("click", chosen);
  };
}
