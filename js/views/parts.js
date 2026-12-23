// building blocks shared by the views

import { html, raw } from "../core/dom.js";
import { formatTotal, parseLength } from "../core/format.js";
import { icon } from "../ui/icons.js";
import { coverArt, collectionArt, artistArt } from "../ui/artwork.js";
import { getArtist, songsOfAlbum, albumHref } from "../data/catalogue.js";

export const ico = (name) => raw(icon(name));

// total running time of the real songs. only 30-second previews play, so the
// label always says it is the full length.
export const fullLength = (songs) =>
  formatTotal(songs.reduce((sum, s) => sum + parseLength((s && s.length) || ""), 0)) + " full length";

export function sectionHead(title, { kicker = "", action = "", id = "" } = {}) {
  return html`<div class="section-head">
    <div>
      ${kicker ? html`<p class="kicker">${kicker}</p>` : ""}
      <h2 class="section-title"${id ? html` id="${id}"` : ""}>${title}</h2>
    </div>
    ${action}
  </div>`;
}

// a play button that plays a list of song ids
export function playButton(ids, source, { label = "Play", shuffle = false, primary = true, className = "" } = {}) {
  if (!ids.length) return "";
  return html`<button class="btn ${primary ? "btn-primary" : ""} ${className}" type="button" data-action="play-ids"
    data-ids="${ids.join(",")}" data-source="${source}"${shuffle ? raw(' data-shuffle="true"') : ""}>
    ${ico(shuffle ? "shuffle" : "play")}<span>${label}</span></button>`;
}

export function button(label, action, iconName, attrs = "") {
  return html`<button class="btn" type="button" data-action="${action}"${raw(attrs)}>${iconName ? ico(iconName) : ""}<span>${label}</span></button>`;
}

function tile({ href, art, title, sub, ids, source, round = false }) {
  return html`<article class="tile${round ? " tile-round" : ""}">
    <a class="tile-link" href="${href}">
      ${art}
      <span class="tile-title">${title}</span>
      <span class="tile-sub">${sub}</span>
    </a>
    ${ids && ids.length
      ? html`<button class="tile-play" type="button" data-action="play-ids" data-ids="${ids.join(",")}" data-source="${source}"
          aria-label="Play ${title}">${ico("play")}</button>`
      : ""}
  </article>`;
}

export function albumTile(album, sub) {
  const ids = songsOfAlbum(album.id).map((s) => s.id);
  return tile({
    href: "#album/" + album.id,
    art: coverArt(album.id, { size: 300 }),
    title: album.title,
    sub: sub || (getArtist(album.artist) || {}).name + " · " + album.year,
    ids,
    source: album.title
  });
}

export function singleTile(single, sub) {
  return tile({
    href: "#album/" + single.id,
    art: coverArt(single.id, { size: 300 }),
    title: single.title,
    sub: sub || (getArtist(single.artist) || {}).name + " · Single",
    ids: [single.song],
    source: single.title
  });
}

// a record on apple music. its songs are only known once its page is open
export function appleAlbumTile(album) {
  return tile({
    href: "#album/" + album.id,
    art: coverArt(album.id, { size: 300 }),
    title: album.title,
    sub: album.year + (album.kind === "Album" ? "" : " · " + album.kind)
  });
}

// the record a found song came from
export function foundRecordTile(song) {
  return tile({
    href: albumHref(song),
    art: coverArt(song.cover, { size: 300 }),
    title: song.record === "Single" ? song.title : song.record,
    sub: song.by
  });
}

export const shareButton = html`<button class="btn" type="button" data-action="share">${ico("share")}<span>Share</span></button>`;

export function addAllButton(ids) {
  return html`<button class="btn" type="button" data-action="add-ids-to-playlist" data-ids="${ids.join(",")}">${ico("listPlus")}<span>Add to playlist</span></button>`;
}

const newTab = html`<span class="sr-only">, opens in a new tab</span>`;

export const appleLink = (url) =>
  url ? html`<a class="btn" href="${url}" target="_blank" rel="noopener noreferrer">${ico("externalLink")}<span>Apple Music${newTab}</span></a>` : "";

export function collectionTile(collection) {
  return tile({
    href: "#playlist/" + collection.id,
    art: collectionArt(collection.id, { size: 300 }),
    title: collection.title,
    sub: collection.tracks.length + " songs",
    ids: collection.tracks,
    source: collection.title
  });
}

export function artistTile(artist) {
  return tile({
    href: "#artist/" + artist.id,
    art: artistArt(artist.id, { size: 300 }),
    title: artist.name,
    sub: artist.genre,
    round: true
  });
}

// a horizontal row of tiles. its previous and next buttons go in the section
// head (railButtons) and are switched on by ui/rails.js as the row scrolls
export function rail(id, label, tiles) {
  return html`<ul class="rail-track" id="${id}" aria-label="${label}">${tiles.map((t) => html`<li class="rail-item">${t}</li>`)}</ul>`;
}

// a grid of tiles
export const wall = (tiles) => html`<ul class="wall wall-small">${tiles.map((t) => html`<li>${t}</li>`)}</ul>`;

export function railButtons(id, label) {
  return html`<div class="rail-nav" data-for="${id}">
    <button class="icon-btn rail-btn" type="button" data-action="rail-scroll" data-target="${id}" data-dir="-1"
      aria-controls="${id}" aria-label="Show earlier ${label}" aria-disabled="true">${ico("chevronLeft")}</button>
    <button class="icon-btn rail-btn" type="button" data-action="rail-scroll" data-target="${id}" data-dir="1"
      aria-controls="${id}" aria-label="Show more ${label}">${ico("chevronRight")}</button>
  </div>`;
}

// a typographic index of artist names
export function artistIndex(artists, label = "Artists") {
  return html`<ul class="artist-index" aria-label="${label}">${artists.map(
    (a) => html`<li><a href="#artist/${a.id}">${a.name}</a><span class="artist-index-genre">${a.genre}</span></li>`
  )}</ul>`;
}

export function emptyState({ title, text, action = "" }) {
  return html`<div class="empty">
    <p class="empty-title">${title}</p>
    <p class="empty-text">${text}</p>
    <div class="empty-actions">${action}</div>
  </div>`;
}

// a record that sits half out of a cover. it turns while one of its songs plays.
export const record = (songIds) =>
  html`<span class="record" data-songs="${songIds.join(",")}" aria-hidden="true"></span>`;

// the big header on detail pages
export function hero({ art, kicker, title, byline = "", meta = "", description = "", actions = "", tint = "", deep = "", light = "", round = false, disc = null }) {
  const style = (tint ? "--hero-tint:" + tint + ";" : "") + (deep ? "--hero-deep:" + deep + ";" : "");
  return html`<header class="hero${round ? " hero-round" : ""}${disc ? " hero-disc" : ""}${deep ? " hero-coloured" : ""}${light ? " hero-lit" : ""}"${style ? html` style="${style}"` : ""}>
    ${light ? html`<span class="hero-light" aria-hidden="true"><img src="${light}" alt=""></span>` : ""}
    <div class="hero-art">${art}${disc ? record(disc) : ""}</div>
    <div class="hero-text">
      <p class="kicker">${kicker}</p>
      <h1 class="hero-title" tabindex="-1" data-focus-target>${title}</h1>
      ${byline ? html`<p class="hero-byline">${byline}</p>` : ""}
      ${description ? html`<p class="hero-desc">${description}</p>` : ""}
      ${meta ? html`<p class="hero-meta">${meta}</p>` : ""}
      <div class="hero-actions">${actions}</div>
    </div>
  </header>`;
}

export function pageHead(title, sub = "") {
  return html`<header class="page-head">
    <h1 class="page-title" tabindex="-1" data-focus-target>${title}</h1>
    ${sub ? html`<p class="page-sub">${sub}</p>` : ""}
  </header>`;
}

export function notFound(what) {
  return {
    title: "Not found",
    html: html`${pageHead("Nothing here")}
      ${emptyState({
        title: "We could not find that " + what + ".",
        text: "The link may be wrong, or it was removed from your library.",
        action: html`<a class="btn btn-primary" href="#home">${ico("disc")}<span>Back to Listen</span></a>`
      })}`
  };
}

