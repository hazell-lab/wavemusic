// lookups and small queries over the static catalogue in data/catalogue-data.js

import { PALETTES, ARTISTS, ALBUMS, SINGLES, SONGS, CHART, COLLECTIONS, GENRES } from "./catalogue-data.js";
import { decadeOf } from "../core/format.js";
import { getFound } from "./found.js";

export { PALETTES, ARTISTS, ALBUMS, SINGLES, SONGS, CHART, COLLECTIONS, GENRES } from "./catalogue-data.js";

const index = (list) => new Map(list.map((item) => [item.id, item]));
const SONG_MAP = index(SONGS);
const ARTIST_MAP = index(ARTISTS);
const ALBUM_MAP = index(ALBUMS);
const SINGLE_MAP = index(SINGLES);
const COLLECTION_MAP = index(COLLECTIONS);
const GENRE_MAP = index(GENRES);

// a built-in song, or one found on apple music
export const getSong = (id) => SONG_MAP.get(Number(id)) || getFound(Number(id));
export const getArtist = (id) => ARTIST_MAP.get(id) || null;

// a lyrics search on genius for a song. guest names in brackets are left out,
// because they narrow the search too far
export function lyricsUrlFor(songId) {
  const song = getSong(songId);
  if (!song) return "";
  const title = song.title.replace(/\s*\((with|feat\.?)\s[^)]*\)/i, "");
  return "https://genius.com/search?q=" + encodeURIComponent(artistName(song) + " " + title);
}
export const getAlbum = (id) => ALBUM_MAP.get(id) || null;
export const getSingle = (id) => SINGLE_MAP.get(id) || null;
export const getCollection = (id) => COLLECTION_MAP.get(id) || null;
export const getGenre = (id) => GENRE_MAP.get(id) || null;
export const genreByName = (name) => GENRES.find((g) => g.genre === name) || null;

export function artistName(song) {
  const artist = song && getArtist(song.artist);
  return artist ? artist.name : (song && song.by) || "Unknown artist";
}

// the page for a song's record, or "" when apple names none
export function albumHref(song) {
  if (song.record) return song.cover === "apple-" + song.id ? "" : "#album/" + song.cover;
  return "#album/" + (song.album || song.cover);
}

// the page for a song's artist. a found song whose artist has no id leads to the
// built-in artist of that name, or to a search for them
export function artistHref(song) {
  if (song.artistId) return "#artist/apple-" + song.artistId;
  const artist = getArtist(song.artist) || ARTISTS.find((a) => a.name === song.by);
  return artist ? "#artist/" + artist.id : "#search?q=" + encodeURIComponent(song.by);
}

export function albumTitle(song) {
  if (!song) return "";
  if (song.record) return song.record;
  const album = song.album && getAlbum(song.album);
  return album ? album.title : "Single";
}

export const songsOfAlbum = (albumId) => (getAlbum(albumId)?.tracks || []).map(getSong).filter(Boolean);
export const songsOfArtist = (artistId) => SONGS.filter((s) => s.artist === artistId);
export const albumsOfArtist = (artistId) => ALBUMS.filter((a) => a.artist === artistId);
export const singlesOfArtist = (artistId) => SINGLES.filter((s) => s.artist === artistId);
export const songsOfGenre = (genre) => SONGS.filter((s) => s.genre === genre);
// a song's place on the chart, or 0 when it is not on it
export const chartRank = (songId) => CHART.indexOf(Number(songId)) + 1;

// popular songs first (by chart rank), then the rest in catalogue order
export function topSongsOfArtist(artistId, limit = 5) {
  return songsOfArtist(artistId)
    .map((s, i) => ({ s, rank: chartRank(s.id) || 1000 + i }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map((x) => x.s);
}

// same genre first, then everyone else
export function similarArtists(artistId, limit = 6) {
  const me = getArtist(artistId);
  const others = ARTISTS.filter((a) => a.id !== artistId);
  const same = others.filter((a) => me && a.genre === me.genre);
  const rest = others.filter((a) => !me || a.genre !== me.genre);
  return same.concat(rest).slice(0, limit);
}

// the decades the catalogue covers, newest first, with how many songs each has
export function decades() {
  const counts = new Map();
  SONGS.forEach((s) => {
    const d = decadeOf(s.year);
    if (d) counts.set(d, (counts.get(d) || 0) + 1);
  });
  return [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.id.localeCompare(a.id));
}

// songs that sit near a seed song: same artist, same genre, similar artists and
// nearby years all count, and the chart breaks ties. exclude is a list of song ids
export function songsLike(seedId, { exclude = [], limit = 5 } = {}) {
  const seed = getSong(seedId);
  if (!seed) return [];
  const skip = new Set([seed.id, ...exclude.map(Number)]);
  const near = new Set(getArtist(seed.artist) ? similarArtists(seed.artist, 6).map((a) => a.id) : []);
  const score = (s) =>
    (s.artist === seed.artist ? 3 : 0) +
    (s.genre === seed.genre ? 2 : 0) +
    (near.has(s.artist) ? 1 : 0) +
    (Math.abs(s.year - seed.year) <= 3 ? 1 : 0);
  return SONGS.filter((s) => !skip.has(s.id))
    .map((s, i) => ({ s, score: score(s), rank: chartRank(s.id) || 1000 + i }))
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score || a.rank - b.rank)
    .slice(0, limit)
    .map((x) => x.s);
}

export function paletteFor(key) {
  const artist = getArtist(key);
  return PALETTES[artist ? artist.cover : key] || PALETTES.brand;
}
