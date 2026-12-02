/*
 * The JSX runtime when Preact renders the site (scripts/renderer.ts points react/jsx-runtime here):
 * preact/compat's, made to write the same markup React did:
 * - without `suppressHydrationWarning` (React's hint for markup the browser may change, such as the
 *   footer's year or the early status; Preact never warns, and updates text while it hydrates);
 * - without a <select>'s `defaultValue` once preact/compat has used it to pick the option (a select
 *   has no such property, so Preact would add a `defaultvalue` attribute);
 * - with `spellCheck={false}` written as spellcheck="false", as React wrote it;
 * - with `javascript:` URLs refused, as React refused them (its own pattern, so tabs, newlines and
 *   leading control characters don't slip by): the URL becomes "#". Published pages also have the
 *   schema's link check and their CSP; the builder's live preview (the dev server) has neither;
 * - on the server, with `<!-- -->` between two pieces of text that sit side by side, as React wrote
 *   it ("150 Birr<!-- --> · <!-- -->Slowly roasted"): the special-section guard reads the prerendered
 *   HTML piece by piece (lib/custom-guard.ts `htmlViolations`), and the browser gets the same text
 *   nodes when it hydrates.
 */
import { createElement, Fragment, options, type ComponentChildren, type VNode } from "preact";

export * from "preact/compat/jsx-runtime";

const server = typeof document === "undefined";

/** Whether this child starts (or ends) with text in the markup: a string or number, or a fragment or list that does. */
function textAt(child: unknown, end: boolean): boolean {
  if (typeof child === "string") return child !== "";
  if (typeof child === "number" || typeof child === "bigint") return true;
  if (Array.isArray(child)) {
    const items = child.filter((c) => c !== null && c !== undefined && typeof c !== "boolean" && c !== "");
    return items.length > 0 && textAt(end ? items[items.length - 1] : items[0], end);
  }
  if (child && typeof child === "object" && (child as VNode).type === Fragment) return textAt((child as VNode<{ children?: ComponentChildren }>).props.children, end);
  return false;
}

/** These children with a `<!-- -->` between any two neighbours that meet as text. */
function separated(children: unknown[]): unknown[] {
  const out: unknown[] = [];
  let last: unknown = null;
  for (const child of children) {
    const item = Array.isArray(child) ? separated(child) : child;
    if (item === null || item === undefined || typeof item === "boolean" || item === "") {
      out.push(item);
      continue;
    }
    if (last !== null && textAt(last, true) && textAt(item, false)) out.push(createElement(Fragment, { UNSTABLE_comment: " " } as object));
    out.push(item);
    last = item;
  }
  return out;
}

/** React's test for a `javascript:` URL (react-dom's sanitizeURL), what a browser would run. */
const SCRIPT_URL = /^[\u0000-\u001F ]*j[\r\n\t]*a[\r\n\t]*v[\r\n\t]*a[\r\n\t]*s[\r\n\t]*c[\r\n\t]*r[\r\n\t]*i[\r\n\t]*p[\r\n\t]*t[\r\n\t]*:/i;
/** Props that hold a URL a page navigates to or loads. */
const URL_PROPS = ["href", "src", "action", "formAction", "xlinkHref", "xlink:href", "poster"];

function refuseScriptUrls(type: string, props: Record<string, unknown>) {
  for (const name of URL_PROPS) {
    const value = props[name];
    if (typeof value !== "string" || !SCRIPT_URL.test(value)) continue;
    props[name] = "#";
    if (import.meta.env?.DEV) console.error(`A javascript: URL in <${type} ${name}> was blocked (as React blocks it).`);
  }
}

const next = options.vnode;
options.vnode = (vnode: VNode) => {
  const props = vnode.props as Record<string, unknown> | null;
  if (typeof vnode.type === "string" && props) {
    if ("suppressHydrationWarning" in props) delete props.suppressHydrationWarning;
    // React writes spellcheck="false"; Preact's server would leave a `false` out altogether.
    if (typeof props.spellCheck === "boolean") props.spellCheck = String(props.spellCheck);
    refuseScriptUrls(vnode.type, props);
  }
  if (server && props && Array.isArray(props.children) && (typeof vnode.type === "string" || vnode.type === Fragment)) props.children = separated(props.children);
  next?.(vnode);
  // preact/compat (`next`) has picked the option and given the vnode new props.
  if (vnode.type === "select") delete (vnode.props as Record<string, unknown>).defaultValue;
};
