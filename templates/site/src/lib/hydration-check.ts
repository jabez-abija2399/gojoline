/*
 * Only in test builds (GOJO_HYDRATION_CHECK=1, scripts/renderer.ts; the e2e tests build published
 * sites with it), never in a published site's script: react-dom/client, checked. React said when a
 * page's prerendered markup differed from what hydrated; Preact (preact/compat) quietly keeps the
 * page's attributes and puts back its text. So here:
 * - Preact's debug checks are loaded first: a different element says "Expected a DOM node of type …";
 * - right after hydrating, the same app is drawn afresh off the page and compared with the markup
 *   the page arrived with (elements, attributes, styles, text): each difference is logged as
 *   "Hydration mismatch: …". What React was told to leave alone (`suppressHydrationWarning`: the
 *   footer's year, the order and booking pages' early status) is skipped, as React skipped it.
 */
import "preact/debug";
import { cloneElement, options, render, type VNode } from "preact";
import { hydrateRoot as hydrate } from "preact/compat/client";
import type { ReactNode } from "react";

export { createRoot } from "preact/compat/client";

const SKIP = "data-hydration-skip";
let marking = false;
let hooked = false;

/** Marks elements written with suppressHydrationWarning while the fresh copy is drawn. */
function hook() {
  if (hooked) return;
  hooked = true;
  // Installed after every module has loaded, so this runs before the JSX runtime drops the prop.
  const next = options.vnode;
  options.vnode = (vnode: VNode) => {
    const props = vnode.props as Record<string, unknown> | null;
    if (marking && typeof vnode.type === "string" && props?.suppressHydrationWarning) props[SKIP] = "";
    next?.(vnode);
  };
}

/** A node's children with comments left out and neighbouring text joined. */
function kids(node: Node): (Element | string)[] {
  const out: (Element | string)[] = [];
  for (const c of node.childNodes) {
    if (c.nodeType === Node.COMMENT_NODE) continue;
    if (c.nodeType === Node.TEXT_NODE) {
      const last = out.length - 1;
      if (typeof out[last] === "string") out[last] += c.textContent ?? "";
      else out.push(c.textContent ?? "");
    } else if (c.nodeType === Node.ELEMENT_NODE) out.push(c as Element);
  }
  return out.filter((c) => c !== "");
}

const where = (el: Element) => {
  const parts: string[] = [];
  for (let e: Element | null = el; e && e.id !== "root" && parts.length < 6; e = e.parentElement) parts.unshift(e.localName + (e.id ? `#${e.id}` : e.classList[0] ? `.${e.classList[0]}` : ""));
  return parts.join(" > ");
};

const FORM = new Set(["value", "checked", "selected"]);

function compare(page: Element, fresh: Element, problems: string[]) {
  if (problems.length > 9) return;
  if (page.localName !== fresh.localName) return void problems.push(`<${fresh.localName}> drawn where the page has <${page.localName}> (${where(page)})`);
  if (fresh.hasAttribute(SKIP)) return;
  const names = new Set([...page.getAttributeNames(), ...fresh.getAttributeNames()].filter((n) => n !== SKIP && n !== "style" && !FORM.has(n)));
  for (const n of names) {
    if (page.getAttribute(n) !== fresh.getAttribute(n)) problems.push(`${n}=${JSON.stringify(fresh.getAttribute(n))} drawn where the page has ${JSON.stringify(page.getAttribute(n))} (${where(page)})`);
  }
  if (page instanceof HTMLElement && fresh instanceof HTMLElement && page.style.cssText !== fresh.style.cssText) problems.push(`style "${fresh.style.cssText}" drawn where the page has "${page.style.cssText}" (${where(page)})`);
  for (const p of ["value", "checked", "selected"] as const) {
    if (p in page && (page as unknown as Record<string, unknown>)[p] !== (fresh as unknown as Record<string, unknown>)[p]) problems.push(`${p} differs (${where(page)})`);
  }
  compareChildren(page, fresh, problems);
}

function compareChildren(page: Element, fresh: Element, problems: string[]) {
  const a = kids(page);
  const b = kids(fresh);
  if (a.length !== b.length) return void problems.push(`${b.length} children drawn where the page has ${a.length} (${where(page)})`);
  a.forEach((x, i) => {
    const y = b[i]!;
    if (typeof x === "string" || typeof y === "string") {
      if (x !== y) problems.push(`text ${JSON.stringify(typeof y === "string" ? y.slice(0, 60) : `<${y.localName}>`)} drawn where the page has ${JSON.stringify(typeof x === "string" ? x.slice(0, 60) : `<${x.localName}>`)} (${where(page)})`);
    } else compare(x, y, problems);
  });
}

/** react-dom/client's hydrateRoot, checked (no options: preact/compat takes none). */
export function hydrateRoot(container: Element, app: ReactNode) {
  const children = app as unknown as VNode;
  hook();
  const arrived = container.cloneNode(true) as Element;
  const root = hydrate(container, children);
  const fresh = document.createElement("div");
  marking = true;
  try {
    // A copy: the hydrated element is marked as hydrating, and would be read as hydrating again.
    render(cloneElement(children), fresh);
  } finally {
    marking = false;
  }
  const problems: string[] = [];
  compareChildren(arrived, fresh, problems);
  render(null, fresh);
  for (const p of problems) console.error(`Hydration mismatch: ${p}`);
  return root;
}
