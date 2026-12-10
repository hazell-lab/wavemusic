// a small dependency-free lint for this codebase. it checks what has slipped
// through by hand before: syntax errors, unused or duplicate imports, unused
// private functions and constants, stray console calls in the app, and
// comments that break the house style (lowercase, plain).
// usage: node scripts/lint.js

import { spawnSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FOLDERS = ["js", "scripts", "tests"];
const FILES = ["sw.js"];

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

// blank out strings, template text and comments so names inside them do not count
export function stripCode(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, (m, lead) => lead + " ".repeat(m.length - lead.length))
    .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (m) => '"' + " ".repeat(Math.max(0, m.length - 2)) + '"');
}

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// the local names an import statement brings in
function importedNames(clause) {
  const names = [];
  const star = clause.match(/\*\s+as\s+([\w$]+)/);
  if (star) names.push(star[1]);
  const braces = clause.match(/\{([^}]*)\}/);
  if (braces) {
    braces[1]
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((part) => names.push(part.split(/\s+as\s+/).pop().trim()));
  }
  const def = clause.replace(/\{[^}]*\}/, "").replace(/\*\s+as\s+[\w$]+/, "").match(/^\s*([\w$]+)/);
  if (def) names.push(def[1]);
  return names;
}

export function lintSource(source, { app = false } = {}) {
  const problems = [];
  const lineOf = (index) => source.slice(0, index).split("\n").length;
  const code = stripCode(source);

  // imports: unused names and the same module imported twice
  const seen = new Map();
  const importRe = /^import\s+([\s\S]*?)\s+from\s+["']([^"']+)["'];?/gm;
  let match;
  const importSpans = [];
  while ((match = importRe.exec(source))) {
    importSpans.push([match.index, match.index + match[0].length]);
    const [, clause, from] = match;
    if (seen.has(from)) problems.push({ line: lineOf(match.index), message: "duplicate import of " + from });
    seen.set(from, true);
    for (const name of importedNames(clause)) {
      const body = importSpans.reduce((text, [a, b]) => text.slice(0, a) + " ".repeat(b - a) + text.slice(b), code);
      const used = new RegExp("(^|[^\\w$.]|\\.\\.\\.)" + escapeRe(name) + "(?![\\w$])").test(body) || new RegExp("\\$\\{[^}]*\\b" + escapeRe(name) + "\\b").test(source);
      if (!used) problems.push({ line: lineOf(match.index), message: "unused import " + name });
    }
  }

  // private top-level functions and constants that nothing uses
  const declRe = /^(?:async\s+)?(?:function\*?\s+([\w$]+)|(?:const|let)\s+([\w$]+)\s*=)/gm;
  while ((match = declRe.exec(code))) {
    const name = match[1] || match[2];
    const uses = code.match(new RegExp("(^|[^\\w$.]|\\.\\.\\.)" + escapeRe(name) + "(?![\\w$])", "g")) || [];
    const inTemplates = (source.match(new RegExp("\\$\\{[^}]*\\b" + escapeRe(name) + "\\b", "g")) || []).length;
    if (uses.length + inTemplates < 2) problems.push({ line: lineOf(match.index), message: "unused " + name });
  }

  // the app reports through toasts and the console stays quiet
  if (app) {
    const consoleRe = /\bconsole\.(log|debug|info)\(/g;
    while ((match = consoleRe.exec(code))) problems.push({ line: lineOf(match.index), message: "console." + match[1] + " left in app code" });
  }

  // comments are lowercase, like the rest of the codebase
  const commentRe = /(^|[^:\\"'`])\/\/ ([A-Z][a-z]+)/gm;
  while ((match = commentRe.exec(source))) {
    const before = source.slice(source.lastIndexOf("\n", match.index) + 1, match.index + match[1].length);
    // only real comments: skip anything inside a string on the same line
    if ((before.match(/["'`]/g) || []).length % 2) continue;
    problems.push({ line: lineOf(match.index), message: "comment starts with a capital: " + match[2] });
  }

  return problems;
}

async function main() {
  const files = [...FILES.map((f) => path.join(ROOT, f))];
  for (const folder of FOLDERS) files.push(...(await walk(path.join(ROOT, folder))));
  let count = 0;
  for (const file of files) {
    const rel = path.relative(ROOT, file).split(path.sep).join("/");
    const check = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    if (check.status !== 0) {
      console.error(rel + ": syntax error\n" + check.stderr.trim());
      count++;
      continue;
    }
    const source = (await readFile(file, "utf8")).replace(/\r\n/g, "\n");
    for (const p of lintSource(source, { app: rel.startsWith("js/") || rel === "sw.js" })) {
      console.error(rel + ":" + p.line + "  " + p.message);
      count++;
    }
  }
  if (count) {
    console.error("\n" + count + (count === 1 ? " problem" : " problems") + " in " + files.length + " files.");
    process.exitCode = 1;
  } else {
    console.log("Lint passed: " + files.length + " files, no problems.");
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
