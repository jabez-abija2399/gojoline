/**
 * Writes that only touch the page when something changes: every attribute write makes the
 * browser check its styles again, and the hero's demo sets dozens at each moment.
 */
export function setAttr(el: Element, name: string, value: string | null) {
  if (el.getAttribute(name) === value) return;
  if (value === null) el.removeAttribute(name);
  else el.setAttribute(name, value);
}

/** Present-or-absent attribute (`hidden`, `data-on`). */
export const flagAttr = (el: Element, name: string, on: boolean) => setAttr(el, name, on ? "" : null);

export const setHidden = (el: Element, hidden: boolean) => flagAttr(el, "hidden", hidden);

export function setText(el: Element, text: string) {
  if (el.textContent !== text || el.firstElementChild) el.textContent = text;
}

export function setTransform(el: HTMLElement, value: string) {
  if (el.style.transform !== value) el.style.transform = value;
}
