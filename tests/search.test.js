import { test } from "node:test";
import assert from "node:assert/strict";
import { search, normalize, scoreFields } from "../js/search/search.js";
import * as C from "../js/data/catalogue.js";

const catalogue = {
  songs: C.SONGS,
  albums: C.ALBUMS,
  artists: C.ARTISTS,
  collections: C.COLLECTIONS,
  artistName: C.artistName,
  albumTitle: C.albumTitle,
  artistNameById: (id) => (C.getArtist(id) || {}).name || ""
};

test("normalize strips accents, case and punctuation", () => {
  assert.equal(normalize("ROSÉ"), "rose");
  assert.equal(normalize("  Don't  Start Now!"), "don t start now");
});

test("title matches rank above artist matches", () => {
  const a = scoreFields(["lights"], ["Blinding Lights", "The Weeknd"]);
  const b = scoreFields(["lights"], ["Other", "Lights Band"]);
  assert.ok(a > b);
});

test("every word has to match", () => {
  const r = search(catalogue, "weeknd tears");
  assert.deepEqual(r.songs.map((s) => s.title), ["Save Your Tears"]);
});

test("accent-insensitive artist search", () => {
  const r = search(catalogue, "rose");
  assert.ok(r.artists.some((a) => a.name === "ROSÉ"));
});

test("type and genre filters", () => {
  const onlyAlbums = search(catalogue, "the", { type: "albums" });
  assert.equal(onlyAlbums.songs.length, 0);
  assert.ok(onlyAlbums.albums.length > 0);
  const jazz = search(catalogue, "", { genre: "Jazz" });
  assert.ok(jazz.songs.length >= 6);
  assert.ok(jazz.songs.every((s) => s.genre === "Jazz"));
  assert.equal(jazz.collections.length, 0);
});

test("no query and no genre gives no results", () => {
  assert.equal(search(catalogue, "   ").total, 0);
  assert.equal(search(catalogue, "zzzzqqq").total, 0);
});

test("catalogue data is consistent", () => {
  const songIds = new Set(C.SONGS.map((s) => s.id));
  assert.equal(songIds.size, C.SONGS.length);
  C.ALBUMS.forEach((a) => a.tracks.forEach((t) => assert.ok(songIds.has(t), a.id + " track " + t)));
  C.COLLECTIONS.forEach((c) => c.tracks.forEach((t) => assert.ok(songIds.has(t), c.id + " track " + t)));
  C.CHART.forEach((t) => assert.ok(songIds.has(t)));
  C.SONGS.forEach((s) => {
    assert.ok(C.getArtist(s.artist), "artist for " + s.title);
    assert.ok(C.getAlbum(s.album) || C.getSingle(s.cover), "album or single for " + s.title);
    assert.ok(C.genreByName(s.genre), "genre for " + s.title);
    assert.ok(C.PALETTES[s.cover], "palette for " + s.cover);
  });
  C.COLLECTIONS.forEach((c) => assert.ok(C.PALETTES[c.id], "palette for " + c.id));
  C.GENRES.forEach((g) => assert.ok(C.PALETTES[g.id], "palette for " + g.id));
});

test("an era filter alone lists that decade, and combines with words", () => {
  const r = search(catalogue, "", { era: "2000s" });
  assert.ok(r.songs.length > 0);
  assert.ok(r.songs.every((s) => s.year >= 2000 && s.year < 2010));
  assert.ok(r.albums.every((a) => a.year >= 2000 && a.year < 2010));
  assert.equal(r.collections.length, 0);
  // artists only appear when one of their songs is from that decade
  r.artists.forEach((a) => assert.ok(C.SONGS.some((s) => s.artist === a.id && s.year >= 2000 && s.year < 2010)));
  const both = search(catalogue, "weeknd", { era: "2020s" });
  assert.ok(both.songs.length > 0);
  assert.ok(both.songs.every((s) => s.year >= 2020 && C.artistName(s) === "The Weeknd"));
});

test("decades are counted from the catalogue, newest first", () => {
  const list = C.decades();
  assert.deepEqual(list.map((d) => d.id), [...list.map((d) => d.id)].sort().reverse());
  assert.equal(list.reduce((sum, d) => sum + d.count, 0), C.SONGS.length);
});

test("songsLike favours the same artist and genre, and skips the seed and exclusions", () => {
  const seed = C.getSong(1);
  const picks = C.songsLike(1, { limit: 5 });
  assert.ok(picks.length > 0 && picks.length <= 5);
  assert.ok(!picks.some((s) => s.id === 1));
  assert.equal(picks[0].artist, seed.artist);
  const skipped = C.songsLike(1, { exclude: [picks[0].id] });
  assert.ok(!skipped.some((s) => s.id === picks[0].id));
  assert.deepEqual(C.songsLike(99999), []);
});
