import { test } from "node:test";
import assert from "node:assert/strict";
import { lintSource } from "../scripts/lint.js";

const messages = (source, options) => lintSource(source, options).map((p) => p.message);

test("clean code passes, including names used only inside templates or spreads", () => {
  const source = [
    'import { a, b as c } from "./x.js";',
    'import * as C from "./y.js";',
    "const list = [1];",
    "// a lowercase comment",
    "export const out = () => `${a} ${C.z}` + c([...list]);"
  ].join("\n");
  assert.deepEqual(messages(source, { app: true }), []);
});

test("unused and duplicate imports are reported", () => {
  const source = ['import { used, unused } from "./x.js";', 'import { other } from "./x.js";', "export const v = used + other;"].join("\n");
  assert.deepEqual(messages(source), ["unused import unused", "duplicate import of ./x.js"]);
});

test("an unused private helper is reported, an exported one is not", () => {
  const source = ["const changed = (a, b) => a !== b;", "export const kept = 1;", "export function api() { return kept; }"].join("\n");
  assert.deepEqual(messages(source), ["unused changed"]);
});

test("console.log is reported only in app code, and capitalised comments everywhere", () => {
  const source = ['// Loads things', 'export const go = () => console.log("hi");', 'export const s = "// Not a comment";'].join("\n");
  assert.deepEqual(messages(source, { app: true }), ["console.log left in app code", "comment starts with a capital: Loads"]);
  assert.deepEqual(messages(source, { app: false }), ["comment starts with a capital: Loads"]);
});
