/**
 * What custom section code may use and how big it may be (docs/DECISIONS.md 2026-12-01). Kept
 * apart from the checker so the builder's prompt can read these without loading TypeScript.
 * Imported by Node directly, so it uses only syntax that type stripping understands.
 */

/** Most a custom section's source may be (UTF-8 bytes). */
export const MAX_CUSTOM_SOURCE_BYTES = 12_000;
/** Most a custom section's own built script may be (gzip, bytes; scripts/custom-budget.mjs). */
export const MAX_CUSTOM_CHUNK_GZIP = 3_000;
/**
 * A page's scripts before it becomes interactive (docs/QUALITY.md: 100 KB gzip): the page script
 * plus the special sections it shows, which load before hydration.
 */
export const MAX_PAGE_JS_GZIP = 102_400;

/** The one module custom code imports from (besides react), as written from src/custom/<id>.tsx. */
export const CUSTOM_API_MODULE = "../custom-api";

/** What custom code may import from react: state and memo hooks, never refs, portals or element factories. */
export const REACT_IMPORTS = new Set(["useState", "useReducer", "useMemo", "useCallback", "useEffect", "useId", "Fragment", "memo"]);
export const REACT_TYPES = new Set(["ReactNode", "CSSProperties", "FC", "ReactElement"]);

/** What src/custom-api.ts exports (kept equal to it by test/custom.test.tsx). */
export const API_EXPORTS = new Set(["useSite", "Picture", "SectionTitle", "SectionHead", "ItemTitle", "Icon", "ContentLink", "formatPrice", "formHref", "buttons", "useRemembered", "at", "stagger"]);
export const API_TYPES = new Set(["CustomProps", "Text", "Image", "Link", "Price", "Lang", "IconName"]);

/** Plain HTML and SVG elements custom code may draw. No scripts, frames, forms, inputs, media or raw images (use Picture). */
export const ALLOWED_TAGS = new Set([
  "div", "span", "p", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "dl", "dt", "dd",
  "strong", "em", "b", "i", "small", "mark", "sup", "sub", "abbr", "time", "br", "hr", "blockquote", "q", "cite",
  "figure", "figcaption", "article", "aside", "header", "footer", "nav",
  "table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td",
  "details", "summary", "a", "button", "progress", "meter",
  "svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "linearGradient", "radialGradient", "stop", "title", "text", "tspan", "clipPath", "mask",
]);

/**
 * Attributes custom code may set on plain elements (anything else is refused). Links: `href` on
 * <a> only, written out or formHref(...); links from content go through <ContentLink>.
 */
export const ALLOWED_ATTRIBUTES = new Set([
  "className", "key", "role", "id", "type", "href", "disabled", "hidden", "tabIndex", "open", "value", "max", "min", "low", "high", "optimum",
  "dateTime", "scope", "colSpan", "rowSpan", "style",
  "viewBox", "xmlns", "fill", "stroke", "strokeWidth", "strokeLinecap", "strokeLinejoin", "strokeDasharray", "fillRule", "clipRule", "clipPath", "mask",
  "d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "points", "transform", "opacity", "offset",
  "stopColor", "stopOpacity", "gradientTransform", "gradientUnits", "preserveAspectRatio", "focusable", "textAnchor",
]);

/**
 * Attributes (and component props) whose written-out value may contain letters: none of them is
 * read or heard by visitors. Words people read come from content; `aria-*` values with words too.
 */
export const LETTER_ATTRIBUTES = new Set([
  "className", "key", "role", "type", "aria-hidden", "aria-live", "aria-current", "aria-orientation", "aria-haspopup", "aria-atomic",
  "viewBox", "xmlns", "fill", "stroke", "strokeLinecap", "strokeLinejoin", "fillRule", "clipRule", "d", "transform", "preserveAspectRatio",
  "gradientUnits", "stopColor", "textAnchor", "focusable", "name", "at", "sizes", "scope",
]);
