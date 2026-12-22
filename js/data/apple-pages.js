// albums and artists looked up on apple music when their page is opened.
// answers are kept for the visit, so going back shows the page at once.

import { rememberCover, songFromApple } from "./found.js";
import { idsFromResults } from "../search/apple-search.js";

const LOOKUP_URL = "https://itunes.apple.com/lookup?id=";
const TIMEOUT_MS = 12000;
const KEEP = 60;
const TOP_SONGS = 10;

const LOADING = { status: "loading" };
const MISSING = { status: "missing" };
const FAILED = { status: "error" };

const text = (value) => (typeof value === "string" ? value.trim() : "");
const link = (value) => (/^https:\/\//.test(text(value)) ? text(value) : "");
const yearOf = (row) => Number(text(row.releaseDate).slice(0, 4)) || 0;
const rowsOf = (data) => (data && Array.isArray(data.results) ? data.results.filter(Boolean) : []);

// "apple-123" is apple's album or artist 123. anything else is not theirs
export const appleIdOf = (pageId) => (/^apple-\d+$/.test(pageId || "") ? pageId.slice(6) : "");

// apple writes "Espresso - Single" and "Decorate - EP"
export function splitTitle(name) {
  const match = /^(.*\S) - (Single|EP)$/.exec(text(name));
  return match ? { title: match[1], kind: match[2] } : { title: text(name), kind: "Album" };
}

function albumFromRow(row) {
  if (row.wrapperType !== "collection" || !Number.isInteger(row.collectionId) || !text(row.collectionName)) return null;
  const id = "apple-" + row.collectionId;
  rememberCover(id, link(row.artworkUrl100));
  return {
    id,
    ...splitTitle(row.collectionName),
    by: text(row.artistName) || "Unknown artist",
    artistId: Number.isInteger(row.artistId) ? row.artistId : 0,
    year: yearOf(row),
    released: text(row.releaseDate),
    total: Number(row.trackCount) || 0,
    label: text(row.copyright),
    url: link(row.collectionViewUrl)
  };
}

export function readAlbum(data) {
  const rows = rowsOf(data);
  const album = rows.map(albumFromRow).find(Boolean);
  if (!album) return MISSING;
  const tracks = rows
    .filter((row) => row.kind === "song")
    .sort((a, b) => (a.discNumber || 0) - (b.discNumber || 0) || (a.trackNumber || 0) - (b.trackNumber || 0));
  const first = tracks.map((row) => songFromApple(row)).find(Boolean);
  const ids = idsFromResults(tracks, { limit: Infinity, once: false });
  return { status: "ready", ...album, genre: first ? first.genre : "", ids };
}

export function readArtist(songData, albumData) {
  const rows = rowsOf(songData);
  const artist = rows.concat(rowsOf(albumData)).find((row) => row.wrapperType === "artist" && text(row.artistName));
  if (!artist) return MISSING;
  const names = new Set();
  const albums = rowsOf(albumData)
    // apple also lists records the artist only appears on
    .filter((row) => row.artistId === artist.artistId)
    .map(albumFromRow)
    .filter((album) => {
      const name = album && album.kind + album.title.toLowerCase();
      return album && !names.has(name) && names.add(name);
    })
    .sort((a, b) => b.released.localeCompare(a.released));
  return {
    status: "ready",
    name: text(artist.artistName),
    genre: text(artist.primaryGenreName),
    url: link(artist.artistLinkUrl),
    ids: idsFromResults(rows, { limit: TOP_SONGS }),
    albums
  };
}

export function createApplePages({ onChange, fetchImpl = (...args) => globalThis.fetch(...args) }) {
  const pages = new Map();

  async function load(kind, pageId) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const ask = async (what) => {
      const response = await fetchImpl(LOOKUP_URL + appleIdOf(pageId) + what, { signal: controller.signal });
      if (!response.ok) throw new Error("Apple Music lookup failed (" + response.status + ")");
      return response.json();
    };
    try {
      if (kind === "album") return readAlbum(await ask("&entity=song&limit=200"));
      return readArtist(...(await Promise.all([ask("&entity=song&limit=50"), ask("&entity=album&limit=200")])));
    } catch {
      return FAILED;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    get: (kind, pageId) => pages.get(kind + pageId) || LOADING,
    // look a page up unless it is known or on its way. a failed one is only
    // asked for again when the listener says so
    async want(kind, pageId, { again = false } = {}) {
      const key = kind + pageId;
      const known = pages.get(key);
      if (!appleIdOf(pageId) || (known && !(again && known.status === "error"))) return;
      pages.set(key, LOADING);
      if (pages.size > KEEP) pages.delete(pages.keys().next().value);
      if (again) onChange(kind, pageId);
      pages.set(key, await load(kind, pageId));
      onChange(kind, pageId);
    }
  };
}
