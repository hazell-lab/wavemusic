import { test } from "node:test";
import assert from "node:assert/strict";
import { appleIdOf, createApplePages, readAlbum, readArtist, splitTitle } from "../js/data/apple-pages.js";
import { artworkFor } from "../js/data/apple.js";
import { SONGS, albumHref, artistHref, getSong } from "../js/data/catalogue.js";

const track = (id, trackNumber, extra = {}) => ({
  wrapperType: "track",
  kind: "song",
  trackId: id,
  trackNumber,
  discNumber: 1,
  collectionId: 700001,
  artistId: 600001,
  trackName: "Track " + trackNumber,
  artistName: "Somebody",
  collectionName: "The Record",
  trackTimeMillis: 60000,
  releaseDate: "2020-01-01T00:00:00Z",
  primaryGenreName: "Pop",
  previewUrl: "https://x.test/" + id + ".m4a",
  ...extra
});
const record = (id, name, extra = {}) => ({
  wrapperType: "collection",
  collectionId: id,
  artistId: 600001,
  collectionName: name,
  artistName: "Somebody",
  trackCount: 3,
  releaseDate: "2020-01-01T00:00:00Z",
  artworkUrl100: "https://x.test/" + id + "/100x100bb.jpg",
  ...extra
});
const artist = { wrapperType: "artist", artistId: 600001, artistName: "Somebody", primaryGenreName: "Pop", artistLinkUrl: "https://x.test/a" };
const answer = (...results) => ({ ok: true, json: async () => ({ results }) });

test("only apple page ids are looked up", () => {
  assert.equal(appleIdOf("apple-123"), "123");
  for (const other of ["after-hours", "apple-", "apple-1&term=x", "", undefined]) assert.equal(appleIdOf(other), "");
});

test("apple's titles are split from their kind", () => {
  assert.deepEqual(splitTitle("Espresso - Single"), { title: "Espresso", kind: "Single" });
  assert.deepEqual(splitTitle("Decorate - EP"), { title: "Decorate", kind: "EP" });
  assert.deepEqual(splitTitle("Typical of Me EP"), { title: "Typical of Me EP", kind: "Album" });
});

test("an album lists its songs in order, across discs, with repeated titles kept", () => {
  const album = readAlbum({
    results: [
      record(700001, "The Record", { trackCount: 5 }),
      track(910004, 1, { discNumber: 2, trackName: "Intro" }),
      track(910002, 2),
      track(910001, 1, { trackName: "Intro" }),
      track(SONGS[0].appleId, 3),
      track(910003, 4, { previewUrl: "" })
    ]
  });
  assert.equal(album.status, "ready");
  assert.deepEqual(album.ids, [910001, 910002, SONGS[0].id, 910004]);
  assert.equal(album.total, 5);
  assert.equal(artworkFor(album.id, 300), "https://x.test/700001/300x300bb.jpg");
  assert.equal(albumHref(getSong(910001)), "#album/apple-700001");
  assert.equal(artistHref(getSong(910001)), "#artist/apple-600001");
  assert.equal(readAlbum({ results: [] }).status, "missing");
  assert.equal(readAlbum(null).status, "missing");
});

test("an artist page has their own records, newest first, each once", () => {
  const page = readArtist(
    { results: [artist, track(910010, 1), track(910011, 1, { collectionName: "Hits" })] },
    {
      results: [
        artist,
        record(1001, "Old", { releaseDate: "2001-01-01T00:00:00Z" }),
        record(1002, "New"),
        record(1003, "new"),
        record(1004, "Tribute", { artistId: 5 }),
        record(1005, "New - Single")
      ]
    }
  );
  assert.equal(page.name, "Somebody");
  assert.deepEqual(page.ids, [910010], "the same song on two records is listed once");
  assert.deepEqual(page.albums.map((a) => a.title + " " + a.kind), ["New Album", "New Single", "Old Album"]);
  assert.equal(readArtist({ results: [] }, { results: [] }).status, "missing");
});

test("a page is looked up once, and a failed one only again when asked", async () => {
  let calls = 0;
  let down = true;
  const changes = [];
  const pages = createApplePages({
    onChange: (kind, id) => changes.push(kind + " " + id + " " + pages.get(kind, id).status),
    fetchImpl: async () => {
      calls += 1;
      if (down) throw new Error("offline");
      return answer(record(700001, "The Record"), track(910020, 1));
    }
  });
  assert.equal(pages.get("album", "apple-700001").status, "loading");
  await Promise.all([pages.want("album", "apple-700001"), pages.want("album", "apple-700001")]);
  await pages.want("album", "apple-700001");
  await pages.want("album", "after-hours");
  assert.equal(calls, 1);
  assert.equal(pages.get("album", "apple-700001").status, "error");
  down = false;
  await pages.want("album", "apple-700001", { again: true });
  assert.deepEqual(changes, ["album apple-700001 error", "album apple-700001 loading", "album apple-700001 ready"]);
  await pages.want("album", "apple-700001", { again: true });
  assert.equal(calls, 2);
});
