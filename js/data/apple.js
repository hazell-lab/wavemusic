// loads 30-second previews and artwork for every song from the public
// itunes lookup api in one request, and caches the result for a day.

import { SONGS, ALBUMS, SINGLES, getArtist } from "./catalogue.js";
import { createStore } from "../core/store.js";
import { foundArt, getFound } from "./found.js";

const LOOKUP_URL = "https://itunes.apple.com/lookup?id=";
const CACHE_KEY = "apple.v1"; // same format as the original app, so its cache is reused
const CACHE_HOURS = 24;
const TIMEOUT_MS = 12000;

// status: idle | loading | ready | error
// savedAt is set when the app runs on an expired cache because apple could not be reached
export const catalogueStore = createStore({ status: "idle", error: "", missing: 0, savedAt: 0 });

// what apple tells us, kept here rather than written onto the catalogue objects.
// song id -> { audio, art, url }, artist id -> apple music url, cover key -> artwork template
const TRACKS = new Map();
const ARTIST_URLS = new Map();
const ARTWORK = new Map();

// resize an apple artwork url to the size we display
export function sizedArtwork(template, size) {
  if (!template) return "";
  return template.replace(/\d+x\d+bb/, size + "x" + size + "bb");
}

export const artworkFor = (coverKey, size = 300) => sizedArtwork(ARTWORK.get(coverKey) || foundArt(coverKey), size);

// the 30-second preview, the apple music page and the artist page, or "" when unknown
export const previewFor = (songId) => (TRACKS.get(Number(songId)) || getFound(Number(songId)) || {}).audio || "";
export const appleUrlFor = (songId) => (TRACKS.get(Number(songId)) || getFound(Number(songId)) || {}).url || "";
export const artistUrlFor = (artistId) => ARTIST_URLS.get(artistId) || "";

// the page of the whole record or the artist on apple music, read from their links
const lastNumber = (url) => (/\/(\d+)(?:\?|$)/.exec(url) || [])[1];
export function fullAlbumHref(songId) {
  const id = lastNumber(appleUrlFor(songId));
  return id ? "#album/apple-" + id : "";
}
export function fullArtistHref(artistId) {
  const id = lastNumber(artistUrlFor(artistId));
  return id ? "#artist/apple-" + id : "";
}

// index the api results by song, artist and cover. a new lookup replaces the old one
function applyResults(results) {
  TRACKS.clear();
  ARTIST_URLS.clear();
  ARTWORK.clear();
  const byTrack = new Map();
  (results || []).forEach((r) => {
    if (r && r.trackId) byTrack.set(r.trackId, r);
  });

  let missing = 0;
  SONGS.forEach((song) => {
    const r = byTrack.get(song.appleId);
    if (!r || !r.previewUrl) missing += 1;
    if (!r) return;
    TRACKS.set(song.id, { audio: r.previewUrl || "", art: r.artworkUrl100 || "", url: r.trackViewUrl || "" });
    if (r.artistViewUrl && getArtist(song.artist) && !ARTIST_URLS.has(song.artist)) ARTIST_URLS.set(song.artist, r.artistViewUrl);
  });

  // an album or single uses the artwork of its first song that has one
  const artOf = (id) => (TRACKS.get(id) || {}).art || "";
  ALBUMS.forEach((album) => {
    const withArt = album.tracks.find((id) => artOf(id));
    if (withArt) ARTWORK.set(album.id, artOf(withArt));
  });
  SINGLES.forEach((single) => {
    if (artOf(single.song)) ARTWORK.set(single.id, artOf(single.song));
  });
  return missing;
}

// the saved lookup, fresh or not: { time, results, fresh } or null
function readCache(storage, now) {
  const saved = storage.read(CACHE_KEY, null);
  if (!saved || typeof saved !== "object" || !Array.isArray(saved.results)) return null;
  // a damaged entry is ignored rather than trusted: it needs a real save time and real tracks
  const time = Number(saved.time);
  const results = saved.results.filter((r) => r && typeof r === "object" && r.trackId);
  if (!Number.isFinite(time) || time <= 0 || !results.length) return null;
  const ageHours = (now - time) / 3600000;
  return { time, results, fresh: ageHours >= 0 && ageHours < CACHE_HOURS };
}

function writeCache(storage, results, now) {
  // keep only the fields the app uses so the cache stays small
  const slim = results.map((r) => ({
    trackId: r.trackId,
    previewUrl: r.previewUrl,
    artworkUrl100: r.artworkUrl100,
    trackViewUrl: r.trackViewUrl,
    artistViewUrl: r.artistViewUrl
  }));
  storage.write(CACHE_KEY, { time: now, results: slim });
}

// fetchImpl and storage are injectable so this can be tested in node
export async function loadCatalogue({ storage, fetchImpl = globalThis.fetch, now = Date.now(), useCache = true } = {}) {
  const current = catalogueStore.get().status;
  if (current === "loading") return;

  const cached = storage ? readCache(storage, now) : null;
  if (useCache && cached && cached.fresh) {
    const missing = applyResults(cached.results);
    catalogueStore.set({ status: "ready", error: "", missing, savedAt: 0 });
    return;
  }

  // an expired cache still has working preview links, so use it when apple is unreachable
  const useSaved = (message) => {
    if (!cached) return false;
    const missing = applyResults(cached.results);
    catalogueStore.set({ status: "ready", error: message, missing, savedAt: cached.time });
    return true;
  };

  if (typeof fetchImpl !== "function") {
    const message = "This browser cannot load previews.";
    if (!useSaved(message)) catalogueStore.set({ status: "error", error: message });
    return;
  }

  catalogueStore.set({ status: "loading", error: "" });
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = setTimeout(() => controller && controller.abort(), TIMEOUT_MS);

  try {
    const ids = SONGS.map((s) => s.appleId).join(",");
    const res = await fetchImpl(LOOKUP_URL + ids, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) throw new Error("Apple Music lookup failed (" + res.status + ")");
    const data = await res.json();
    const results = (data && data.results) || [];
    if (!results.length) throw new Error("Apple Music returned no tracks");
    const missing = applyResults(results);
    if (storage) writeCache(storage, results, now);
    catalogueStore.set({ status: "ready", error: "", missing, savedAt: 0 });
  } catch (err) {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    const message = offline
      ? "You appear to be offline, so previews and artwork cannot load."
      : err && err.name === "AbortError"
        ? "Apple Music took too long to respond."
        : "Could not reach Apple Music for previews and artwork.";
    if (!useSaved(message)) catalogueStore.set({ status: "error", error: message });
  } finally {
    clearTimeout(timer);
  }
}
