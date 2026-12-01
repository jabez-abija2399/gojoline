import ts from "typescript";
import { customTypeProblems } from "./custom-types.ts";
import { ARIA_STATES, LONG_NUMBER, MAX_CODE_DIGITS, MAX_SECTION_DIGITS, MAX_SHAPES, NUMBER_ATTRIBUTES, SHAPES, WORDLESS } from "./custom-rules.ts";
import { ALLOWED_ATTRIBUTES, ALLOWED_TAGS, API_EXPORTS, API_TYPES, CUSTOM_API_MODULE, LETTER_ATTRIBUTES, MAX_CUSTOM_SOURCE_BYTES, REACT_IMPORTS, REACT_TYPES } from "./custom-rules.ts";

export { ALLOWED_TAGS, API_EXPORTS, CUSTOM_API_MODULE, MAX_CUSTOM_CHUNK_GZIP, MAX_CUSTOM_SOURCE_BYTES, REACT_IMPORTS } from "./custom-rules.ts";

/**
 * Checks the code of one custom section (src/custom/<id>.tsx) before it is built. The same
 * function runs on Gojoline's server before every build (lib/custom-section) and inside the
 * template's own `npm run check` on the exact file that is then built (scripts/validate.ts).
 *
 * It is an allowlist, read with TypeScript's parser (comments and strings can't hide anything):
 * - no way to name a property it builds: `[ ]` takes number literals only (`at(list, i)` for
 *   indexes), no computed keys, no type casts, `any` or `unknown`;
 * - no way to reach the page: no globals or properties that lead to it, event handlers take no
 *   event, no refs, `this` or `arguments`, no getters, no `new` but Date, Map, Set and Intl;
 * - no words in the code: a string with letters may appear only where nobody reads it (class
 *   names, ARIA states, SVG drawing data, the few safe attributes), so every visible word comes
 *   from content, in every language, and passes the content checks;
 * - links only written out (#anchor, /page) or formHref(...); phone and mail through <BusinessLink>; content links only
 *   through <ContentLink>; no style but stagger(i); class names written out, the site's look only.
 *
 * The page's Content-Security-Policy (no eval, no outside requests or scripts), the prerender's
 * empty environment and the publish scan stay the outer walls.
 *
 * Imported by Node directly (scripts/validate.ts) and by the builder (lib/custom-section), so
 * it uses only syntax that type stripping understands.
 */

export interface CustomProblem {
  /** 1-based line in the source, 0 when the problem is the whole file. */
  line: number;
  message: string;
}

/** Names that lead to the page, the network, storage or code from strings: refused as free names and as properties. */
const FORBIDDEN_NAMES = new Set([
  "window", "document", "globalThis", "global", "self", "top", "parent", "frames", "opener", "location", "navigator", "navigation", "history", "screen",
  "localStorage", "sessionStorage", "indexedDB", "caches", "cookieStore", "cookie",
  "fetch", "XMLHttpRequest", "WebSocket", "WebSocketStream", "EventSource", "Request", "Response", "Headers", "FormData", "sendBeacon",
  "Worker", "SharedWorker", "ServiceWorker", "BroadcastChannel", "MessageChannel", "importScripts", "postMessage",
  "eval", "Function", "AsyncFunction", "GeneratorFunction", "Reflect", "Proxy", "WebAssembly", "Symbol",
  "require", "process", "module", "exports", "Image", "Audio", "Option", "open", "alert", "confirm", "prompt", "print",
  "setImmediate", "queueMicrotask",
  "innerHTML", "outerHTML", "insertAdjacentHTML", "srcdoc", "srcDoc", "write", "writeln", "execCommand",
  "ownerDocument", "defaultView", "view", "contentWindow", "contentDocument", "parentWindow", "getRootNode", "documentElement",
  "target", "currentTarget", "srcElement", "relatedTarget", "nativeEvent",
  "constructor", "__proto__", "prototype", "getPrototypeOf", "setPrototypeOf", "getOwnPropertyDescriptor", "getOwnPropertyDescriptors",
  "getOwnPropertyNames", "getOwnPropertySymbols", "defineProperty", "defineProperties", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__",
  "setAttribute", "setAttributeNS", "setHTMLUnsafe", "dangerouslySetInnerHTML",
  "fromCharCode", "fromCodePoint", "raw", "atob", "btoa", "escape", "unescape", "decodeURI", "decodeURIComponent",
  // Functions taken as values and run on other values (`(0).toString.call(35, 36)` spells "z").
  "call", "apply", "bind",
  // Values from text the code wrote, and formats that turn codes into words.
  "parse", "DisplayNames", "ListFormat", "RelativeTimeFormat", "Segmenter", "PluralRules", "Collator",
  // Text and memory that grow without bound.
  "repeat", "padStart", "padEnd", "assign",
  // Changing a list, map or set in place (an alias with a wider type could slip a made-up string in).
  "push", "unshift", "splice", "fill", "copyWithin", "set", "add", "clear",
  // Text from a pattern or an object's keys.
  "source", "flags", "stringify",
]);

/** Methods that turn values into text: called on the spot only, never taken as values. */
const TEXT_METHODS = new Set(["toString", "valueOf", "toLocaleString", "toLocaleDateString", "toLocaleTimeString", "toJSON", "toFixed", "toPrecision", "toExponential"]);
/** Array methods whose 2nd argument (Array.from: 3rd) would set `this` for a function taken as a value. */
const THIS_ARG = new Set(["map", "filter", "forEach", "some", "every", "find", "findIndex", "findLast", "findLastIndex", "flatMap"]);
/** Longest list Array.from may make. */
const MAX_LIST = 1000;

/**
 * The only built-in names custom code may read: pure helpers that reach neither the page, the
 * network, Node nor a way to make text out of numbers (their risky members are refused by name).
 */
export const PURE_GLOBALS = new Set([
  "Math", "JSON", "Number", "String", "Array", "Object", "Date", "Intl", "Map", "Set", "Boolean",
  "isNaN", "isFinite", "parseInt", "parseFloat", "undefined", "NaN", "Infinity", "setTimeout", "clearTimeout", "setInterval", "clearInterval",
]);

/** `new` only for these. */
const NEW_ALLOWED = new Set(["Date", "Map", "Set"]);
/** Bit operators: they turn numbers into patterns (a letter drawn as dots). */
const BITWISE = new Set([
  ts.SyntaxKind.AmpersandToken,
  ts.SyntaxKind.BarToken,
  ts.SyntaxKind.CaretToken,
  ts.SyntaxKind.LessThanLessThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanToken,
  ts.SyntaxKind.GreaterThanGreaterThanGreaterThanToken,
  ts.SyntaxKind.AmpersandEqualsToken,
  ts.SyntaxKind.BarEqualsToken,
  ts.SyntaxKind.CaretEqualsToken,
  ts.SyntaxKind.LessThanLessThanEqualsToken,
  ts.SyntaxKind.GreaterThanGreaterThanEqualsToken,
  ts.SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken,
]);
/** Attributes whose values may come from data anywhere (keys, content, links, ids, handlers). */
const DATA_SHAPE = "In a loop or a helper component, looks can't follow the data (that draws pictures or letters): use a fixed class, plus at most one selected/active condition on state (i === open ? \"...\" : \"...\").";
const FREE_ATTRIBUTES = new Set(["key", "style", "href", "aria-label", "id", "htmlFor", "aria-controls", "aria-labelledby", "aria-describedby"]);
/** Strings with letters any code may use: language codes, currencies, typeof results. */
const LETTER_WORDS = new Set(["en", "am", "ETB", "USD", "string", "number", "boolean"]);
/** Functions whose first argument is a key, not a word anyone reads. */
const KEY_ARGUMENT = new Set(["useRemembered", "formHref"]);

/** Same-page anchors and this site's pages (never `//`). Phone and mail links come only from content or <BusinessLink>. */
const LITERAL_HREF = /^(#[\w-]*|\/(?!\/)[\w\-/]*(#[\w-]*)?)$/;

/** Class names that would step outside the section's box or the site's look (design.css, styles.css). */
const BAD_CLASS: [RegExp, string][] = [
  [/(^|[\s:!])fixed($|\s)/, "no `fixed` positioning: the section stays inside its own box"],
  [/content-\[/, "no CSS content: every word comes from content"],
  [/\[/, "no arbitrary values ([...]) except aspect-[w/h]: use the site's tokens"],
  [/(^|[\s:])(text|bg|border|from|to|via|fill|stroke|ring|outline|decoration|divide|shadow|accent|caret|placeholder)-(slate|gray|grey|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)\b/, "no Tailwind palette colours: use primary, accent, surface, muted, line"],
  [/(^|[\s:])(font-serif|font-mono|text-xs|text-sm|uppercase|italic|tracking-\S+|leading-\S+)($|\s)/, "no font, case, tracking or leading changes (Amharic needs the site's own): use small-label, meta or badge for small text"],
];

const countDigits = (s: string) => s.replace(/[^0-9\u1369-\u137C]/gu, "").length;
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

  /** What the file imported, by local name. */
  const imported = new Set<string>();
  /** The functions this file declares by name (ownFunctions). */
  let functionsCache: Map<string, ts.Node> | null = null;
  /** Lengths of Array.from lists in this file, and simple shapes drawn. */
  let listTotal = 0;
  let shapes = 0;
  /** Digits the code writes for showing (text, strings, numbers between tags). */
  let digits = 0;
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
      if (el.propertyName && el.propertyName.text !== el.name.text) add(el, `Import "${name}" under its own name.`);
      const typeOnly = clause.isTypeOnly || el.isTypeOnly;
      const values = from === "react" ? REACT_IMPORTS : API_EXPORTS;
      const types = from === "react" ? REACT_TYPES : API_TYPES;
      if (typeOnly ? !types.has(name) && !values.has(name) : !values.has(name) && !types.has(name)) {
        add(el, `"${name}" can't be imported from "${from}". Allowed: ${[...values].join(", ")}.`);
      } else if (!typeOnly && types.has(name) && !values.has(name)) {
        add(el, `"${name}" is a type: import it with \`import type\`.`);
      }
      if (!typeOnly) imported.add(name);
    }
  }

  const visit = (node: ts.Node): void => {
    checkNode(node);
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (digits > MAX_SECTION_DIGITS) add(null, `The code writes ${digits} digits in all; at most ${MAX_SECTION_DIGITS} (numbers to show come from content).`);
  ownFunctions();
  if (problems.length === 0) problems.push(...customTypeProblems(source));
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
      case ts.SyntaxKind.ComputedPropertyName:
        return add(node, "Computed keys ([k]: ...) aren't allowed: write each key.");
      case ts.SyntaxKind.TypeAssertionExpression:
        return add(node, "Type casts aren't allowed: declare the right types instead.");
      case ts.SyntaxKind.AnyKeyword:
      case ts.SyntaxKind.UnknownKeyword:
        return add(node, "`any` and `unknown` aren't allowed: write the real type.");
      case ts.SyntaxKind.ThisKeyword:
        return add(node, "`this` isn't allowed.");
      case ts.SyntaxKind.GetAccessor:
      case ts.SyntaxKind.SetAccessor:
        return add(node, "Getters and setters aren't allowed.");
      case ts.SyntaxKind.DeleteExpression:
        return add(node, "`delete` isn't allowed.");
      case ts.SyntaxKind.TypePredicate:
        return add(node, "Type predicates (x is T, asserts x) aren't allowed.");
      case ts.SyntaxKind.RegularExpressionLiteral:
        return add(node, "Regular expressions aren't allowed.");
      // Type-level programs can keep the type check busy for minutes: plain types only.
      case ts.SyntaxKind.ConditionalType:
      case ts.SyntaxKind.MappedType:
      case ts.SyntaxKind.InferType:
      case ts.SyntaxKind.TemplateLiteralType:
      case ts.SyntaxKind.TypeQuery:
        return add(node, "Write plain types (no conditional, mapped, template or typeof types).");
      // A loop that may never end would hang the build: use .map, .filter or for...of over a list.
      case ts.SyntaxKind.WhileStatement:
      case ts.SyntaxKind.DoStatement:
      case ts.SyntaxKind.ForStatement:
      case ts.SyntaxKind.ForInStatement:
        return add(node, "Use .map, .filter or for...of over a list; while, do and for (;;) loops aren't allowed.");
      case ts.SyntaxKind.EnumDeclaration:
      case ts.SyntaxKind.ModuleDeclaration:
        return add(node, "Enums and namespaces aren't allowed.");
    }
    if (ts.isAsExpression(node)) {
      // `as const` only.
      if (!(ts.isTypeReferenceNode(node.type) && ts.isIdentifier(node.type.typeName) && node.type.typeName.text === "const")) add(node, "Type casts (as ...) aren't allowed: declare the right types instead.");
      return;
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) return add(node, "Dynamic import isn't allowed.");
    if (ts.isMetaProperty(node)) return add(node, "import.meta isn't allowed.");
    if (ts.isNewExpression(node)) {
      const callee = node.expression;
      const ok = (ts.isIdentifier(callee) && NEW_ALLOWED.has(callee.text)) || (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "Intl");
      if (!ok) add(node, "`new` is only for Date, Map, Set and Intl formats.");
      return;
    }
    if (ts.isIdentifier(node)) return checkIdentifier(node);
    if (ts.isPrivateIdentifier(node)) return add(node, "Private names aren't allowed.");
    if (ts.isElementAccessExpression(node)) {
      if (!ts.isNumericLiteral(node.argumentExpression)) add(node, "Inside [ ] write a number (list[0]); for a variable index use at(list, i), and read properties with a dot.");
      return;
    }
    if (ts.isCallExpression(node)) checkCall(node);
    if (ts.isTypeOfExpression(node)) {
      const p = node.parent;
      const compared = ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(p.operatorToken.kind);
      if (!compared) add(node, "typeof only in a comparison (typeof x === \"number\").");
    }
    if (ts.isPropertyAccessExpression(node) && TEXT_METHODS.has(node.name.text)) {
      const call = node.parent;
      if (!(ts.isCallExpression(call) && call.expression === node)) add(node, `.${node.name.text} must be called on the spot, never taken as a value.`);
    }
    // Functions live in the file's own declarations (so calls can be followed), not inside objects.
    if ((ts.isPropertyAssignment(node) && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) || ts.isMethodDeclaration(node)) {
      if (!ts.isClassLike(node.parent)) add(node, "Put functions in their own const or function, not in an object.");
    }
    if (ts.isSpreadAssignment(node)) add(node, "Object spread ({ ...x }) isn't allowed: write the fields.");
    if (ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isFunctionDeclaration(node) || ts.isBindingElement(node)) checkDeclaredNames(node);
    if (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) {
      const key = node.name.getText(file);
      if (["src", "href", "srcSet", "url", "action"].includes(key)) add(node, `An object with "${key}" can't be written in the code: pictures and links come from content.`);
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || node.kind === ts.SyntaxKind.TemplateHead || node.kind === ts.SyntaxKind.TemplateMiddle || node.kind === ts.SyntaxKind.TemplateTail) {
      return checkString(node, (node as ts.LiteralLikeNode).text);
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) return checkElement(node);
    // Where data repeats (loops, helper components), which element is drawn may depend only on state.
    if (ts.isConditionalExpression(node) && (isJsx(node.whenTrue) || isJsx(node.whenFalse)) && repeated(node) && !choiceOk(node.condition, [node.whenTrue, node.whenFalse])) add(node, DATA_SHAPE);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && isJsx(node.right) && repeated(node) && !choiceOk(node.left, [node.right])) add(node, DATA_SHAPE);
    if (ts.isJsxText(node)) {
      checkWritten(node, node.text);
      digits += countDigits(node.text);
    }
    // Bit operations turn numbers into patterns (letters drawn as dots): not allowed.
    if (ts.isBinaryExpression(node) && BITWISE.has(node.operatorToken.kind)) add(node, "Bit operations (&, |, ^, <<, >>) aren't allowed.");
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.TildeToken) add(node, "Bit operations (~) aren't allowed.");
    // Numbers written between tags count towards the section's digits; two side by side read as one.
    if (ts.isNumericLiteral(node) && ts.isJsxExpression(node.parent) && (ts.isJsxElement(node.parent.parent) || ts.isJsxFragment(node.parent.parent))) digits += node.text.replace(/\D/g, "").length;
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) checkAdjacentNumbers(node.children);
    // Assigning to a property or an index changes an object or list in place: only plain names may be assigned.
    if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment && !ts.isIdentifier(node.left)) add(node, "Only plain names may be assigned (no obj.x = ..., list[i] = ..., or destructuring into them).");
    if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && [ts.SyntaxKind.PlusPlusToken, ts.SyntaxKind.MinusMinusToken].includes(node.operator) && !ts.isIdentifier(node.operand)) add(node, "Only plain names may be changed with ++ or --.");
    // Long numbers in the code would show as phone or account numbers: those come from content.
    if (ts.isNumericLiteral(node) && node.text.replace(/\D/g, "").length > MAX_CODE_DIGITS) add(node, `Numbers longer than ${MAX_CODE_DIGITS} digits can't be written in the code (phones and accounts come from content).`);
    // Loops inside loops inside loops multiply: at most two levels of iteration.
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      if (iterationDepth(node) > 2) add(node, "At most two levels of loops (.map inside .map); flatten the data instead.");
    }
  }

  function checkCall(node: ts.CallExpression) {
    const callee = node.expression;
    if (ts.isIdentifier(callee) && ["setTimeout", "setInterval"].includes(callee.text)) {
      const first = node.arguments[0];
      if (!first || !(ts.isArrowFunction(first) || ts.isFunctionExpression(first))) add(node, `${callee.text} needs a function, never a string.`);
      // Timers only start in an effect (never while the page is rendered, so prerendering ends).
      if (!insideEffect(node)) add(node, `${callee.text} may only be called inside useEffect(() => { ... }).`);
    }
    if (ts.isIdentifier(callee)) checkCallee(node, callee);
    if (ts.isPropertyAccessExpression(callee)) {
      const method = callee.name.text;
      if (THIS_ARG.has(method) && node.arguments.length > 1) add(node, `.${method}(...) takes one argument (the function) here.`);
      if (/^toLocale(Date|Time)?String$/.test(method) && node.arguments.length > 1) add(node, `.${method}(...) takes at most the language, no options.`);
      if (method === "from" && ts.isIdentifier(callee.expression) && callee.expression.text === "Array") checkArrayFrom(node);
    }
    if (ts.isIdentifier(callee) && callee.text === "Array") add(node, `Array(...) isn't allowed: use Array.from({ length: n }, ...) with n a number up to ${MAX_LIST}.`);
    // Numbers to letters (n.toString(36)) would let code spell words and names.
    if (ts.isPropertyAccessExpression(callee) && ["toString", "toLocaleString"].includes(callee.name.text) && node.arguments.length > 0) {
      add(node, `.${callee.name.text}(...) with arguments isn't allowed: use formatPrice or the number itself.`);
    }
  }

  /** Text the code writes itself (JSX text, strings shown or compared): no letters of any kind, few digits. */
  function checkWritten(node: ts.Node, text: string) {
    if (!WORDLESS.test(text)) add(node, `Words or letter-like signs in the code ("${text.trim().slice(0, 40)}"): only digits, spaces and . , : ; · – — / ( ) + % # & ' ! ? may be written; every word comes from content.`);
    else if (LONG_NUMBER.test(text)) add(node, `More than ${MAX_CODE_DIGITS} digits in a row in the code ("${text.trim().slice(0, 40)}"): phone and account numbers come from content or <BusinessLink>.`);
  }

  /** The default export's function (the section itself). */
  function defaultFunction(): ts.Node | null {
    for (const st of file.statements) {
      if (ts.isFunctionDeclaration(st) && (ts.getModifiers(st) ?? []).some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) return st;
      if (ts.isExportAssignment(st) && ts.isIdentifier(st.expression)) return ownFunctions().get(st.expression.text) ?? null;
    }
    return null;
  }

  /**
   * Inside a loop's callback or a helper component (anything but the section's own body): data can
   * repeat there, so it may not choose looks.
   */
  function repeated(node: ts.Node): boolean {
    const main = defaultFunction();
    for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
      if (ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n)) {
        if (n === main) return false;
        if (ts.isVariableDeclaration(n.parent) && n.parent.initializer === n && main && ts.isVariableDeclaration(main) && main === n.parent) return false;
        return true;
      }
    }
    return false;
  }

  function isJsx(e: ts.Node): boolean {
    const x = ts.isParenthesizedExpression(e) ? e.expression : e;
    return ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x) || ts.isJsxFragment(x);
  }

  /** Names holding state (`const [open, setOpen] = useState(...)`, useRemembered) and ids (useId). */
  function hookNames(): { state: Set<string>; picked: Set<string>; ids: Set<string> } {
    const state = new Set<string>();
    const picked = new Set<string>();
    const ids = new Set<string>();
    // A list or set the visitor fills: it starts empty ([] or new Set()), so code can't seed a picture.
    const empty = (e: ts.Expression | undefined) => !!e && ((ts.isArrayLiteralExpression(e) && e.elements.length === 0) || (ts.isNewExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === "Set" && !e.arguments?.length));
    const visit = (n: ts.Node): void => {
      if (ts.isVariableDeclaration(n) && n.initializer && ts.isCallExpression(n.initializer) && ts.isIdentifier(n.initializer.expression)) {
        const hook = n.initializer.expression.text;
        if ((hook === "useState" || hook === "useRemembered") && ts.isArrayBindingPattern(n.name)) {
          const first = n.name.elements[0];
          if (first && ts.isBindingElement(first) && ts.isIdentifier(first.name)) {
            state.add(first.name.text);
            const initial = n.initializer.arguments[hook === "useState" ? 0 : 1];
            if (empty(initial)) picked.add(first.name.text);
          }
        }
        if (hook === "useId" && ts.isIdentifier(n.name)) ids.add(n.name.text);
      }
      ts.forEachChild(n, visit);
    };
    visit(file);
    return { state, picked, ids };
  }

  /** A plain name or a.b.c path, or a literal. */
  function simple(e: ts.Expression): boolean {
    if (ts.isIdentifier(e) || ts.isNumericLiteral(e) || ts.isStringLiteral(e)) return true;
    return ts.isPropertyAccessExpression(e) && simple(e.expression);
  }

  /**
   * A selected/active condition: a state value, its negation, state === a name, path or literal, or
   * membership in a list or set the visitor fills (picked.includes(i), picked.has(id)).
   */
  function stateCondition(e: ts.Expression): boolean {
    const { state, picked } = hookNames();
    if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression) && ["includes", "has"].includes(e.expression.name.text) && ts.isIdentifier(e.expression.expression) && picked.has(e.expression.expression.text)) {
      return e.arguments.length === 1 && simple(e.arguments[0]!);
    }
    if (ts.isParenthesizedExpression(e)) return stateCondition(e.expression);
    if (ts.isIdentifier(e)) return state.has(e.text);
    if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.ExclamationToken) return stateCondition(e.operand);
    if (ts.isBinaryExpression(e) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(e.operatorToken.kind)) {
      const isState = (x: ts.Expression) => ts.isIdentifier(x) && state.has(x.text);
      return (isState(e.left) && simple(e.right)) || (isState(e.right) && simple(e.left));
    }
    return false;
  }

  /** Every condition inside a class expression is a state condition. */
  function classConditionsOk(e: ts.Node): boolean {
    if (ts.isParenthesizedExpression(e)) return classConditionsOk(e.expression);
    if (ts.isConditionalExpression(e)) return stateCondition(e.condition) && classConditionsOk(e.whenTrue) && classConditionsOk(e.whenFalse);
    if (ts.isTemplateExpression(e)) return e.templateSpans.every((sp) => classConditionsOk(sp.expression));
    if (ts.isBinaryExpression(e)) {
      if (e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return stateCondition(e.left) && classConditionsOk(e.right);
      return classConditionsOk(e.left) && classConditionsOk(e.right);
    }
    return true;
  }

  /** An attribute value fixed in the code, a state condition, or an id from useId. */
  function fixedOrState(e: ts.Node): boolean {
    if (ts.isStringLiteral(e) || ts.isNumericLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) || e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword) return true;
    if (ts.isIdentifier(e) && hookNames().ids.has(e.text)) return true;
    if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && ["label", "formHref", "stagger"].includes(e.expression.text)) return true;
    return ts.isExpression(e) && stateCondition(e);
  }

  /** Drawing an element (or not) in a repeated place: on state, or on the content it then shows. */
  function choiceOk(test: ts.Expression, branches: ts.Expression[]): boolean {
    if (stateCondition(test)) return true;
    const t = ts.isParenthesizedExpression(test) ? test.expression : test;
    // `item.note && <p>{text(item.note)}</p>`: shown when there is content, and showing it.
    return simple(t) && !ts.isNumericLiteral(t) && !ts.isStringLiteral(t) && branches.some((b) => isJsx(b) && b.getText(file).includes(t.getText(file)));
  }

  /** Two numbers side by side between tags ({9112}{23344}, 0911{223}) would show as one long number. */
  function checkAdjacentNumbers(children: ts.NodeArray<ts.JsxChild>) {
    const numeric = (c: ts.JsxChild | undefined, side: "start" | "end"): boolean => {
      if (!c) return false;
      if (ts.isJsxText(c)) return /[0-9\u1369-\u137C]/u.test(side === "start" ? c.text.trimStart().charAt(0) : c.text.trimEnd().slice(-1)) && (side === "start" ? !/^\s/.test(c.text) : !/\s$/.test(c.text));
      return ts.isJsxExpression(c) && !!c.expression && !ts.isStringLiteral(c.expression) && !ts.isJsxElement(c.expression);
    };
    for (let i = 0; i + 1 < children.length; i++) {
      const a = children[i]!;
      const b = children[i + 1]!;
      const literal = (c: ts.JsxChild) => (ts.isJsxExpression(c) && !!c.expression && ts.isNumericLiteral(c.expression)) || ts.isJsxText(c);
      if (numeric(a, "end") && numeric(b, "start") && (literal(a) || literal(b))) add(b, "Two numbers side by side read as one: put a word from content or a separator between them.");
    }
  }

  /** How many iteration callbacks (map, filter, Array.from, for...of ...) contain this function, itself included. */
  function iterationDepth(fn: ts.Node): number {
    let depth = 0;
    for (let n: ts.Node | undefined = fn; n; n = n.parent) {
      if ((ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && ts.isCallExpression(n.parent) && n.parent.arguments.includes(n as ts.Expression)) {
        const callee = n.parent.expression;
        const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : "";
        if (["map", "flatMap", "filter", "forEach", "reduce", "reduceRight", "some", "every", "find", "findIndex", "findLast", "findLastIndex", "from", "toSorted", "sort"].includes(name)) depth += 1;
      }
      if (ts.isForOfStatement(n)) depth += 1;
    }
    return depth;
  }

  /** Array.from({ length: N }, fn): N a number written out, at most MAX_LIST; or Array.from(list) of a list. */
  function checkArrayFrom(node: ts.CallExpression) {
    if (node.arguments.length > 2) add(node, "Array.from takes at most two arguments here.");
    const first = node.arguments[0];
    if (first && ts.isObjectLiteralExpression(first)) {
      const length = first.properties.find((pr) => pr.name?.getText(file) === "length");
      const value = length && ts.isPropertyAssignment(length) ? length.initializer : undefined;
      if (!value || !ts.isNumericLiteral(value) || Number(value.text) > MAX_LIST) add(node, `Array.from({ length: n }): write n as a number up to ${MAX_LIST}.`);
      else {
        listTotal += Number(value.text);
        if (listTotal > MAX_LIST) add(node, `All Array.from lengths together may be at most ${MAX_LIST}.`);
      }
    }
  }

  /** Inside the function given to useEffect (directly, or in a function written inside it). */
  function insideEffect(node: ts.Node): boolean {
    for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
      if ((ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && ts.isCallExpression(n.parent) && ts.isIdentifier(n.parent.expression) && n.parent.expression.text === "useEffect" && imported.has("useEffect") && n.parent.arguments[0] === n) return true;
    }
    return false;
  }

  /**
   * A call by name reaches only: an import, a pure built-in, a function this file declares (by
   * `function` or `const f = () => ...`), or a function a hook returned (`const { text } = useSite()`,
   * `const [x, setX] = useState(...)`). Functions declared here may not call each other in a circle
   * (no recursion: a build must always end).
   */
  function checkCallee(node: ts.CallExpression, callee: ts.Identifier) {
    const name = callee.text;
    if (imported.has(name) || PURE_GLOBALS.has(name)) return;
    const decl = ownFunctions().get(name);
    if (decl) return;
    if (fromHook(callee)) return;
    add(node, `${name}(...): call only your own functions (function or const ... = () => ...), the imports and built-ins.`);
  }

  /** Whether the name is a binding taken from a hook's or an imported function's result. */
  function fromHook(id: ts.Identifier): boolean {
    let found = false;
    const visitDecl = (n: ts.Node): void => {
      if (ts.isVariableDeclaration(n) && !ts.isIdentifier(n.name) && n.initializer && ts.isCallExpression(n.initializer) && ts.isIdentifier(n.initializer.expression) && imported.has(n.initializer.expression.text)) {
        const names: string[] = [];
        const collect = (b: ts.BindingName) => {
          if (ts.isIdentifier(b)) names.push(b.text);
          else for (const e of b.elements) if (!ts.isOmittedExpression(e)) collect(e.name);
        };
        collect(n.name);
        if (names.includes(id.text)) found = true;
      }
      ts.forEachChild(n, visitDecl);
    };
    visitDecl(file);
    return found;
  }

  /** The functions this file declares by name, checked once for calls in a circle. */
  function ownFunctions(): Map<string, ts.Node> {
    if (functionsCache) return functionsCache;
    const fns = new Map<string, ts.Node>();
    const dupes = new Set<string>();
    const collect = (n: ts.Node): void => {
      let name: string | undefined;
      let body: ts.Node | undefined;
      if (ts.isFunctionDeclaration(n) && n.name) [name, body] = [n.name.text, n];
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer))) [name, body] = [n.name.text, n.initializer];
      if (name && body) {
        if (fns.has(name)) dupes.add(name);
        fns.set(name, body);
      }
      ts.forEachChild(n, collect);
    };
    collect(file);
    for (const d of dupes) fns.delete(d);
    functionsCache = fns;
    // Calls between own functions, then any circle.
    const calls = new Map<string, Set<string>>();
    for (const [name, body] of fns) {
      const out = new Set<string>();
      const walk = (n: ts.Node): void => {
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && fns.has(n.expression.text)) out.add(n.expression.text);
        // A function named as a value (passed on, stored) could be called from anywhere: count it as a call.
        if (ts.isIdentifier(n) && fns.has(n.text) && n !== (ts.isFunctionDeclaration(body) ? body.name : undefined) && !(ts.isCallExpression(n.parent) && n.parent.expression === n)) out.add(n.text);
        ts.forEachChild(n, walk);
      };
      ts.forEachChild(body, walk);
      calls.set(name, out);
    }
    const state = new Map<string, 1 | 2>();
    const cyclic = (name: string): boolean => {
      if (state.get(name) === 2) return false;
      if (state.get(name) === 1) return true;
      state.set(name, 1);
      for (const next of calls.get(name) ?? []) if (cyclic(next)) return true;
      state.set(name, 2);
      return false;
    };
    for (const name of fns.keys()) {
      state.clear();
      if (cyclic(name)) {
        add(fns.get(name)!, `${name} calls itself (directly or through other functions): recursion isn't allowed.`);
        break;
      }
    }
    return fns;
  }

  /** A name the code declares may not hide an imported one, nor be a forbidden name. */
  function checkDeclaredNames(node: ts.VariableDeclaration | ts.ParameterDeclaration | ts.FunctionDeclaration | ts.BindingElement) {
    const names: ts.Identifier[] = [];
    const collect = (b: ts.BindingName | undefined) => {
      if (!b) return;
      if (ts.isIdentifier(b)) names.push(b);
      else for (const e of b.elements) if (!ts.isOmittedExpression(e)) collect(e.name);
    };
    if (ts.isFunctionDeclaration(node)) {
      if (node.name) names.push(node.name);
    } else if (!ts.isBindingElement(node)) collect(node.name);
    for (const n of names) {
      if (imported.has(n.text) || API_EXPORTS.has(n.text) || REACT_IMPORTS.has(n.text)) add(n, `"${n.text}" is the name of an imported helper: choose another name.`);
      if (n.text === "arguments") add(n, "`arguments` isn't allowed.");
    }
    // `const { cookie } = x` reads a property by name.
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const prop = node.propertyName ?? node.name;
      if (ts.isIdentifier(prop) && FORBIDDEN_NAMES.has(prop.text)) add(node, `"${prop.text}" isn't available in custom sections.`);
    }
  }

  function checkIdentifier(node: ts.Identifier) {
    const parent = node.parent;
    if (inType(node) || ts.isImportSpecifier(parent) || ts.isTypeAliasDeclaration(parent) || ts.isInterfaceDeclaration(parent) || ts.isTypeParameterDeclaration(parent)) return;
    // A property's name (`x.y`, `{ y: 1 }`), an attribute's or a tag's name: not a lookup of a free name.
    if (ts.isPropertyAccessExpression(parent) && parent.name === node) {
      if (FORBIDDEN_NAMES.has(node.text)) add(node, `".${node.text}" isn't available in custom sections.`);
      return;
    }
    if ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isMethodDeclaration(parent)) && parent.name === node) return;
    if (ts.isBindingElement(parent) && parent.propertyName === node) return;
    if (ts.isJsxAttribute(parent)) return;
    if ((ts.isJsxOpeningElement(parent) || ts.isJsxSelfClosingElement(parent) || ts.isJsxClosingElement(parent)) && parent.tagName === node) return;
    if ((ts.isLabeledStatement(parent) || ts.isBreakOrContinueStatement(parent)) && parent.label === node) return;
    // Its own declarations.
    if ((ts.isVariableDeclaration(parent) || ts.isParameter(parent) || ts.isBindingElement(parent) || ts.isFunctionDeclaration(parent) || ts.isFunctionExpression(parent)) && parent.name === node) return;
    // Every other name is a value it reads: only its imports, its own names and a few pure built-ins.
    if (node.text === "arguments") return add(node, "`arguments` isn't allowed.");
    if (imported.has(node.text) || declaredInScope(node) || PURE_GLOBALS.has(node.text)) return;
    add(node, `"${node.text}" isn't available in custom sections (only your own names, the imports and ${[...PURE_GLOBALS].join(", ")}).`);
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

  /** A name or literal used as a type (`image: Image`, `kind: "a"`), not a value. */
  function inType(node: ts.Node): boolean {
    for (let n: ts.Node | undefined = node.parent; n; n = n.parent) {
      if (ts.isTypeNode(n)) return true;
      if (ts.isExpression(n) || ts.isStatement(n)) return false;
    }
    return false;
  }

  /**
   * Where a string ends up, through ( ), ?:, &&, ||, ??, + and templates: the attribute it is the
   * value of, or the call it is the first argument of. `edges` says whether it was glued to
   * other text by + or a template on its left or right (for class names).
   */
  function destination(node: ts.Node): { attr?: ts.JsxAttribute; call?: ts.CallExpression; left: boolean; right: boolean } {
    let n: ts.Node = node;
    let left = false;
    let right = false;
    if (node.kind === ts.SyntaxKind.TemplateHead) {
      right = true;
      n = node.parent;
    } else if (node.kind === ts.SyntaxKind.TemplateMiddle || node.kind === ts.SyntaxKind.TemplateTail) {
      left = true;
      right = node.kind === ts.SyntaxKind.TemplateMiddle;
      n = node.parent.parent;
    }
    for (;;) {
      const p: ts.Node = n.parent;
      if (ts.isParenthesizedExpression(p) || (ts.isConditionalExpression(p) && p.condition !== n)) n = p;
      else if (ts.isBinaryExpression(p) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(p.operatorToken.kind)) n = p;
      else if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && p.right === n) n = p;
      else if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        if (p.left === n) right = true;
        else left = true;
        n = p;
      } else if (ts.isTemplateSpan(p)) n = p.parent;
      else if (ts.isJsxExpression(p)) {
        n = p;
      } else if (ts.isJsxAttribute(p)) return { attr: p, left, right };
      else if (ts.isCallExpression(p) && p.arguments[0] === n) return { call: p, left, right };
      else return { left, right };
    }
  }

  function checkString(node: ts.Node, text: string) {
    if (ts.isImportDeclaration(node.parent) || inType(node)) return;
    if (/:\/\/|^\s*\/\//.test(text) || /^\s*(javascript|vbscript|data):/i.test(text)) add(node, "Addresses can't be written in the code; links and pictures come from content.");
    const to = destination(node);
    const attr = to.attr?.name.getText(file);
    // Class names and the like are never shown, but stay plain ASCII.
    if ((attr === "className" || (attr && LETTER_ATTRIBUTES.has(attr))) && !/^[\x20-\x7e]*$/.test(text)) add(node, `${attr}: plain ASCII only.`);
    if (attr === "className") {
      for (const [re, why] of BAD_CLASS) if (re.test(text.replace(/(^|\s)aspect-\[\d+\/\d+\]/g, " "))) add(node, `className "${text.slice(0, 40)}": ${why}.`);
      return;
    }
    // Written-out links are checked whole by checkHref.
    if (attr === "href" && to.attr?.initializer && ts.isStringLiteral(to.attr.initializer)) return;
    if (LETTER_WORDS.has(text)) return;
    if (attr && LETTER_ATTRIBUTES.has(attr)) return;
    if (to.call && ts.isIdentifier(to.call.expression) && KEY_ARGUMENT.has(to.call.expression.text) && imported.has(to.call.expression.text) && /^[a-z0-9-]*$/.test(text)) return;
    // Text that may be shown (not an attribute) counts towards the section's digits.
    if (!to.attr) digits += countDigits(text);
    if (!hasLetters(text)) return checkWritten(node, text);
    add(node, `Words in the code ("${text.slice(0, 40)}"): every word must come from content, as { en, am } (only class names, ARIA states, drawing data and keys may be written in the code).`);
  }

  /** The handler takes no event: a function with no parameters, written here or declared in this file. */
  function handlerTakesNoEvent(expr: ts.Expression): boolean {
    if ((ts.isArrowFunction(expr) || ts.isFunctionExpression(expr)) && expr.parameters.length === 0) return true;
    if (!ts.isIdentifier(expr)) return false;
    let found: ts.SignatureDeclaration | null = null;
    let count = 0;
    const find = (n: ts.Node): void => {
      if (ts.isFunctionDeclaration(n) && n.name?.text === expr.text) {
        count += 1;
        found = n;
      }
      if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === expr.text) {
        count += 1;
        found = n.initializer && (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer)) ? n.initializer : null;
      }
      ts.forEachChild(n, find);
    };
    find(file);
    const fn = found as ts.SignatureDeclaration | null;
    return count === 1 && fn !== null && fn.parameters.length === 0;
  }

  function checkElement(node: ts.JsxOpeningElement | ts.JsxSelfClosingElement) {
    const tag = node.tagName.getText(file);
    const intrinsic = /^[a-z]/.test(tag) && !tag.includes(".");
    if (intrinsic && !ALLOWED_TAGS.has(tag)) {
      const hint = tag === "img" ? " Use <Picture image={...} /> for pictures." : tag === "h1" ? " The page already has its h1: use <SectionTitle>." : ["form", "input", "textarea", "select"].includes(tag) ? " Link to a form section instead (formHref)." : "";
      add(node, `<${tag}> isn't allowed in custom sections.${hint}`);
    }
    // Plain elements, the imported helpers, or a component this file declares (followed like a call: no recursion).
    if (!intrinsic && !imported.has(tag) && !ownFunctions().has(tag)) add(node, `<${tag}>: only plain elements, the imported helpers and components declared in this file can be drawn.`);
    // The build keeps only the icons it finds written out: an icon's name is always a literal.
    if (tag === "Icon") {
      const nameAttr = node.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(file) === "name");
      const literal = nameAttr && ts.isJsxAttribute(nameAttr) && nameAttr.initializer && ts.isStringLiteral(nameAttr.initializer) && /^[a-z-]+$/.test(nameAttr.initializer.text);
      if (!literal) add(node, '<Icon> needs its name written out: <Icon name="star" />.');
    }
    if (intrinsic && SHAPES.has(tag)) {
      shapes += 1;
      if (shapes === MAX_SHAPES + 1) add(node, `At most ${MAX_SHAPES} shapes (circle, ellipse, rect, line) per section.`);
      if (iterationDepth(node) > 0) add(node, "Shapes are written out one by one, never made in a loop.");
    }
    for (const prop of node.attributes.properties) {
      if (ts.isJsxSpreadAttribute(prop)) {
        add(prop, "Spread attributes ({...x}) aren't allowed: write each attribute.");
        continue;
      }
      const name = prop.name.getText(file);
      const value = prop.initializer && ts.isJsxExpression(prop.initializer) ? prop.initializer.expression : prop.initializer;
      if (name === "className" && value && !isClassExpression(value)) add(prop, "Write class names out in className (literals, conditions and buttons.primary/outline only), never from a variable or content.");
      // In loops and helper components, looks can't follow the data (that draws pictures and letters):
      // a fixed class, plus at most a selected/active condition on state.
      if (value && repeated(node) && !/^on[A-Z]/.test(name)) {
        if (name === "className" ? !classConditionsOk(value) : intrinsic && !FREE_ATTRIBUTES.has(name) && !fixedOrState(value)) add(prop, DATA_SHAPE);
      }
      if (/^on[A-Z]/.test(name)) {
        if (!value || ts.isStringLiteral(value) || !handlerTakesNoEvent(value)) add(prop, `${name} must be a function with no parameters (() => setOpen(!open)); the event isn't available.`);
        continue;
      }
      if (name === "dangerouslySetInnerHTML" || name === "ref") {
        add(prop, `The ${name} attribute isn't allowed.`);
        continue;
      }
      if (!intrinsic) continue;
      if (!ALLOWED_ATTRIBUTES.has(name) && !ARIA_STATES.has(name) && name !== "aria-label") {
        add(prop, `The ${name} attribute isn't allowed here.`);
        continue;
      }
      if (NUMBER_ATTRIBUTES.has(name) && value && ts.isStringLiteral(value) && !/^\d+(\.\d+)?%?$/.test(value.text)) add(prop, `${name} takes a number.`);
      if (name === "href") checkHref(prop, tag, value);
      if (name === "style") {
        const ok = value && ts.isCallExpression(value) && ts.isIdentifier(value.expression) && value.expression.text === "stagger" && imported.has("stagger");
        if (!ok) add(prop, "style can only be stagger(i) (for the site's reveal); use class names for everything else.");
      }
    }
  }

  /**
   * Class names written out: literals, ?:, &&, ||, +, templates of these, and buttons.primary /
   * buttons.outline. Where pieces are glued (+, templates), a space must sit at the joint, so
   * "fix" + "ed" can't make "fixed".
   */
  function isClassExpression(e: ts.Node): boolean {
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return true;
    if (ts.isParenthesizedExpression(e)) return isClassExpression(e.expression);
    if (ts.isConditionalExpression(e)) return isClassExpression(e.whenTrue) && isClassExpression(e.whenFalse);
    if (ts.isTemplateExpression(e)) {
      const texts = [e.head.text, ...e.templateSpans.map((sp) => sp.literal.text)];
      const last = e.templateSpans.length - 1;
      // Before each expression: nothing (the start) or a space; after it: nothing (the end) or a space.
      const joints = e.templateSpans.every((_, i) => (i === 0 ? texts[0] === "" || /\s$/.test(texts[0]!) : /\s$/.test(texts[i]!)) && (i === last ? texts[i + 1] === "" || /^\s/.test(texts[i + 1]!) : /^\s/.test(texts[i + 1]!)));
      if (!joints) add(e, "Join class names with spaces at the edges, never inside a name.");
      return e.templateSpans.every((sp) => isClassExpression(sp.expression));
    }
    if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) return isClassExpression(e.right);
      if (op === ts.SyntaxKind.PlusToken) {
        const left = edge(e.left, "end");
        const right = edge(e.right, "start");
        if (!((left !== null && /\s$/.test(left)) || (right !== null && /^\s/.test(right)))) add(e, "Join class names with spaces at the edges (\"a \" + x), never inside a name.");
        return isClassExpression(e.left) && isClassExpression(e.right);
      }
      if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken) return isClassExpression(e.left) && isClassExpression(e.right);
      return false;
    }
    return ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === "buttons" && imported.has("buttons") && ["primary", "outline"].includes(e.name.text);
  }

  /** The written-out text at one end of a class expression, or null when it isn't known. */
  function edge(e: ts.Node, side: "start" | "end"): string | null {
    if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
    if (ts.isParenthesizedExpression(e)) return edge(e.expression, side);
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) return edge(side === "start" ? e.left : e.right, side);
    if (ts.isTemplateExpression(e)) return side === "start" ? e.head.text || null : e.templateSpans.at(-1)!.literal.text || null;
    return null;
  }

  function checkHref(prop: ts.JsxAttribute, tag: string, value: ts.Expression | ts.JsxElement | ts.JsxSelfClosingElement | ts.JsxFragment | undefined) {
    if (tag !== "a") return add(prop, "href is only for <a>.");
    if (value && ts.isStringLiteral(value)) {
      if (!LITERAL_HREF.test(value.text)) add(prop, `href="${value.text.slice(0, 40)}": write #anchors or /pages here; phone and mail through <BusinessLink>, other links from content through <ContentLink>.`);
      return;
    }
    const ok = value && ts.isCallExpression(value) && ts.isIdentifier(value.expression) && value.expression.text === "formHref" && imported.has("formHref");
    if (!ok) add(prop, "href must be written out (#anchor, /page) or formHref(\"form-id\"); links from content go through <ContentLink link={...}>.");
  }
}

/** Every string and JSX text in the code (for the safety words check). */
export function codeStrings(source: string): string[] {
  const file = ts.createSourceFile("section.tsx", source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    // Object keys too ({ SEND: 0 } would turn into words through its keys).
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name)) out.push(node.name.text);
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || node.kind === ts.SyntaxKind.TemplateHead || ts.isJsxText(node)) {
      const text = (node as ts.LiteralLikeNode).text;
      if (text.trim()) out.push(text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

/** Same-page anchors the code links to (href="#x", formHref("x")): each must be an id on the page. */
export function codeAnchors(source: string): string[] {
  const file = ts.createSourceFile("section.tsx", source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxAttribute(node) && node.name.getText(file) === "href" && node.initializer && ts.isStringLiteral(node.initializer)) {
      const m = /^#([\w-]+)$/.exec(node.initializer.text);
      if (m) out.push(m[1]!);
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "formHref" && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) out.push(node.arguments[0].text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return [...new Set(out)];
}

/** One problem per line, naming the file, for the AI to fix. */
export function formatProblems(path: string, problems: CustomProblem[]): string[] {
  return problems.map((p) => `${path}${p.line ? `:${p.line}` : ""}: ${p.message}`);
}
