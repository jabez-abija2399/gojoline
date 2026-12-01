import ts from "typescript";
import { dirname } from "node:path";

/**
 * The typed pass of the special-section check: the code is type-checked against Gojoline's own
 * declarations of React and src/custom-api.ts (below), not the real ones, so that what reaches the
 * page is decided by types, not by spotting tricks:
 *
 * - a JSX child, aria-label or <title>/<text> content must be a ContentText (made only by `text()`
 *   from content words, or by formatPrice), a number, an element or nothing: a string the code made
 *   (however) doesn't type-check;
 * - content words (Text), links (Link) and pictures (Image) carry a brand (a unique symbol no code
 *   can name), so only values read from `content` are accepted by text(), <ContentLink> and
 *   <Picture>; the code can't build one;
 * - no expression may have the type `any` (nothing can launder a string into a brand), and
 *   String(x) only takes numbers.
 *
 * The same function runs on Gojoline's server (in its checker worker) and in the template build.
 * Only TypeScript's ES2022 library is loaded: no DOM, so no page objects even as types.
 */

const API = `
import type { Children } from "./jsx";
declare const words: unique symbol;
declare const linkBrand: unique symbol;
declare const imageBrand: unique symbol;
declare const shown: unique symbol;
declare const spoken: unique symbol;
/** Words from content: only \`content\` holds these. */
export type Text = { readonly en?: string; readonly am?: string; readonly [words]: true };
export type Link = { readonly label: Text; readonly href: string; readonly [linkBrand]: true };
export type Image = { readonly src?: string; readonly art?: string; readonly alt: Text; readonly width?: number; readonly height?: number; readonly [imageBrand]: true };
export type Price = { readonly amountMinor: number; readonly currency: "ETB" | "USD" };
export type Lang = "en" | "am";
export type IconName = string;
/**
 * Words that may be shown: an object (never a string, so no list or alias of strings can hold
 * one) that only text() and formatPrice make, drawn by the template.
 */
export type ContentText = { readonly [shown]: true };
/** Words for an aria-label, from content only (label()). */
export type ContentLabel = string & { readonly [spoken]: true };
export interface CustomProps<C> { content: C }
export function useSite(): { text: (value: Text | undefined) => ContentText; label: (value: Text | undefined) => ContentLabel; lang: Lang };
export function formatPrice(price: Price, lang: Lang): ContentText;
export function BusinessLink(props: { kind: "phone" | "email"; className?: string; children?: Children }): JSX.Element | null;
export function formHref(formId: string): string;
export const buttons: { readonly primary: string; readonly outline: string };
export function useRemembered<T extends string | number | boolean>(key: string, initial: T): [T extends boolean ? boolean : T extends number ? number : string, (value: T extends boolean ? boolean : T extends number ? number : string) => void];
export function at<T>(list: readonly T[] | undefined, index: number): T | undefined;
export function stagger(index: number): { readonly __stagger: number };
export function Picture(props: { image?: Image; className?: string; priority?: boolean; sizes?: string; wide?: boolean }): JSX.Element;
export function SectionTitle(props: { children?: Children; className?: string }): JSX.Element;
export function ItemTitle(props: { children?: Children; className?: string; id?: string }): JSX.Element;
export function SectionHead(props: { eyebrow?: Text; heading: Text; intro?: Text; center?: boolean; children?: Children }): JSX.Element;
export function Icon(props: { name: IconName; className?: string }): JSX.Element;
export function ContentLink(props: { link: Link | undefined; className?: string; children?: Children }): JSX.Element | null;
`;

const JSX_TYPES = `
import type { ContentLabel, ContentText } from "./custom-api";
declare const element: unique symbol;
export type ContentNode = ContentText | number | boolean | null | undefined | JSX.Element | readonly ContentNode[];
/**
 * What children may be as far as attributes go: punctuation written between tags (JSX text) is a
 * plain string. Each {expression} child is checked against ContentNode on its own.
 */
export type Children = ContentNode | string | readonly Children[];
type Handler = () => void;
/** A shape's number: a number, or one written out ("50", "50%"). */
type Num = number | \`\${number}\` | \`\${number}%\`;
interface Props {
  children?: Children;
  key?: string | number; className?: string; id?: string; role?: string; type?: "button"; href?: string; style?: { readonly __stagger: number };
  tabIndex?: number; hidden?: boolean; disabled?: boolean; open?: boolean; value?: number; max?: number; min?: number; low?: number; high?: number; optimum?: number;
  dateTime?: string; scope?: "row" | "col"; colSpan?: number; rowSpan?: number;
  viewBox?: string; xmlns?: string; fill?: string; stroke?: string; strokeWidth?: Num; strokeLinecap?: string; strokeLinejoin?: string; strokeDasharray?: Num;
  fillRule?: string; clipRule?: string; clipPath?: string; mask?: string; cx?: Num; cy?: Num; r?: Num; rx?: Num; ry?: Num;
  x?: Num; y?: Num; x1?: Num; y1?: Num; x2?: Num; y2?: Num; width?: Num; height?: Num;
  opacity?: Num; offset?: Num; stopColor?: string; stopOpacity?: Num; gradientUnits?: string; preserveAspectRatio?: string; focusable?: boolean | "true" | "false";
  "aria-label"?: ContentLabel;
  "aria-expanded"?: boolean; "aria-hidden"?: boolean | "true" | "false"; "aria-current"?: boolean | "page" | "step" | "true" | "false"; "aria-controls"?: string;
  "aria-live"?: "polite" | "off" | "assertive"; "aria-pressed"?: boolean | "mixed"; "aria-selected"?: boolean; "aria-checked"?: boolean | "mixed"; "aria-disabled"?: boolean;
  "aria-haspopup"?: boolean | "menu" | "dialog" | "listbox"; "aria-labelledby"?: string; "aria-describedby"?: string; "aria-atomic"?: boolean; "aria-busy"?: boolean;
  "aria-level"?: number; "aria-valuemin"?: number; "aria-valuemax"?: number; "aria-valuenow"?: number; "aria-orientation"?: "horizontal" | "vertical";
  onClick?: Handler; onDoubleClick?: Handler; onMouseEnter?: Handler; onMouseLeave?: Handler; onPointerEnter?: Handler; onPointerLeave?: Handler;
  onFocus?: Handler; onBlur?: Handler; onKeyDown?: Handler; onKeyUp?: Handler; onToggle?: Handler;
}
declare global {
  /** Timers (only inside useEffect, the syntax check makes sure): the page's own, no strings. */
  function setTimeout(run: () => void, ms?: number): number;
  function clearTimeout(id: number | undefined): void;
  function setInterval(run: () => void, ms?: number): number;
  function clearInterval(id: number | undefined): void;
  namespace JSX {
    interface Element { readonly [element]: true }
    interface ElementChildrenAttribute { children: {} }
    interface IntrinsicAttributes { key?: string | number }
    interface IntrinsicElements { [tag: string]: Props }
  }
}
`;

const REACT = `
import type { Children, ContentNode } from "../../src/jsx";
export function useState<S>(initial: S | (() => S)): [S, (value: S | ((previous: S) => S)) => void];
export function useReducer<S, A>(reducer: (state: S, action: A) => S, initial: S): [S, (action: A) => void];
export function useMemo<T>(make: () => T, deps: readonly (string | number | boolean | object | null | undefined)[]): T;
export function useCallback<F extends (...args: never[]) => void | number | string | boolean | object | null | undefined>(fn: F, deps: readonly (string | number | boolean | object | null | undefined)[]): F;
export function useEffect(effect: () => void | (() => void), deps?: readonly (string | number | boolean | object | null | undefined)[]): void;
export function useId(): string;
export function Fragment(props: { children?: Children }): JSX.Element;
export function memo<P>(component: (props: P) => JSX.Element | null): (props: P) => JSX.Element | null;
export type ReactNode = ContentNode;
export type ReactElement = JSX.Element;
export type FC<P = {}> = (props: P) => JSX.Element | null;
export type CSSProperties = { readonly __stagger: number };
`;

const ROOT = "/gojo/";
const FILE = `${ROOT}src/custom/section.tsx`;
const VIRTUAL: Record<string, string> = {
  [`${ROOT}src/custom-api.d.ts`]: API,
  [`${ROOT}src/jsx.d.ts`]: JSX_TYPES,
  [`${ROOT}node_modules/react/index.d.ts`]: REACT,
  [`${ROOT}node_modules/react/package.json`]: '{"name":"react","types":"index.d.ts"}',
};

const OPTIONS: ts.CompilerOptions = {
  strict: true,
  noUncheckedIndexedAccess: true,
  noImplicitReturns: true,
  jsx: ts.JsxEmit.Preserve,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ["lib.es2022.d.ts"],
  types: [],
  noEmit: true,
  skipLibCheck: true,
};

/** TypeScript's own library files, parsed once and kept. */
const libFiles = new Map<string, ts.SourceFile>();
const libDir = () => dirname(ts.getDefaultLibFilePath(OPTIONS));

export interface TypeProblem {
  line: number;
  message: string;
}

/** Problems found by the typed pass; empty when the code's outputs are all content. */
export function customTypeProblems(source: string): TypeProblem[] {
  const files: Record<string, string> = { ...VIRTUAL, [FILE]: source };
  const host: ts.CompilerHost = {
    getSourceFile(name, version) {
      if (name in files) return ts.createSourceFile(name, files[name]!, version, true, name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const real = name.startsWith(ROOT) ? null : name;
      if (!real || !real.startsWith(libDir())) return undefined;
      let lib = libFiles.get(real);
      if (!lib) {
        const text = ts.sys.readFile(real);
        if (text === undefined) return undefined;
        lib = ts.createSourceFile(real, text, version, true);
        libFiles.set(real, lib);
      }
      return lib;
    },
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    getDefaultLibLocation: libDir,
    writeFile: () => undefined,
    getCurrentDirectory: () => ROOT,
    getCanonicalFileName: (f) => f,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => "\n",
    fileExists: (f) => f in files || (f.startsWith(libDir()) && ts.sys.fileExists(f)),
    readFile: (f) => files[f] ?? (f.startsWith(libDir()) ? ts.sys.readFile(f) : undefined),
    directoryExists: (d) => Object.keys(files).some((f) => f.startsWith(d.endsWith("/") ? d : `${d}/`)) || d.startsWith(libDir()),
    getDirectories: () => [],
  };
  const program = ts.createProgram([FILE, `${ROOT}src/jsx.d.ts`], OPTIONS, host);
  const file = program.getSourceFile(FILE)!;
  const lineOf = (pos: number) => file.getLineAndCharacterOfPosition(pos).line + 1;
  const problems: TypeProblem[] = [];
  const diagnostics = [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file), ...program.getGlobalDiagnostics()];
  for (const d of diagnostics.slice(0, 12)) {
    const message = ts.flattenDiagnosticMessageText(d.messageText, " ");
    problems.push({ line: d.file === file && d.start !== undefined ? lineOf(d.start) : 0, message: `Type: ${explain(message)}` });
  }
  const checker = program.getTypeChecker();
  // ContentNode, as declared in jsx.d.ts.
  const jsxFile = program.getSourceFile(`${ROOT}src/jsx.d.ts`)!;
  const nodeDecl = jsxFile.statements.find((st): st is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(st) && st.name.text === "ContentNode")!;
  const contentNode = checker.getTypeAtLocation(nodeDecl.name);
  const shown = (e: ts.Expression) => checker.isTypeAssignableTo(checker.getTypeAtLocation(e), contentNode);
  const seen = new Set<number>();
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    // Tag and attribute names are names, not values.
    if (node.parent && (ts.isJsxOpeningElement(node.parent) || ts.isJsxSelfClosingElement(node.parent) || ts.isJsxClosingElement(node.parent)) && (node.parent as ts.JsxOpeningElement).tagName === node) return;
    // Names in types (as const, Content["x"]) are not values.
    if (ts.isTypeNode(node)) return;
    if (ts.isExpression(node) && !ts.isOmittedExpression(node) && node.kind !== ts.SyntaxKind.JsxText && !ts.isStringLiteral(node) && !ts.isJsxAttributes(node)) {
      const type = checker.getTypeAtLocation(node);
      const line = lineOf(node.getStart(file));
      if (type.flags & ts.TypeFlags.Any && !seen.has(line)) {
        seen.add(line);
        problems.push({ line, message: "A value of no known type (any): give it a real type." });
      }
    }
    // Every {expression} between tags, and any children={...}, is shown: content words, numbers or elements only.
    const isChild = ts.isJsxExpression(node) && node.expression && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent));
    const isChildrenProp = ts.isJsxExpression(node) && node.expression && ts.isJsxAttribute(node.parent) && node.parent.name.getText(file) === "children";
    if ((isChild || isChildrenProp) && !shown((node as ts.JsxExpression).expression!)) {
      problems.push({ line: lineOf(node.getStart(file)), message: `Shown on the page: ${checker.typeToString(checker.getTypeAtLocation((node as ts.JsxExpression).expression!))} is not content (only text(content.x), formatPrice(...), numbers and elements may be shown; never a string the code made).` });
    }
    // String(x) only for numbers: other values would turn into words ("[object Object]", "true").
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "String") {
      const arg = node.arguments[0];
      if (!arg || !(checker.getTypeAtLocation(arg).flags & ts.TypeFlags.NumberLike)) problems.push({ line: lineOf(node.getStart(file)), message: "String(...) takes only a number." });
    }
    // Template literals only with numbers inside, for the same reason.
    if (ts.isTemplateSpan(node) && !(checker.getTypeAtLocation(node.expression).flags & (ts.TypeFlags.NumberLike | ts.TypeFlags.StringLike))) {
      problems.push({ line: lineOf(node.getStart(file)), message: "Inside ${...} put only numbers or strings." });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return problems;
}

/** The type errors that matter here, said plainly for the writer. */
function explain(message: string): string {
  if (/ContentText|ContentNode/.test(message)) return `${message} (only text(content.x), formatPrice(...) or numbers may be shown: never a string the code made)`;
  if (/\[(?:words|linkBrand|imageBrand)\]/.test(message)) return `${message} (words, links and pictures must come from content)`;
  return message;
}

