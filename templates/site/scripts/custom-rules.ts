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
 * A page's scripts before it becomes interactive (docs/QUALITY.md: 50 KB gzip since the site renders
 * with Preact, 2026-12-02): the page script plus the special sections it shows, which load before
 * hydration. A build with React (the rollback, scripts/renderer.ts) keeps React's 100 KB.
 */
export const MAX_PAGE_JS_GZIP = 51_200;
export const MAX_PAGE_JS_GZIP_REACT = 102_400;

/** The one module custom code imports from (besides react), as written from src/custom/<id>.tsx. */
export const CUSTOM_API_MODULE = "../custom-api";

/** What custom code may import from react: state and memo hooks, never refs, portals or element factories. */
export const REACT_IMPORTS = new Set(["useState", "useReducer", "useMemo", "useCallback", "useEffect", "useId", "Fragment", "memo"]);
export const REACT_TYPES = new Set(["ReactNode", "CSSProperties", "FC", "ReactElement"]);

/** What src/custom-api.ts exports (kept equal to it by test/custom.test.tsx). */
export const API_EXPORTS = new Set(["useSite", "Picture", "SectionTitle", "SectionHead", "ItemTitle", "Icon", "ContentLink", "BusinessLink", "formatPrice", "formHref", "buttons", "useRemembered", "at", "stagger"]);
export const API_TYPES = new Set(["CustomProps", "Text", "Image", "Link", "Price", "Lang", "IconName"]);

/** Plain HTML and SVG elements custom code may draw. No scripts, frames, forms, inputs, media or raw images (use Picture). */
export const ALLOWED_TAGS = new Set([
  "div", "span", "p", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "dl", "dt", "dd",
  "strong", "em", "b", "i", "small", "mark", "sup", "sub", "abbr", "time", "br", "hr", "blockquote", "q", "cite",
  "figure", "figcaption", "article", "aside", "header", "footer", "nav",
  "table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td",
  "details", "summary", "a", "button", "progress", "meter",
  // Simple shapes only, never free geometry (paths, polygons, SVG text could draw letters); icons come from <Icon>.
  "svg", "g", "circle", "ellipse", "rect", "line", "defs", "linearGradient", "radialGradient", "stop", "title", "clipPath", "mask",
]);

/** Shapes a section may draw, at most MAX_SHAPES, each written out (never made in a loop). */
export const SHAPES = new Set(["circle", "ellipse", "rect", "line"]);
export const MAX_SHAPES = 6;
/** Shape attributes that take a number (or "50" / "50%"). */
export const NUMBER_ATTRIBUTES = new Set(["cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "strokeWidth", "opacity", "offset", "stopOpacity", "strokeDasharray"]);

/** ARIA states custom code may set (no words in them); the only worded one is aria-label, from content. */
export const ARIA_STATES = new Set([
  "aria-expanded", "aria-hidden", "aria-current", "aria-controls", "aria-live", "aria-pressed", "aria-selected", "aria-checked", "aria-disabled",
  "aria-haspopup", "aria-labelledby", "aria-describedby", "aria-atomic", "aria-busy", "aria-level", "aria-valuemin", "aria-valuemax", "aria-valuenow", "aria-orientation",
]);

/**
 * Text the code may write itself: no letters of any script or style (circled, squared, flags,
 * numerals like Ⅰ), only digits, spaces, a short list of punctuation, currency signs and arrows.
 * Kept equal to WORDLESS in src/lib/custom-guard.ts (test/custom.test.tsx).
 */
export const WORDLESS = /^[0-9\u1369-\u137C\s.,:;·–—/()+%#&'!?\u1361-\u1368$€£×→←↑↓›‹»«…-]*$/u;
/** Most digits code-written text may hold: longer runs (phones, accounts) come from content or the business details. */
export const MAX_CODE_DIGITS = 5;
/**
 * A run of 6 or more digits, up to 3 spaces, dots, commas, colons, slashes or hyphens between
 * them ("0911 223 344", "0911/223/344", "0,911,223").
 * Kept equal to LONG_NUMBER in src/lib/custom-guard.ts.
 */
export const LONG_NUMBER = /[0-9\u1369-\u137C](?:[\s.,:/-]{0,3}[0-9\u1369-\u137C]){5,}/u;
/** Most digits a section's code may write in all (text and numbers shown), however they are split. */
export const MAX_SECTION_DIGITS = 12;

/**
 * Attributes custom code may set on plain elements (anything else is refused). Links: `href` on
 * <a> only, written out or formHref(...); links from content go through <ContentLink>.
 */
export const ALLOWED_ATTRIBUTES = new Set([
  "className", "key", "role", "id", "type", "href", "disabled", "hidden", "tabIndex", "open", "value", "max", "min", "low", "high", "optimum",
  "dateTime", "scope", "colSpan", "rowSpan", "style",
  "viewBox", "xmlns", "fill", "stroke", "strokeWidth", "strokeLinecap", "strokeLinejoin", "strokeDasharray", "fillRule", "clipRule", "clipPath", "mask",
  "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "opacity", "offset",
  "stopColor", "stopOpacity", "gradientUnits", "preserveAspectRatio", "focusable",
]);

/**
 * Attributes (and component props) whose written-out value may contain letters: none of them is
 * read or heard by visitors. Words people read come from content; `aria-*` values with words too.
 */
export const LETTER_ATTRIBUTES = new Set([
  "className", "key", "role", "type", "aria-hidden", "aria-live", "aria-current", "aria-orientation", "aria-haspopup", "aria-atomic",
  "viewBox", "xmlns", "fill", "stroke", "strokeLinecap", "strokeLinejoin", "fillRule", "clipRule", "preserveAspectRatio",
  "gradientUnits", "stopColor", "focusable", "name", "kind", "sizes", "scope", "aria-pressed", "aria-expanded", "aria-checked", "aria-selected", "aria-disabled", "aria-busy",
]);
