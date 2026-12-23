import { test } from "node:test";
import assert from "node:assert/strict";
import { SONGS, getSong, artistName, albumTitle, artistHref, lyricsUrlFor } from "../js/data/catalogue.js";
import { previewFor, artworkFor, appleUrlFor } from "../js/data/apple.js";
import { getFound, remember, songFromApple, saveFound, restoreFound, refreshFound } from "../js/data/found.js";
import { createAppleSearch, idsFromResults } from "../js/search/apple-search.js";
import { createStorage } from "../js/core/storage.js";
import { createLibrary } from "../js/library/library.js";
import { memoryBackend } from "./helpers.js";

const row = (id, extra = {}) => ({
  kind: "song",
  trackId: id,
  collectionId: id + 500000,
  trackName: "Song " + id,
  artistName: "Somebody",
  collectionName: "A Record",
  trackTimeMillis: 201000,
  releaseDate: "2021-05-01T07:00:00Z",
  primaryGenreName: "R&B/Soul",
  previewUrl: "https://x.test/" + id + ".m4a",
  artworkUrl100: "https://x.test/" + id + "/100x100bb.jpg",
  trackViewUrl: "https://x.test/song/" + id,
  ...extra
});
const answer = (...rows) => ({ ok: true, json: async () => ({ results: rows }) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("an apple song works wherever a built-in one does", () => {
  const [id] = idsFromResults([row(900001)]);
  const song = getSong(id);
  assert.equal(artistName(song), "Somebody");
  assert.equal(albumTitle(song), "A Record");
  assert.equal(song.length, "3:21");
  assert.equal(song.year, 2021);
  assert.equal(song.genre, "R&B");
  assert.equal(previewFor(id), "https://x.test/900001.m4a");
  assert.equal(artworkFor(song.cover, 300), "https://x.test/900001/300x300bb.jpg");
  assert.equal(appleUrlFor(id), "https://x.test/song/900001");
  assert.ok(lyricsUrlFor(id).endsWith("Somebody%20Song%20900001"));
  assert.equal(artistHref(song), "#search?q=Somebody");
  assert.equal(artistHref({ by: "The Weeknd" }), "#artist/the-weeknd");
});

test("rows that cannot be played or trusted are left out", () => {
  assert.equal(songFromApple(null), null);
  assert.equal(songFromApple(row(900002, { previewUrl: "" })), null);
  assert.equal(songFromApple(row(900002, { previewUrl: "javascript:alert(1)" })), null);
  assert.equal(songFromApple(row(900002, { kind: "music-video" })), null);
  assert.equal(songFromApple(row(12)), null, "a small id could be mistaken for a built-in song");
  assert.equal(songFromApple(row(900002, { artworkUrl100: "http://x.test/a.jpg" })).art, "");
  assert.equal(songFromApple(row(900002, { collectionName: "Song - Single" })).record, "Single");
  assert.deepEqual(idsFromResults(undefined), []);
});

test("built-in songs keep their id, and one song on two records is listed once", () => {
  const ids = idsFromResults([
    row(SONGS[0].appleId, { trackName: SONGS[0].title }),
    row(900003, { trackName: "Twice" }),
    row(900004, { trackName: "TWICE", collectionName: "Greatest hits" }),
    row(900005, { trackName: "夜に駆ける", artistName: "ヨアソビ" }),
    row(900006, { trackName: "群青", artistName: "ヨアソビ" })
  ]);
  assert.deepEqual(ids, [SONGS[0].id, 900003, 900005, 900006]);
});

test("typing asks apple once, after the pause, for the last words only", async () => {
  const asked = [];
  let changes = 0;
  const apple = createAppleSearch({ onChange: () => (changes += 1), pause: 10, fetchImpl: async (url) => (asked.push(url), answer(row(900010))) });
  for (const q of ["l", "la", "lau", "Laufey "]) apple.want(q);
  assert.equal(apple.get("Laufey").status, "loading");
  assert.equal(apple.get("l").status, "idle");
  await wait(80);
  assert.equal(asked.length, 1);
  assert.ok(asked[0].endsWith("&term=laufey"));
  assert.ok(asked[0].includes("entity=song") && !asked[0].includes("media=music"), "apple redirects media=music away on iphones");
  assert.deepEqual(apple.get("LAUFEY"), { status: "ready", ids: [900010] });
  assert.equal(changes, 1);
  // a known answer is not asked for again
  apple.want("other");
  apple.want("laufey");
  await wait(80);
  assert.equal(asked.length, 1);
});

test("an answer for old words is dropped, and a failed search can be tried again", async () => {
  let changes = 0;
  let fail = true;
  const apple = createAppleSearch({
    onChange: () => (changes += 1),
    pause: 0,
    fetchImpl: (url, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")));
        if (url.endsWith("slow")) return;
        setTimeout(() => (fail ? reject(new Error("busy")) : resolve(answer(row(900011)))), 1);
      })
  });
  apple.want("slow");
  await wait(80);
  apple.want("quick");
  await wait(80);
  assert.equal(changes, 1);
  assert.equal(apple.get("slow").status, "loading");
  assert.equal(apple.get("quick").status, "error");
  fail = false;
  apple.want("quick", { now: true });
  assert.equal(apple.get("quick").status, "loading");
  await wait(80);
  assert.deepEqual(apple.get("quick").ids, [900011]);
});

test("only found songs in use are saved, and a second tab's songs are kept", () => {
  const storage = createStorage(memoryBackend());
  idsFromResults([row(900020), row(900021)]);
  storage.write("found.v1", [songFromApple(row(900022))]);
  saveFound(storage, [1, 900020, 900020]);
  assert.deepEqual(storage.read("found.v1").map((s) => s.id).sort(), [900020, 900022]);
});

test("a liked apple song survives a reload, next to the built-in likes", () => {
  const at = 1000;
  const storage = createStorage(
    memoryBackend({
      "wavemusic.found.v1": JSON.stringify([songFromApple(row(900030)), { id: 900031, title: "Broken" }, null]),
      "wavemusic.library.v1": JSON.stringify({ liked: [{ id: 900030, at }, { id: 1, at }, { id: 900031, at }], playlists: [], followed: [], history: [] })
    })
  );
  restoreFound(storage);
  const library = createLibrary({ storage, isSong: (id) => !!getSong(id), isArtist: () => true });
  assert.deepEqual(library.store.get().liked.map((x) => x.id), [900030, 1]);
  assert.equal(getFound(900031), null);
});

test("saved preview links older than a day are looked up again", async () => {
  const day = 24 * 3600000;
  const storage = createStorage(memoryBackend());
  remember(songFromApple(row(900040), 0));
  remember(songFromApple(row(900041), 2 * day));
  saveFound(storage, [900040, 900041]);
  const asked = [];
  await refreshFound({ storage, now: 2 * day, fetchImpl: async () => { throw new Error("offline"); } });
  assert.equal(previewFor(900040), "https://x.test/900040.m4a");
  await refreshFound({ storage, now: 2 * day, fetchImpl: async (url) => (asked.push(url), answer(row(900040, { previewUrl: "https://x.test/new.m4a" }))) });
  assert.ok(asked[0].includes("900040") && !asked[0].includes("900041"));
  assert.equal(previewFor(900040), "https://x.test/new.m4a");
  assert.equal(storage.read("found.v1").find((s) => s.id === 900040).audio, "https://x.test/new.m4a");
});
