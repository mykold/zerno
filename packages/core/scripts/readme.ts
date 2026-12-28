// Writes the API part of README.md from the sources: pnpm --filter zerno-core docs
import path from "node:path";
import * as ts from "typescript/ast";

import {
  about,
  code,
  example,
  exportsOf,
  has,
  signature,
  writeReference,
} from "./reference.ts";

const ROOT = path.join(import.meta.dirname, "..");
const exported = exportsOf(ROOT);

function isPublic(member: ts.ClassElement): boolean {
  return (
    !ts.isConstructorDeclaration(member) &&
    !has(member, ts.SyntaxKind.PrivateKeyword) &&
    !ts.getJSDocTags(member).some((tag) => tag.tagName.text === "internal")
  );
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

writeReference(ROOT, sections);
