import ts from "typescript";

/**
 * Checks the code of one custom section (src/custom/<id>.tsx) before it is built: the AI's
 * code may use React and src/custom-api.ts only, draw with safe elements, and show only words
 * that come from its content. Run by the builder's server before every build and again by
 * `npm run check` here (scripts/validate.ts), so a site never builds with code that skips it.
 *
 * A real parser (TypeScript's), never patterns on text: comments and strings can't hide or fake
 * anything. The page's Content-Security-Policy (no outside requests, no inline scripts) and the
 * publish scan stay the outer walls; this check keeps code from even trying.
 *
 * Imported by Node directly (scripts/validate.ts) and by the builder (lib/custom-section), so
 * it uses only syntax that type stripping understands.
 */

export interface CustomProblem {
  /** 1-based line in the source, 0 when the problem is the whole file. */
  line: number;
  message: string;
}

/** Most a custom section's source may be (UTF-8 bytes). */
export const MAX_CUSTOM_SOURCE_BYTES = 12_000;
/** Most a custom section's own built script may be (gzip, bytes; scripts/custom-budget.mjs). */
export const MAX_CUSTOM_CHUNK_GZIP = 6_000;

/** The one module custom code imports from (besides react), as written from src/custom/<id>.tsx. */
export const CUSTOM_API_MODULE = "../custom-api";

/** What custom code may import from react: state and memo hooks, never refs, portals or element factories. */
export const REACT_IMPORTS = new Set(["useState", "useReducer", "useMemo", "useCallback", "useEffect", "useId", "Fragment", "memo"]);
const REACT_TYPES = new Set(["ReactNode", "CSSProperties", "FC", "ReactElement"]);

/** What src/custom-api.ts exports (kept equal to it by test/custom.test.tsx). */
export const API_EXPORTS = new Set(["useSite", "Picture", "SectionTitle", "SectionHead", "ItemTitle", "Icon", "AddToOrder", "formatPrice", "formHref", "buttons", "useRemembered"]);
const API_TYPES = new Set(["CustomProps", "Text", "Image", "Link", "Price", "Lang", "IconName"]);

/** Plain HTML and SVG elements custom code may draw. No scripts, frames, forms, inputs, media or raw images (use Picture). */
export const ALLOWED_TAGS = new Set([
  "div", "span", "p", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "dl", "dt", "dd",
  "strong", "em", "b", "i", "small", "mark", "sup", "sub", "abbr", "time", "br", "hr", "blockquote", "q", "cite",
  "figure", "figcaption", "article", "aside", "header", "footer", "nav",
  "table", "caption", "thead", "tbody", "tfoot", "tr", "th", "td",
  "details", "summary", "a", "button", "progress", "meter",
  "svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "linearGradient", "radialGradient", "stop", "title", "text", "tspan", "clipPath", "mask",
]);

/** Globals custom code can't name: the page, the network, storage, timers' string form, code from strings. */
const FORBIDDEN_GLOBALS = new Set([
  "window", "document", "globalThis", "self", "top", "parent", "frames", "opener", "location", "navigator", "history", "screen",
  "localStorage", "sessionStorage", "indexedDB", "caches", "cookieStore",
  "fetch", "XMLHttpRequest", "WebSocket", "WebSocketStream", "EventSource", "Request", "Response", "Headers", "FormData",
  "Worker", "SharedWorker", "ServiceWorker", "BroadcastChannel", "MessageChannel", "importScripts", "postMessage",
  "eval", "Function", "AsyncFunction", "GeneratorFunction", "Reflect", "Proxy", "WebAssembly",
  "require", "process", "module", "exports", "Image", "Audio", "Option", "open", "alert", "confirm", "prompt", "print",
  "setImmediate", "queueMicrotask", "importMeta",
]);

/** Properties that lead to the page, its storage or code from strings, whatever object they're on. */
const FORBIDDEN_PROPERTIES = new Set([
  "cookie", "innerHTML", "outerHTML", "insertAdjacentHTML", "srcdoc", "srcDoc", "write", "writeln", "execCommand",
  "ownerDocument", "defaultView", "view", "contentWindow", "contentDocument", "parentWindow", "getRootNode", "documentElement",
  "target", "currentTarget", "srcElement", "relatedTarget", "nativeEvent",
  "constructor", "__proto__", "prototype", "getPrototypeOf", "setPrototypeOf", "getOwnPropertyDescriptor", "getOwnPropertyDescriptors",
  "getOwnPropertyNames", "getOwnPropertySymbols", "defineProperty", "defineProperties", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__",
  "location", "open", "opener", "sendBeacon", "localStorage", "sessionStorage", "setAttribute", "setAttributeNS", "setHTMLUnsafe", "dangerouslySetInnerHTML",
]);

/** Attributes whose words people read or hear: they must come from content, like visible text. */
const SPOKEN_ATTRIBUTES = new Set(["alt", "title", "aria-label", "aria-description", "aria-roledescription", "aria-valuetext", "placeholder", "label"]);
const FORBIDDEN_ATTRIBUTES = new Set(["dangerouslySetInnerHTML", "ref", "srcDoc", "action", "formAction", "xlinkHref", "is"]);

/** Same-page links, pages of the site, phone and mail. Anything outside comes from content (checked links). */
const LITERAL_HREF = /^(#[\w-]*|\/[\w\-/]*(#[\w-]*)?|tel:\+?[\d\s-]+|mailto:[^\s<>"]+)$/;

const hasLetters = (s: string) => /\p{L}/u.test(s);

/** Problems with one custom section's source; an empty list means it may be built. */
export function checkCustomSource(source: string): CustomProblem[] {
  const problems: CustomProblem[] = [];
  const bytes = new TextEncoder().encode(source).length;
  if (bytes > MAX_CUSTOM_SOURCE_BYTES) {
    return [{ line: 0, message: `The code is ${bytes} bytes; the limit is ${MAX_CUSTOM_SOURCE_BYTES}. Make the section simpler.` }];
  }
  const syntax = ts.transpileModule(source, { reportDiagnostics: true, fileName: "section.tsx", compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).diagnostics ?? [];
  const file = ts.createSourceFile("section.tsx", source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const lineOf = (node: ts.Node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
  const add = (node: ts.Node | null, message: string) => problems.push({ line: node ? lineOf(node) : 0, message });
  for (const d of syntax) {
    const line = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line + 1 : 0;
    problems.push({ line, message: `Syntax: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}` });
  }
  if (problems.length) return problems;

  let defaults = 0;
  for (const statement of file.statements) checkTopLevel(statement);
  if (defaults !== 1) add(null, "Export exactly one component: `export default function Name({ content }: CustomProps<Content>) { ... }`.");

  function checkTopLevel(statement: ts.Statement) {
    if (ts.isImportDeclaration(statement)) return checkImport(statement);
    if (ts.isExportAssignment(statement)) {
      defaults += 1;
      return;
    }
    if (ts.isExportDeclaration(statement)) return add(statement, "Don't re-export: the file exports only its component.");
    const modifiers = ts.canHaveModifiers(statement) ? (ts.getModifiers(statement) ?? []) : [];
    const exported = modifiers.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    const isDefault = modifiers.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    if (isDefault) {
      defaults += 1;
      if (!ts.isFunctionDeclaration(statement)) add(statement, "The default export must be a function component.");
    } else if (exported && !ts.isTypeAliasDeclaration(statement) && !ts.isInterfaceDeclaration(statement)) {
      add(statement, "Only the default component may be exported (types may be).");
    }
  }

  function checkImport(node: ts.ImportDeclaration) {
    const from = ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : "";
    const clause = node.importClause;
    if (from !== "react" && from !== CUSTOM_API_MODULE) return add(node, `Import only from "react" or "${CUSTOM_API_MODULE}", not "${from}".`);
    if (!clause) return add(node, "Imports must name what they use.");
    if (clause.name) return add(node, `Use named imports from "${from}" (no default import).`);
    const bindings = clause.namedBindings;
    if (!bindings) return;
    if (!ts.isNamedImports(bindings)) return add(node, `Use named imports from "${from}" (no "* as").`);
    for (const el of bindings.elements) {
      const name = (el.propertyName ?? el.name).text;
      const typeOnly = clause.isTypeOnly || el.isTypeOnly;
      const values = from === "react" ? REACT_IMPORTS : API_EXPORTS;
      const types = from === "react" ? REACT_TYPES : API_TYPES;
      if (typeOnly ? !types.has(name) && !values.has(name) : !values.has(name) && !types.has(name)) {
        add(el, `"${name}" can't be imported from "${from}". Allowed: ${[...values].join(", ")}.`);
      } else if (!typeOnly && types.has(name) && !values.has(name)) {
        add(el, `"${name}" is a type: import it with \`import type\`.`);
      }
    }
  }

  const visit = (node: ts.Node): void => {
    checkNode(node);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return problems;

  function checkNode(node: ts.Node) {
    switch (node.kind) {
      case ts.SyntaxKind.ClassDeclaration:
      case ts.SyntaxKind.ClassExpression:
        return add(node, "Write function components; classes aren't allowed.");
      case ts.SyntaxKind.WithStatement:
      case ts.SyntaxKind.DebuggerStatement:
        return add(node, "This statement isn't allowed.");
      case ts.SyntaxKind.TaggedTemplateExpression:
        return add(node, "Tagged templates aren't allowed.");
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) return add(node, "Dynamic import isn't allowed.");
    if (ts.isMetaProperty(node)) return add(node, "import.meta isn't allowed.");
    if (ts.isIdentifier(node)) return checkIdentifier(node);
    if (ts.isPropertyAccessExpression(node) && FORBIDDEN_PROPERTIES.has(node.name.text)) return add(node, `".${node.name.text}" isn't available in custom sections.`);
    if (ts.isElementAccessExpression(node)) return checkElementAccess(node);
    // `const { cookie } = x` reads the property; `const [open] = ...` only names a value.
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const prop = node.propertyName ?? node.name;
      if ((ts.isIdentifier(prop) || ts.isStringLiteral(prop)) && FORBIDDEN_PROPERTIES.has(prop.text)) add(node, `"${prop.text}" isn't available in custom sections.`);
      return;
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ["setTimeout", "setInterval"].includes(node.expression.text)) {
      const first = node.arguments[0];
      if (!first || !(ts.isArrowFunction(first) || ts.isFunctionExpression(first))) add(node, `${node.expression.text} needs a function, never a string.`);
      return;
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || node.kind === ts.SyntaxKind.TemplateHead || node.kind === ts.SyntaxKind.TemplateMiddle || node.kind === ts.SyntaxKind.TemplateTail) {
      return checkString(node as ts.StringLiteralLike, (node as ts.LiteralLikeNode).text);
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) return checkElement(node);
    if (ts.isJsxText(node)) {
      if (hasLetters(node.text)) add(node, `Words in the code ("${node.text.trim().slice(0, 40)}"): every visible word must come from content, as { en, am }.`);
      return;
    }
    // A Text written into the code ({ en: "Open" }) is still words in the code.
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && (node.name.text === "en" || node.name.text === "am") && ts.isStringLiteralLike(node.initializer) && hasLetters(node.initializer.text)) {
      add(node, `Words in the code ("${node.initializer.text.slice(0, 40)}"): every visible word must come from content.`);
    }
  }

  function checkIdentifier(node: ts.Identifier) {
    if (!FORBIDDEN_GLOBALS.has(node.text)) return;
    const parent = node.parent;
    // A property's name (`x.open`, `{ open: ... }`) or a JSX attribute isn't the global.
    if (ts.isPropertyAccessExpression(parent) && parent.name === node) return;
    if ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isMethodDeclaration(parent)) && parent.name === node) return;
    if (ts.isJsxAttribute(parent)) return;
    if (ts.isImportSpecifier(parent) || inType(node)) return;
    // The section's own variable (`const [open, setOpen] = ...`) is fine; the global isn't.
    if (declaredInScope(node)) return;
    add(node, `"${node.text}" isn't available in custom sections.`);
  }

  /**
   * The name is declared by the code itself in a scope around this use (a parameter, a const in
   * an enclosing block, a function). A `var` declared deeper is not seen, so such code is
   * refused (the safe side).
   */
  function declaredInScope(node: ts.Identifier): boolean {
    const name = node.text;
    const binds = (b: ts.BindingName | undefined): boolean => {
      if (!b) return false;
      if (ts.isIdentifier(b)) return b.text === name;
      return b.elements.some((e) => !ts.isOmittedExpression(e) && binds(e.name));
    };
    const declares = (s: ts.Node): boolean => {
      if (ts.isVariableStatement(s)) return s.declarationList.declarations.some((d) => binds(d.name));
      if (ts.isFunctionDeclaration(s)) return s.name?.text === name;
      if (ts.isImportDeclaration(s)) {
        const named = s.importClause?.namedBindings;
        return Boolean(named && ts.isNamedImports(named) && named.elements.some((e) => e.name.text === name));
      }
      return false;
    };
    for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
      if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isCaseClause(n) || ts.isDefaultClause(n)) {
        if ((n.statements as ts.NodeArray<ts.Statement>).some(declares)) return true;
      }
      if (ts.isFunctionLike(n)) {
        if (n.parameters.some((p) => binds(p.name))) return true;
        if ((ts.isFunctionExpression(n) || ts.isFunctionDeclaration(n)) && n.name?.text === name) return true;
      }
      if ((ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n)) && n.initializer && ts.isVariableDeclarationList(n.initializer)) {
        if (n.initializer.declarations.some((d) => binds(d.name))) return true;
      }
      if (ts.isCatchClause(n) && n.variableDeclaration && binds(n.variableDeclaration.name)) return true;
    }
    return false;
  }

  /** A name used as a type (`image: Image`), not a value. */
  function inType(node: ts.Node): boolean {
    for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
      if (ts.isTypeNode(n)) return true;
      if (ts.isExpression(n) || ts.isStatement(n)) return false;
    }
    return false;
  }

  /** The string itself ends up as words on the page: `{"Open"}`, `{on ? "Open" : x}`, `{x || "None"}`. */
  function rendersAsText(node: ts.Node): boolean {
    let n: ts.Node = node;
    if (node.kind === ts.SyntaxKind.TemplateHead) n = node.parent;
    else if (node.kind === ts.SyntaxKind.TemplateMiddle || node.kind === ts.SyntaxKind.TemplateTail) n = node.parent.parent;
    for (;;) {
      const p: ts.Node = n.parent;
      if (ts.isParenthesizedExpression(p) || (ts.isConditionalExpression(p) && p.condition !== n)) n = p;
      else if (ts.isBinaryExpression(p) && p.right === n && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.PlusToken].includes(p.operatorToken.kind)) n = p;
      else return ts.isJsxExpression(p) && (ts.isJsxElement(p.parent) || ts.isJsxFragment(p.parent));
    }
  }

  function checkElementAccess(node: ts.ElementAccessExpression) {
    const key = node.argumentExpression;
    if (ts.isNumericLiteral(key) || ts.isIdentifier(key) || ts.isBinaryExpression(key) || ts.isPrefixUnaryExpression(key) || ts.isPostfixUnaryExpression(key) || ts.isPropertyAccessExpression(key)) return;
    if (ts.isStringLiteralLike(key) && FORBIDDEN_PROPERTIES.has(key.text)) return add(node, `"${key.text}" isn't available in custom sections.`);
    if (ts.isStringLiteralLike(key)) return add(node, `Use dot access (.${key.text}) instead of ["${key.text}"].`);
    add(node, "Use a number or a simple variable inside [ ].");
  }

  function checkString(node: ts.Node, text: string) {
    if (hasLetters(text) && rendersAsText(node)) add(node, `Words in the code ("${text.slice(0, 40)}"): every visible word must come from content, as { en, am }.`);
    if (/:\/\//.test(text) || /^\s*(javascript|vbscript|data):/i.test(text)) add(node, "Addresses can't be written in the code; links and pictures come from content.");
    if (/<\s*\/?\s*(script|iframe|form|object|embed)\b/i.test(text)) add(node, "HTML in strings isn't allowed.");
    // Words people read, written into an attribute (alt="...", aria-label="...").
    const attr = node.parent && ts.isJsxAttribute(node.parent) ? node.parent : null;
    if (attr) {
      const name = attr.name.getText(file);
      if (SPOKEN_ATTRIBUTES.has(name) && hasLetters(text)) add(node, `${name}="${text.slice(0, 40)}": words people read or hear must come from content.`);
      if (name === "className" && /(^|\s)(fixed|!fixed)(\s|$)/.test(text)) add(node, "The section must stay inside its own box: no `fixed` positioning.");
      if (name === "href" && !LITERAL_HREF.test(text)) add(node, `href="${text.slice(0, 40)}": write #anchors or /pages here; other links come from content.`);
    }
    if (text === "fixed" && isInsideStyle(node)) add(node, "The section must stay inside its own box: no fixed positioning.");
  }

  function isInsideStyle(node: ts.Node): boolean {
    for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
      if (ts.isJsxAttribute(n)) return n.name.getText(file) === "style";
    }
    return false;
  }

  function checkElement(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement) {
    const tag = node.tagName.getText(file);
    const intrinsic = /^[a-z]/.test(tag) && !tag.includes(".");
    if (intrinsic && !ALLOWED_TAGS.has(tag)) {
      const hint = tag === "img" ? " Use <Picture image={...} /> for pictures." : tag === "h1" ? " The page already has its h1: use <SectionTitle>." : ["form", "input", "textarea", "select"].includes(tag) ? " Link to a form section instead (formHref)." : "";
      add(node, `<${tag}> isn't allowed in custom sections.${hint}`);
    }
    for (const prop of node.attributes.properties) {
      if (ts.isJsxSpreadAttribute(prop)) {
        add(prop, "Spread attributes ({...x}) aren't allowed: write each attribute.");
        continue;
      }
      const name = prop.name.getText(file);
      if (FORBIDDEN_ATTRIBUTES.has(name)) add(prop, `The ${name} attribute isn't allowed.`);
      if (/^on[A-Z]/.test(name) && prop.initializer && ts.isStringLiteral(prop.initializer)) add(prop, `${name} must be a function, not a string.`);
      if (/^on[a-z]/.test(name)) add(prop, `${name}: inline event strings aren't allowed.`);
      if (intrinsic && name === "href" && tag !== "a") add(prop, `href is only for <a>.`);
    }
  }
}

/**
 * Checks that need types (run in the template's build, where TypeScript's libraries are
 * installed): [ ] may only take numbers, so code can't reach a property by a name it builds.
 */
export function checkCustomProgram(files: string[], options: ts.CompilerOptions): Map<string, CustomProblem[]> {
  const out = new Map<string, CustomProblem[]>();
  if (files.length === 0) return out;
  const program = ts.createProgram(files, { ...options, noEmit: true });
  const checker = program.getTypeChecker();
  for (const name of files) {
    const file = program.getSourceFile(name);
    if (!file) continue;
    const problems: CustomProblem[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isElementAccessExpression(node)) {
        const type = checker.getTypeAtLocation(node.argumentExpression);
        if (!(type.flags & ts.TypeFlags.NumberLike)) {
          problems.push({ line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1, message: "Inside [ ] use a number (an index); read properties with a dot." });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
    if (problems.length) out.set(name, problems);
  }
  return out;
}

/** One problem per line, naming the file, for the AI to fix. */
export function formatProblems(path: string, problems: CustomProblem[]): string[] {
  return problems.map((p) => `${path}${p.line ? `:${p.line}` : ""}: ${p.message}`);
}
