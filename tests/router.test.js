import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHash, formatHash } from "../js/router.js";

test("parseHash reads the route, its parameter and its query", () => {
  assert.deepEqual(parseHash(""), { name: "home", param: "", query: {} });
  assert.deepEqual(parseHash("#album/after-hours"), { name: "album", param: "after-hours", query: {} });
  assert.deepEqual(parseHash("#search?q=love&type=songs"), { name: "search", param: "", query: { q: "love", type: "songs" } });
  assert.deepEqual(parseHash("#category/hip-hop?q=k%C3%A9ndrick"), { name: "category", param: "hip-hop", query: { q: "kéndrick" } });
  // the original app's "#/" prefix still works
  assert.equal(parseHash("#/library").name, "library");
});

test("parseHash keeps a broken escape instead of throwing", () => {
  assert.deepEqual(parseHash("#artist/%E0%A4%A"), { name: "artist", param: "%E0%A4%A", query: {} });
});

test("formatHash is the reverse of parseHash and drops empty values", () => {
  assert.equal(formatHash("search", "", { q: "", type: "", era: "" }), "#search");
  assert.equal(formatHash("search", "", { q: "love & war", era: "2010s" }), "#search?q=love+%26+war&era=2010s");
  const hash = formatHash("category", "r-and-b", { q: "rosé", type: "songs" });
  assert.deepEqual(parseHash(hash), { name: "category", param: "r-and-b", query: { q: "rosé", type: "songs" } });
});
