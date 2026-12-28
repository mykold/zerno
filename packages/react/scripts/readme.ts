// Writes the API part of README.md from the sources: pnpm --filter zerno-react docs
import path from "node:path";
import * as ts from "typescript/ast";

import {
  about,
  code,
  example,
  exportsOf,
  signature,
  writeReference,
} from "../../core/scripts/reference.ts";

const ROOT = path.join(import.meta.dirname, "..");

// By what you need them for
const GROUPS: Record<string, string[]> = {
  Provider: ["ZernoProvider", "useZerno"],
  "One document": [
    "useDocument",
    "useDocHandle",
    "useDocSelector",
    "useDocText",
    "useDocumentProgress",
  ],
  "Many documents": ["useDocuments", "useDocHandles"],
  "People and powers": [
    "usePower",
    "useGroupMembers",
    "useDevices",
    "useKeyhive",
    "useKeyhiveVersion",
  ],
  "Who is here": ["usePresence"],
  Carets: ["holdCaret", "findCaret"],
};

const exported = exportsOf(ROOT);
const written = new Set<string>();

function describe(name: string): string {
  const node = exported.get(name);
  if (!node || !ts.isFunctionDeclaration(node)) {
    throw new Error(`${name} is not a function of the package`);
  }
  written.add(name);

  const all = node
    .getSourceFile()
    .statements.filter(ts.isFunctionDeclaration)
    .filter((other) => other.name?.text === name);
  const overloads = all.filter((other) => !other.body);
  const documented = all.find((other) => about(other));
  if (!documented) throw new Error(`Describe ${name}`);

  const signatures = overloads.length > 0 ? overloads : all;
  return [
    `#### \`${name}\``,
    code(signatures.map(signature).join("\n\n")),
    about(documented),
    example(documented),
  ]
    .filter(Boolean)
    .join("\n\n");
}

const sections: string[] = [];
for (const [title, names] of Object.entries(GROUPS)) {
  sections.push(`### ${title}`, ...names.map(describe));
}

sections.push("### Types");
for (const [name, node] of exported) {
  if (ts.isFunctionDeclaration(node)) {
    if (!written.has(name)) throw new Error(`Put ${name} into a group`);
    continue;
  }
  sections.push(code(node.getText().replace(/^export /, "")));
  if (about(node)) sections.push(about(node));
}
writeReference(ROOT, sections);
