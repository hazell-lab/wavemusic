import { test } from "node:test";
import assert from "node:assert/strict";
import { backupName, makeBackup, mergeLibrary, readBackup } from "../js/library/backup.js";
import { createLibrary } from "../js/library/library.js";
import { emptyLibrary } from "../js/library/library-ops.js";
import { SHARE_MAX, readShared, shareHash } from "../js/library/share-link.js";
import { parseHash } from "../js/router.js";
import { createStorage } from "../js/core/storage.js";
import { getArtist, getSong } from "../js/data/catalogue.js";
import { exportFound, getFound, importFound } from "../js/data/found.js";
import { createSharedSongs } from "../js/data/shared-songs.js";
import { readBest } from "../js/game/needle.js";
import { memoryBackend } from "./helpers.js";

const at = (id, time) => ({ id, at: time });
const list = (id, name, ids) => ({ id, name, tracks: ids.map((x) => at(x, 1)), createdAt: 1, updatedAt: 1 });
const makeLibrary = () =>
  createLibrary({ storage: createStorage(memoryBackend()), isSong: (id) => !!getSong(id), isArtist: (id) => !!getArtist(id) });
const foundSong = (id, changes = {}) => ({
  id,
  title: "Far Song",
  by: "Far Artist",
  artistId: 5000,
  record: "Far Album",
  cover: "apple-7000",
  length: "3:05",
  year: 2020,
  genre: "Pop",
  audio: "https://audio-ssl.itunes.apple.com/" + id + ".m4a",
  art: "https://is1-ssl.mzstatic.com/a/100x100bb.jpg",
  url: "https://music.apple.com/us/album/7000",
  at: 5,
  ...changes
});

test("a shared playlist survives the trip through its link", () => {
  const name = "Road trip & <b>more</b> 100% ❤";
  const ids = [1, 63, 1440833081];
  const { name: route, query } = parseHash(shareHash(name, ids));
  assert.equal(route, "shared");
  assert.deepEqual(readShared(query), { name, ids });
});

test("a damaged link keeps its whole ids, and gives a name when it has none", () => {
  assert.deepEqual(readShared({ songs: "1.1..x y.-3.0.2z.<b>.zzzzzzzzzzzz" }), { name: "Shared playlist", ids: [1, 107] });
  assert.deepEqual(readShared({}).ids, []);
  assert.equal(readShared({ name: "x".repeat(500), songs: "1" }).name.length, 60);
  const many = Array.from({ length: 400 }, (_, i) => i + 1);
  assert.equal(readShared(parseHash(shareHash("Long", many)).query).ids.length, SHARE_MAX);
});

test("only a wavemusic backup is read", () => {
  for (const text of ["", "hello", "null", "[]", "{}", '{"app":"other","library":{}}', '{"app":"wavemusic","version":1,"library":7}']) {
    assert.match(readBackup(text).error, /not a WaveMusic backup/);
  }
  assert.match(readBackup('{"app":"wavemusic","version":2,"library":{}}').error, /newer WaveMusic/);
  const made = makeBackup({ library: emptyLibrary(), songs: [], best: {}, now: new Date(0) });
  assert.deepEqual(readBackup(JSON.stringify(made)).data, made);
  assert.equal(backupName(new Date(2026, 0, 5)), "wavemusic-backup-2026-01-05.json");
});

test("loading a backup adds what is new and keeps everything already there", () => {
  const mine = { liked: [at(1, 30), at(2, 10)], followed: ["a"], history: [at(1, 50)], playlists: [list("p", "Mix", [1, 2]), list("q", "Same", [3])] };
  const theirs = { liked: [at(3, 20), at(1, 99)], followed: ["b", "a"], history: [at(1, 50), at(2, 60)], playlists: [list("p", "mix", [1, 5, 5]), list("z", "same", [3])] };
  const { lib, added } = mergeLibrary(mine, theirs);
  assert.deepEqual(lib.liked, [at(1, 30), at(3, 20), at(2, 10)]);
  assert.deepEqual(lib.followed, ["a", "b"]);
  assert.deepEqual(lib.history, [at(2, 60), at(1, 50)]);
  assert.deepEqual(lib.playlists.map((p) => p.name + ":" + p.tracks.map((t) => t.id)), ["Mix:1,2", "Same:3", "mix 2:1,5"]);
  assert.equal(new Set(lib.playlists.map((p) => p.id)).size, 3);
  assert.deepEqual(added, { likes: 1, playlists: 1, artists: 1, plays: 1 });
  assert.deepEqual(mergeLibrary(lib, theirs).added.likes, 0);
});

test("a whole library moves to another browser, and loading it twice adds nothing", () => {
  const first = makeLibrary();
  first.toggleLike(4);
  first.createPlaylist("Evening", [1, 2, 3]);
  first.recordPlay(7);
  const text = JSON.stringify(makeBackup({ library: first.store.get(), songs: [], best: {} }));
  const second = makeLibrary();
  assert.deepEqual(second.merge(readBackup(text).data.library).added, { likes: 1, playlists: 1, artists: 0, plays: 1 });
  assert.deepEqual(second.store.get().playlists[0].tracks.map((t) => t.id), [1, 2, 3]);
  assert.deepEqual(second.merge(readBackup(text).data.library).added, { likes: 0, playlists: 0, artists: 0, plays: 0 });
});

test("a loaded backup can be undone until something else changes", () => {
  const library = makeLibrary();
  library.toggleLike(1);
  const before = library.store.get();
  const { undo } = library.merge({ liked: [at(2, 5), at(999999, 5), "junk"] });
  assert.equal(library.store.get().liked.length, 2, "songs that do not exist are left out");
  assert.equal(undo(), true);
  assert.deepEqual(library.store.get(), before);
  const again = library.merge({ liked: [at(2, 5)] });
  library.toggleLike(3);
  assert.equal(again.undo(), false);
  assert.equal(library.store.get().liked.length, 3);
});

test("found songs in a backup are trusted only when their links lead to apple", () => {
  importFound([
    foundSong(880001),
    foundSong(880002, { audio: "https://evil.test/a.m4a" }),
    foundSong(880003, { url: "https://apple.com.evil.test/x" }),
    foundSong(880004, { url: "javascript:alert(1)" }),
    foundSong(880005, { cover: "x/../y" }),
    foundSong(5),
    null
  ]);
  assert.deepEqual([880001, 880002, 880003, 880004, 880005, 5].map((id) => !!getFound(id)), [true, false, false, false, false, false]);
  importFound([foundSong(880001, { title: "Changed" })]);
  assert.equal(getFound(880001).title, "Far Song", "a known song keeps its record");
  assert.deepEqual(exportFound([880001, 880001, 1]).map((s) => s.id), [880001]);
  importFound("junk");
});

test("only possible best scores are kept", () => {
  assert.deepEqual(readBest({ all: 12, chart: 41, liked: "x" }), { all: 12, chart: 0, liked: 0 });
  assert.deepEqual(readBest(null), { all: 0, chart: 0, liked: 0 });
});

test("songs in a link are looked up once, only when unknown, and again after a failure", async () => {
  const asked = [];
  let down = true;
  const songs = createSharedSongs({
    onChange: () => {},
    fetchImpl: async (url) => {
      asked.push(url.split("id=")[1]);
      if (down) throw new Error("offline");
      return { ok: true, json: async () => ({ results: [{ kind: "song", trackId: 870001, trackName: "Sent", artistName: "Friend", previewUrl: "https://x.test/s.m4a" }] }) };
    }
  });
  await songs.want([1, 2]);
  assert.equal(songs.status([1, 2]), "ready");
  assert.deepEqual(asked, [], "built-in songs need no lookup");
  const ids = [1, 870001, 870002];
  assert.equal(songs.status(ids), "loading");
  await songs.want(ids);
  await songs.want(ids);
  assert.equal(songs.status(ids), "error");
  down = false;
  await songs.want(ids, { again: true });
  assert.equal(songs.status(ids), "ready", "a song that has gone does not hold up the rest");
  assert.deepEqual(asked, ["870001,870002", "870001,870002"]);
  assert.equal(getSong(870001).title, "Sent");
});
