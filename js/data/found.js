// songs found by searching apple music. they are not part of the built-in
// catalogue, so everything known about one is kept on its own record. a song's
// id is its apple track id, which is far above the built-in ids.
// songs that end up in the library or the queue are saved in this browser.

import { formatTime } from "../core/format.js";

const KEY = "found.v1";
const LOOKUP_URL = "https://itunes.apple.com/lookup?id=";
const LOWEST_ID = 1000;
const FRESH_MS = 24 * 3600000;
const PER_LOOKUP = 100;

// apple's genre names that differ from the ones used here
const GENRES = { "Hip-Hop/Rap": "Hip Hop", "R&B/Soul": "R&B" };

const songs = new Map();
const covers = new Map();
const saved = new Set();

const isId = (id) => Number.isInteger(id) && id > LOWEST_ID;
const text = (value) => (typeof value === "string" ? value.trim() : "");
const link = (value) => (/^https:\/\//.test(text(value)) ? text(value) : "");

export const getFound = (id) => songs.get(id) || null;
export const foundArt = (coverKey) => covers.get(coverKey) || "";

// one row of apple's answer as a song, or null when it cannot be played
export function songFromApple(row, now = Date.now()) {
  if (!row || row.kind !== "song" || !isId(row.trackId)) return null;
  const audio = link(row.previewUrl);
  const title = text(row.trackName);
  const by = text(row.artistName);
  if (!audio || !title || !by) return null;
  const record = text(row.collectionName);
  const genre = text(row.primaryGenreName);
  return {
    id: row.trackId,
    title,
    by,
    artistId: isId(row.artistId) ? row.artistId : 0,
    record: / - Single$/.test(record) ? "Single" : record || "Single",
    cover: "apple-" + (isId(row.collectionId) ? row.collectionId : row.trackId),
    length: formatTime((Number(row.trackTimeMillis) || 0) / 1000),
    year: Number(text(row.releaseDate).slice(0, 4)) || 0,
    genre: GENRES[genre] || genre,
    audio,
    art: link(row.artworkUrl100),
    url: link(row.trackViewUrl),
    at: now
  };
}

export function rememberCover(coverKey, art) {
  if (art) covers.set(coverKey, art);
}

export function remember(song) {
  songs.set(song.id, song);
  rememberCover(song.cover, song.art);
}

// any known found song that passes a test, to name a page before it has loaded
export const foundWhere = (test) => [...songs.values()].find(test) || null;

// a saved record is checked before it is trusted, like everything from storage
function isSound(song) {
  return (
    !!song &&
    isId(song.id) &&
    ["title", "by", "record", "cover", "length", "genre"].every((key) => typeof song[key] === "string") &&
    !!song.title &&
    !!link(song.audio) &&
    song.art === link(song.art) &&
    song.url === link(song.url) &&
    Number.isFinite(song.year) &&
    Number.isFinite(song.at) &&
    // songs saved before artist pages existed have no artist id
    (song.artistId === undefined || Number.isInteger(song.artistId))
  );
}

// the full records of these songs, for a backup
export const exportFound = (ids) => [...new Set(ids)].map(getFound).filter(Boolean);

// records from a backup file. a file can be edited by anyone, so its links have
// to lead to apple, and a song that is already known keeps its own record
const APPLE_LINK = /^https:\/\/([\w-]+\.)*(apple|mzstatic)\.com\//;
export function importFound(list, now = Date.now()) {
  (Array.isArray(list) ? list : [])
    .filter((song) => isSound(song) && !songs.has(song.id) && /^apple-\d+$/.test(song.cover))
    .filter((song) => [song.audio, song.art, song.url].every((x) => !x || APPLE_LINK.test(x)))
    .forEach((song) => {
      const { id, title, by, artistId = 0, record, cover, length, year, genre, audio, art, url, at } = song;
      remember({ id, title, by, artistId, record, cover, length, year, genre, audio, art, url, at: Math.min(at, now) });
    });
}

function readSaved(storage) {
  const list = storage ? storage.read(KEY, []) : [];
  return Array.isArray(list) ? list.filter(isSound) : [];
}

// run before the library and the queue are read, because they drop unknown ids
export function restoreFound(storage) {
  readSaved(storage).forEach((song) => {
    remember(song);
    saved.add(song.id);
  });
}

// save the found songs among these ids. what is already stored is kept, so a
// second tab never loses the songs saved by the first
export function saveFound(storage, ids) {
  const fresh = [...new Set(ids)].filter((id) => songs.has(id) && !saved.has(id));
  if (!storage || !fresh.length) return;
  const all = new Map(readSaved(storage).map((song) => [song.id, song]));
  fresh.forEach((id) => all.set(id, songs.get(id)));
  if (storage.write(KEY, [...all.values()])) fresh.forEach((id) => saved.add(id));
}

// saved preview links can go stale, so ones older than a day are looked up again.
// when apple cannot be reached the old links stay
export async function refreshFound({ storage, fetchImpl = globalThis.fetch, now = Date.now() }) {
  const old = [...saved].filter((id) => now - songs.get(id).at > FRESH_MS);
  try {
    for (let i = 0; i < old.length; i += PER_LOOKUP) {
      const response = await fetchImpl(LOOKUP_URL + old.slice(i, i + PER_LOOKUP).join(","));
      if (!response.ok) return;
      const data = await response.json();
      (data.results || []).forEach((row) => {
        const song = songFromApple(row, now);
        if (song && saved.has(song.id)) remember(song);
      });
    }
  } catch {
    return;
  }
  if (!old.length || !storage) return;
  const all = new Map(readSaved(storage).map((song) => [song.id, song]));
  old.forEach((id) => all.set(id, songs.get(id)));
  storage.write(KEY, [...all.values()]);
}
