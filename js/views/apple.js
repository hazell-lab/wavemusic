// album and artist pages for anything on apple music. the page is drawn at once
// with what is already known, and drawn again when apple answers.

import { html } from "../core/dom.js";
import { plural } from "../core/format.js";
import { getSong, genreByName } from "../data/catalogue.js";
import { artworkFor } from "../data/apple.js";
import { foundWhere } from "../data/found.js";
import { coverArt } from "../ui/artwork.js";
import { trackList } from "../ui/track-list.js";
import { hero, sectionHead, playButton, appleAlbumTile, emptyState, notFound, ico, fullLength, shareButton, addAllButton, appleLink } from "./parts.js";

const MOST_TILES = 24;

export const waiting = html`<p class="apple-note" role="status"><span class="apple-disc" aria-hidden="true"></span>Loading from Apple Music…</p>`;

export const failed = emptyState({
  title: "Apple Music did not answer.",
  text: "It allows only so many requests a minute, so wait a moment and try again.",
  action: html`<button class="btn btn-primary" type="button" data-action="retry-page">${ico("disc")}<span>Try again</span></button>`
});

// the cover itself, blurred, lights the header, as these records have no palette
const light = (coverKey) => artworkFor(coverKey, 120);

const genreText = (name) => {
  const genre = genreByName(name);
  return genre ? html`<a href="#category/${genre.id}">${genre.title}</a>` : name;
};

const dots = (...parts) => parts.filter((part) => String(part)).map((part, i) => html`${i ? " · " : ""}${part}`);

const artistLink = (artistId, name) => (artistId ? html`<a href="#artist/apple-${String(artistId)}">${name}</a>` : name);

export function renderAppleAlbum(ctx, id) {
  const album = ctx.page("album", id);
  if (album.status === "missing") return notFound("album");
  if (album.status !== "ready") {
    const song = foundWhere((s) => s.cover === id);
    const title = song ? (song.record === "Single" ? song.title : song.record) : "Album";
    return {
      title,
      html: html`${hero({
          art: coverArt(id, { size: 600, eager: true, alt: "" }),
          kicker: "Album",
          title,
          byline: song ? artistLink(song.artistId, song.by) : "",
          light: light(id)
        })}
        ${album.status === "error" ? failed : waiting}`
    };
  }

  const { ids } = album;
  const songs = ids.map(getSong);
  const missing = album.total > ids.length ? plural(album.total - ids.length, "song") + " without a preview" : "";
  return {
    title: album.title + " by " + album.by,
    html: html`${hero({
        art: coverArt(id, { size: 600, eager: true, alt: "Cover of " + album.title }),
        kicker: html`${dots(album.kind, album.year ? String(album.year) : "", genreText(album.genre))}`,
        title: album.title,
        byline: artistLink(album.artistId, album.by),
        meta: ids.length ? html`${dots(plural(ids.length, "song"), fullLength(songs), "30-second previews", missing)}` : missing,
        light: light(id),
        disc: ids,
        actions: html`${playButton(ids, album.title)}
          ${ids.length > 1 ? playButton(ids, album.title, { label: "Shuffle", shuffle: true, primary: false }) : ""}
          ${ids.length ? addAllButton(ids) : ""}${shareButton}${appleLink(album.url)}`
      })}
      ${ids.length
        ? trackList({ id: "album", ids, source: album.title, variant: ids.length > 1 ? "album" : "default", here: id, ctx: ctx.track })
        : emptyState({ title: "No previews here.", text: "Apple Music has no 30-second previews for this record." })}
      ${album.label ? html`<p class="apple-label">${album.label}</p>` : ""}`
  };
}

function shelf(title, id, albums) {
  if (!albums.length) return "";
  const shown = albums.slice(0, MOST_TILES);
  return html`<section class="section" aria-labelledby="${id}">
    ${sectionHead(title, { id, kicker: shown.length < albums.length ? "The newest " + shown.length + " of " + albums.length : "Newest first" })}
    <div class="wall wall-small">${shown.map(appleAlbumTile)}</div>
  </section>`;
}

export function renderAppleArtist(ctx, id) {
  const artist = ctx.page("artist", id);
  if (artist.status === "missing") return notFound("artist");
  if (artist.status !== "ready") {
    const song = foundWhere((s) => "apple-" + s.artistId === id);
    const name = song ? song.by : "Artist";
    return {
      title: name,
      html: html`${hero({ art: coverArt(song ? song.cover : "brand", { size: 600, eager: true }), kicker: "Artist", title: name, light: song ? light(song.cover) : "" })}
        ${artist.status === "error" ? failed : waiting}`
    };
  }

  const { ids, albums } = artist;
  const top = ids.map(getSong)[0];
  const cover = top ? top.cover : albums.length ? albums[0].id : "brand";
  const long = albums.filter((a) => a.kind === "Album");
  const short = albums.filter((a) => a.kind !== "Album");
  return {
    title: artist.name,
    html: html`${hero({
        art: coverArt(cover, { size: 600, eager: true }),
        kicker: html`${dots("Artist", genreText(artist.genre))}`,
        title: artist.name,
        meta: html`${dots(long.length ? plural(long.length, "album") : "", short.length ? plural(short.length, "single or EP", "singles and EPs") : "", "30-second previews")}`,
        light: light(cover),
        actions: html`${playButton(ids, artist.name, { label: "Play top songs" })}
          ${ids.length > 1 ? playButton(ids, artist.name, { label: "Shuffle", shuffle: true, primary: false }) : ""}
          ${shareButton}${appleLink(artist.url)}`
      })}
      ${ids.length
        ? html`<section class="section" aria-labelledby="artist-top">
            ${sectionHead("Popular", { id: "artist-top", kicker: "Top songs on Apple Music" })}
            ${trackList({ id: "artist-top", ids, source: artist.name, ctx: ctx.track })}
          </section>`
        : ""}
      ${shelf("Albums", "artist-albums", long)}
      ${shelf("Singles and EPs", "artist-singles", short)}`
  };
}
