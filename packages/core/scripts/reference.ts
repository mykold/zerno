// Reads what a package exports, and writes about it into its README.md
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const [START, END] = ["<!-- api -->", "<!-- /api -->"];

/** What the package exports of its own, not what it passes on */
export function exportsOf(root: string): Map<string, ts.Declaration> {
  const entry = path.join(root, "src/index.ts");
  const program = ts.createProgram([entry], {
    module: ts.ModuleKind.NodeNext,
    target: ts.ScriptTarget.ESNext,
    jsx: ts.JsxEmit.ReactJSX,
    skipLibCheck: true,
  });
  const checker = program.getTypeChecker();
  const index = checker.getSymbolAtLocation(program.getSourceFile(entry)!)!;
  const source = path.join(root, "src").replaceAll("\\", "/");

  const exported = new Map<string, ts.Declaration>();
  for (const found of checker.getExportsOfModule(index)) {
    const isAlias = found.flags & ts.SymbolFlags.Alias;
    const symbol = isAlias ? checker.getAliasedSymbol(found) : found;
    const [declaration] = symbol.declarations ?? [];
    if (!declaration?.getSourceFile().fileName.startsWith(source)) continue;
    exported.set(found.name, declaration);
  }
  return exported;
}

export function has(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind)
  );
}

/** The comment above, without its tags */
export function about(node: ts.Node): string {
  const [doc] = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc);
  const text = ts.getTextOfJSDocComment(doc?.comment) ?? "";
  return text.replace(/\{@link (\w+)\s*\}/g, "`$1`").trim();
}

export function example(node: ts.Node): string {
  const [tag] = ts
    .getJSDocTags(node)
    .filter((t) => t.tagName.text === "example");
  return ts.getTextOfJSDocComment(tag?.comment) ?? "";
}

/** The declaration on as few lines as it has, without its body */
export function signature(node: ts.Node): string {
  const text = node.getText();
  const body = (node as ts.FunctionLikeDeclaration).body;
  const head = body ? text.slice(0, body.getStart() - node.getStart()) : text;
  return head
    .replace(/^(export |async |readonly |public )+/, "")
    .replace(ts.isClassElement(node) ? /^  /gm : "", "")
    .replace(/;?\s*$/, "");
}

export function code(text: string): string {
  return "```ts\n" + text + "\n```";
}

/** Puts the reference between the two marks in the README */
export function writeReference(root: string, sections: string[]): void {
  const file = path.join(root, "README.md");
  const readme = readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  const [before, rest] = readme.split(START);
  const [, after] = rest.split(END);
  const text = sections.join("\n\n");
  const next = `${before}${START}\n\n${text}\n\n${END}${after}`;
  if (next !== readme) writeFileSync(file, next);
}
