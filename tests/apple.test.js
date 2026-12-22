import { test } from "node:test";
import assert from "node:assert/strict";
import { loadCatalogue, catalogueStore, sizedArtwork, artworkFor, previewFor, appleUrlFor, artistUrlFor } from "../js/data/apple.js";
import { SONGS, getArtist, getSong, lyricsUrlFor } from "../js/data/catalogue.js";
import { createStorage } from "../js/core/storage.js";
import { memoryBackend } from "./helpers.js";

test("sizedArtwork rewrites the size segment", () => {
  assert.equal(sizedArtwork("https://x/100x100bb.jpg", 300), "https://x/300x300bb.jpg");
  assert.equal(sizedArtwork("", 300), "");
});

test("the lyrics link searches for the artist and title, without guest names", () => {
  for (const song of SONGS) {
    const url = new URL(lyricsUrlFor(song.id));
    assert.equal(url.origin + url.pathname, "https://genius.com/search");
    const words = url.searchParams.get("q");
    assert.ok(words.startsWith(getArtist(song.artist).name + " "), words);
    assert.doesNotMatch(words, /\((with|feat)/i);
  }
  const guest = SONGS.find((s) => s.title === "APT. (with Bruno Mars)");
  assert.ok(lyricsUrlFor(guest.id).endsWith("%20APT."));
  assert.equal(lyricsUrlFor(0), "");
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
          trackViewUrl: "https://t",
          artistViewUrl: "https://artist"
        }
      ]
    })
  });
  await loadCatalogue({ storage, fetchImpl, now: 1000 });
  assert.equal(catalogueStore.get().status, "ready");
  assert.equal(previewFor(1), "https://p/1.m4a");
  assert.equal(appleUrlFor(1), "https://t");
  assert.equal(artistUrlFor(getSong(1).artist), "https://artist");
  // the catalogue itself is never written to
  assert.equal(getSong(1).audio, undefined);
  assert.ok(Object.isFrozen(getSong(1)));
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
  assert.equal(previewFor(1), "https://p/saved.m4a");

  // a later successful lookup clears the notice and refreshes the cache
  await loadCatalogue({
    storage,
    fetchImpl: async () => ({ ok: true, json: async () => ({ results: [{ trackId: 1499378607, previewUrl: "https://p/new.m4a" }] }) }),
    now: 1000 + 2 * day
  });
  assert.equal(catalogueStore.get().status, "ready");
  assert.equal(catalogueStore.get().savedAt, 0);
  assert.equal(catalogueStore.get().error, "");
  assert.equal(previewFor(1), "https://p/new.m4a");
});

test("with no saved lookup at all, a failure is still an error", async () => {
  catalogueStore.set({ status: "idle", savedAt: 0 });
  await loadCatalogue({ storage: createStorage(memoryBackend()), fetchImpl: async () => ({ ok: false, status: 500 }) });
  assert.equal(catalogueStore.get().status, "error");
  assert.equal(catalogueStore.get().savedAt, 0);
});

test("a fresh cache is used without asking apple", async () => {
  const storage = createStorage(memoryBackend());
  storage.write("apple.v1", { time: 1000, results: [{ trackId: 1499378607, previewUrl: "https://p/fresh.m4a" }] });
  catalogueStore.set({ status: "idle", savedAt: 0 });
  let fetched = false;
  await loadCatalogue({
    storage,
    fetchImpl: async () => {
      fetched = true;
      return { ok: false, status: 500 };
    },
    now: 1000 + 3600000
  });
  assert.equal(fetched, false);
  assert.equal(catalogueStore.get().status, "ready");
  assert.equal(catalogueStore.get().savedAt, 0);
  assert.equal(catalogueStore.get().error, "");
  assert.equal(previewFor(1), "https://p/fresh.m4a");
});

test("damaged cache data is ignored, not trusted", async () => {
  const day = 24 * 3600000;
  const broken = [
    "{not json",
    JSON.stringify("a string"),
    JSON.stringify({ time: 1000, results: "nope" }),
    JSON.stringify({ time: 1000, results: [null, 7, { previewUrl: "https://p/no-id.m4a" }] }),
    JSON.stringify({ time: "yesterday", results: [{ trackId: 1499378607, previewUrl: "https://p/bad.m4a" }] }),
    JSON.stringify({ time: -5, results: [{ trackId: 1499378607, previewUrl: "https://p/bad.m4a" }] })
  ];
  for (const raw of broken) {
    const backend = memoryBackend();
    backend.setItem("wavemusic.apple.v1", raw);
    const storage = createStorage(backend);

    // apple is down: with nothing usable saved, this is a plain error
    catalogueStore.set({ status: "idle", savedAt: 0 });
    await loadCatalogue({ storage, fetchImpl: async () => ({ ok: false, status: 503 }), now: 1000 + 2 * day });
    assert.equal(catalogueStore.get().status, "error", raw);
    assert.equal(catalogueStore.get().savedAt, 0, raw);

    // apple is back: the lookup works and overwrites the damaged entry
    await loadCatalogue({
      storage,
      fetchImpl: async () => ({ ok: true, json: async () => ({ results: [{ trackId: 1499378607, previewUrl: "https://p/ok.m4a" }] }) }),
      now: 1000 + 2 * day
    });
    assert.equal(catalogueStore.get().status, "ready", raw);
    assert.equal(storage.read("apple.v1", null).results[0].previewUrl, "https://p/ok.m4a", raw);
  }
});
