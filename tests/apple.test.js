import { test } from "node:test";
import assert from "node:assert/strict";
import { loadCatalogue, catalogueStore, sizedArtwork, artworkFor } from "../js/data/apple.js";
import { getSong } from "../js/data/catalogue.js";
import { createStorage } from "../js/core/storage.js";
import { memoryBackend } from "./helpers.js";

test("sizedArtwork rewrites the size segment", () => {
  assert.equal(sizedArtwork("https://x/100x100bb.jpg", 300), "https://x/300x300bb.jpg");
  assert.equal(sizedArtwork("", 300), "");
});

test("a failed lookup sets an error state", async () => {
  catalogueStore.set({ status: "idle" });
  await loadCatalogue({ storage: null, fetchImpl: async () => ({ ok: false, status: 503 }) });
  assert.equal(catalogueStore.get().status, "error");
  assert.ok(catalogueStore.get().error);
});

test("a successful lookup fills songs and artwork and is cached", async () => {
  catalogueStore.set({ status: "idle" });
  const backend = memoryBackend();
  const storage = createStorage(backend);
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({
      results: [
        {
          trackId: 1499378607,
          previewUrl: "https://p/1.m4a",
          artworkUrl100: "https://a/100x100bb.jpg",
          trackViewUrl: "https://t"
        }
      ]
    })
  });
  await loadCatalogue({ storage, fetchImpl, now: 1000 });
  assert.equal(catalogueStore.get().status, "ready");
  assert.equal(getSong(1).audio, "https://p/1.m4a");
  assert.equal(artworkFor("after-hours", 600), "https://a/600x600bb.jpg");
  assert.ok(catalogueStore.get().missing > 0);
  assert.ok(backend.data.has("wavemusic.apple.v1"));

  catalogueStore.set({ status: "idle" });
  let fetched = false;
  await loadCatalogue({
    storage,
    fetchImpl: async () => {
      fetched = true;
    },
    now: 2000
  });
  assert.equal(fetched, false);
  assert.equal(catalogueStore.get().status, "ready");
});

test("an expired cache is used when the lookup fails, and replaced when it succeeds", async () => {
  const backend = memoryBackend();
  const storage = createStorage(backend);
  const day = 24 * 3600000;
  storage.write("apple.v1", {
    time: 1000,
    results: [{ trackId: 1499378607, previewUrl: "https://p/saved.m4a", artworkUrl100: "https://a/100x100bb.jpg" }]
  });

  // the cache is two days old and apple is down: use it, and say so
  catalogueStore.set({ status: "idle", savedAt: 0 });
  await loadCatalogue({ storage, fetchImpl: async () => ({ ok: false, status: 503 }), now: 1000 + 2 * day });
  assert.equal(catalogueStore.get().status, "ready");
  assert.equal(catalogueStore.get().savedAt, 1000);
  assert.ok(catalogueStore.get().error);
  assert.equal(getSong(1).audio, "https://p/saved.m4a");

  // a later successful lookup clears the notice and refreshes the cache
  await loadCatalogue({
    storage,
    fetchImpl: async () => ({ ok: true, json: async () => ({ results: [{ trackId: 1499378607, previewUrl: "https://p/new.m4a" }] }) }),
    now: 1000 + 2 * day
  });
  assert.equal(catalogueStore.get().status, "ready");
  assert.equal(catalogueStore.get().savedAt, 0);
  assert.equal(catalogueStore.get().error, "");
  assert.equal(getSong(1).audio, "https://p/new.m4a");
});

test("with no saved lookup at all, a failure is still an error", async () => {
  catalogueStore.set({ status: "idle", savedAt: 0 });
  await loadCatalogue({ storage: createStorage(memoryBackend()), fetchImpl: async () => ({ ok: false, status: 500 }) });
  assert.equal(catalogueStore.get().status, "error");
  assert.equal(catalogueStore.get().savedAt, 0);
});
