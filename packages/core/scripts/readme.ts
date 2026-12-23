// Writes the API part of README.md from the sources: pnpm --filter zerno-core docs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = path.join(import.meta.dirname, "..");
const README = path.join(ROOT, "README.md");
const [START, END] = ["<!-- api -->", "<!-- /api -->"];

const program = ts.createProgram([path.join(ROOT, "src/index.ts")], {
  module: ts.ModuleKind.NodeNext,
  target: ts.ScriptTarget.ESNext,
  skipLibCheck: true,
});
const checker = program.getTypeChecker();
const index = program.getSourceFile(path.join(ROOT, "src/index.ts"))!;

/** What the package exports of its own, not what it passes on */
const exported = new Map<string, ts.Declaration>();
for (const found of checker.getExportsOfModule(
  checker.getSymbolAtLocation(index)!,
)) {
  const isAlias = found.flags & ts.SymbolFlags.Alias;
  const symbol = isAlias ? checker.getAliasedSymbol(found) : found;
  const [declaration] = symbol.declarations ?? [];
  if (!declaration?.getSourceFile().fileName.includes("/core/src/")) continue;
  exported.set(found.name, declaration);
}

function has(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind)
  );
}

/** The comment above, without its tags */
function about(node: ts.Node): string {
  const [doc] = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc);
  const text = ts.getTextOfJSDocComment(doc?.comment) ?? "";
  return text.replace(/\{@link (\w+)\s*\}/g, "`$1`").trim();
}

function example(node: ts.Node): string {
  const [tag] = ts
    .getJSDocTags(node)
    .filter((t) => t.tagName.text === "example");
  return ts.getTextOfJSDocComment(tag?.comment) ?? "";
}

/** The declaration on as few lines as it has, without its body */
function signature(node: ts.Node): string {
  const text = node.getText();
  const body = (node as ts.FunctionLikeDeclaration).body;
  const head = body ? text.slice(0, body.getStart() - node.getStart()) : text;
  return head
    .replace(/^(export |async |readonly |public )+/, "")
    .replace(ts.isClassElement(node) ? /^  /gm : "", "")
    .replace(/;?\s*$/, "");
}

function isPublic(member: ts.ClassElement): boolean {
  return (
    !ts.isConstructorDeclaration(member) &&
    !has(member, ts.SyntaxKind.PrivateKeyword) &&
    !ts.getJSDocTags(member).some((tag) => tag.tagName.text === "internal")
  );
}

function code(text: string): string {
  return "```ts\n" + text + "\n```";
}

function describe(name: string, node: ts.ClassDeclaration): string {
  const parts = [`### ${name}`, about(node), example(node)];
  for (const member of node.members.filter(isPublic)) {
    if (!about(member))
      throw new Error(`${name}: describe ${member.getText()}`);
    parts.push(code(signature(member)), about(member));
  }
  return parts.filter(Boolean).join("\n\n");
}

const sections: string[] = [];
const done = new Set<string>();

// The services, by the name they have in `zerno`
const zerno = exported.get("Zerno") as ts.ClassDeclaration;
const own: ts.ClassElement[] = [];
for (const member of zerno.members.filter(isPublic)) {
  const type = ts.isPropertyDeclaration(member) && member.type?.getText();
  const service = type && exported.get(type);
  if (!type || !service || !ts.isClassDeclaration(service)) {
    own.push(member);
    continue;
  }
  sections.push(describe(`\`zerno.${member.name!.getText()}\``, service));
  done.add(type);
}
const itself = ["### `zerno`"];
for (const member of own) itself.push(code(signature(member)), about(member));
sections.unshift(itself.filter(Boolean).join("\n\n"));
done.add("Zerno");

const functions = ["### Functions"];
const errors: string[] = [];
const types = ["### Types"];
for (const [name, node] of exported) {
  if (done.has(name)) continue;
  if (ts.isClassDeclaration(node)) {
    if (name.endsWith("Error")) errors.push(`\`${name}\``);
    else sections.push(describe(`\`${name}\``, node));
  } else if (ts.isFunctionDeclaration(node)) {
    functions.push(code(signature(node)), about(node));
  } else if (name !== "ZernoOptions") {
    types.push(code(node.getText().replace(/^export /, "")), about(node));
  }
}
functions.push(`Errors to catch: ${errors.join(", ")}.`);
sections.push(functions.filter(Boolean).join("\n\n"));
sections.push(types.filter(Boolean).join("\n\n"));

const readme = readFileSync(README, "utf8").replaceAll("\r\n", "\n");
const [before, rest] = readme.split(START);
const [, after] = rest.split(END);
const next = `${before}${START}\n\n${sections.join("\n\n")}\n\n${END}${after}`;
if (next !== readme) writeFileSync(README, next);
