import { test } from "node:test";
import assert from "node:assert/strict";
import { dropIndex } from "../js/ui/reorder.js";

test("dropIndex finds the gap under the pointer", () => {
  const mids = [100, 200, 300];
  assert.equal(dropIndex(50, mids), 0);
  assert.equal(dropIndex(150, mids), 1);
  assert.equal(dropIndex(250, mids), 2);
  assert.equal(dropIndex(999, mids), 3);
  // exactly on a midpoint stays above it
  assert.equal(dropIndex(200, mids), 1);
  assert.equal(dropIndex(10, []), 0);
});
