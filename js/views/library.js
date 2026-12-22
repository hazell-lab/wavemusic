// the user's own pages: library overview, liked songs, history and playlists

import { html } from "../core/dom.js";
import { plural, timeAgo } from "../core/format.js";
import { getSong, getArtist, getAlbum, getSingle, albumHref } from "../data/catalogue.js";
import { mosaicArt } from "../ui/artwork.js";
import { trackList } from "../ui/track-list.js";
import { pageHead, sectionHead, emptyState, playButton, hero, notFound, ico, fullLength, rail, railButtons, albumTile, singleTile, artistTile, foundRecordTile } from "./parts.js";

const totalLength = (ids) => fullLength(ids.map(getSong));

function playlistRow(p) {
  const ids = p.tracks.map((t) => t.id);
  return html`<li class="collection">
    <a class="collection-link" href="#mine/${p.id}">
      ${mosaicArt(ids, { size: 300, className: "collection-art" })}
      <span class="collection-text">
        <span class="collection-title">${p.name}</span>
        <span class="collection-meta">${plural(ids.length, "song")}${ids.length ? " · " + totalLength(ids) : ""}</span>
        <span class="collection-meta">Updated ${timeAgo(p.updatedAt)}</span>
      </span>
    </a>
    ${ids.length
      ? html`<button class="tile-play collection-play" type="button" data-action="play-ids" data-ids="${ids.join(",")}"
          data-source="${p.name}" aria-label="Play ${p.name}">${ico("play")}</button>`
      : ""}
  </li>`;
}

// the records behind recent plays, newest first, each record once
function recentRecords(history) {
  const seen = new Set();
  const out = [];
  history.forEach((h) => {
    const song = getSong(h.id);
    if (!song || seen.has(song.cover)) return;
    seen.add(song.cover);
    const album = getAlbum(song.cover);
    const single = album ? null : getSingle(song.cover);
    if (album) out.push(albumTile(album));
    else if (single) out.push(singleTile(single));
    else if (albumHref(song)) out.push(foundRecordTile(song));
  });
  return out.slice(0, 12);
}

export function renderLibrary(ctx) {
  const { lib } = ctx;
  const followed = lib.followed.map(getArtist).filter(Boolean);
  const records = recentRecords(lib.history);
  return {
    title: "Library",
    html: html`${pageHead("Library", "Everything here is saved in this browser only.")}

      <section class="section section-pinned" aria-label="Saved songs and history">
        <ul class="shelf">
          <li><a class="shelf-link" href="#liked">${ico("heart")}<span class="shelf-title">Liked songs</span><span class="shelf-meta">${plural(lib.liked.length, "song")}</span>${ico("chevronRight")}</a></li>
          <li><a class="shelf-link" href="#recent">${ico("history")}<span class="shelf-title">Recently played</span><span class="shelf-meta">${plural(lib.history.length, "play")}</span>${ico("chevronRight")}</a></li>
        </ul>
      </section>

      ${records.length
        ? html`<section class="section" aria-labelledby="lib-recent">
            ${sectionHead("Jump back in", { id: "lib-recent", kicker: "Records you played lately", action: railButtons("rail-lib-recent", "records") })}
            ${rail("rail-lib-recent", "Records you played lately", records)}
          </section>`
        : ""}

      <section class="section" aria-labelledby="lib-playlists">
        ${sectionHead("Your playlists", {
          id: "lib-playlists",
          kicker: plural(lib.playlists.length, "playlist"),
          // with no playlists the empty state carries the button instead
          action: lib.playlists.length
            ? html`<button class="btn btn-primary" type="button" data-action="new-playlist">${ico("plus")}<span>New playlist</span></button>`
            : ""
        })}
        ${lib.playlists.length
          ? html`<ul class="collections">${lib.playlists.map(playlistRow)}</ul>`
          : emptyState({
              title: "No playlists yet.",
              text: "Start one now, or choose Add to playlist from any track's menu.",
              action: html`<button class="btn btn-primary" type="button" data-action="new-playlist">${ico("plus")}<span>Create a playlist</span></button>`
            })}
      </section>

      <section class="section" aria-labelledby="lib-artists">
        ${sectionHead("Artists you follow", { id: "lib-artists", kicker: plural(followed.length, "artist"), action: followed.length ? railButtons("rail-lib-artists", "artists") : "" })}
        ${followed.length
          ? rail("rail-lib-artists", "Artists you follow", followed.map(artistTile))
          : emptyState({
              title: "You are not following anyone yet.",
              text: "Open an artist and press Follow to keep them here.",
              action: html`<a class="btn" href="#search">${ico("user")}<span>Browse artists</span></a>`
            })}
      </section>

      <section class="section" aria-labelledby="lib-backup">
        ${sectionHead("Keep a copy", { id: "lib-backup" })}
        <p class="backup-text">Clearing your browser's data clears this Library too. Save it as a file to keep it safe, or to move it to another browser. Loading a file adds to what is here and never removes anything.</p>
        <div class="backup-actions">
          <button class="btn" type="button" id="save-backup" data-action="save-backup">${ico("download")}<span>Save a backup</span></button>
          <button class="btn" type="button" id="load-backup" data-action="load-backup">${ico("upload")}<span>Load a backup</span></button>
        </div>
      </section>`
  };
}

export function renderLiked(ctx) {
  const ids = ctx.lib.liked.map((x) => x.id);
  const at = new Map(ctx.lib.liked.map((x) => [x.id, x.at]));
  return {
    title: "Liked songs",
    html: html`${pageHead("Liked songs", ids.length ? plural(ids.length, "song") + " · " + totalLength(ids) : "")}
      ${ids.length
        ? html`<div class="page-actions">${playButton(ids, "Liked songs")}${playButton(ids, "Liked songs", { label: "Shuffle", shuffle: true, primary: false })}</div>
            ${trackList({ id: "liked", ids, source: "Liked songs", ctx: ctx.track, note: (id) => "Liked " + timeAgo(at.get(id)) })}`
        : emptyState({
            title: "No liked songs yet.",
            text: "Press the heart next to any track and it will be saved here.",
            action: html`<a class="btn btn-primary" href="#search">${ico("search")}<span>Find something to like</span></a>`
          })}`
  };
}

export function renderRecent(ctx) {
  const history = ctx.lib.history;
  const ids = history.map((h) => h.id);
  return {
    title: "Recently played",
    html: html`${pageHead("Recently played", history.length ? "Newest first. A play is counted once a preview starts." : "")}
      ${history.length
        ? html`<div class="page-actions">${playButton(ids, "Recently played", { label: "Play in this order" })}
            <button class="btn" type="button" data-action="clear-history">${ico("trash")}<span>Clear history</span></button></div>
            ${trackList({ id: "recent", ids, source: "Recently played", ctx: ctx.track, note: (_, i) => timeAgo(history[i].at) })}`
        : emptyState({
            title: "Nothing played yet.",
            text: "Songs you play will be listed here, newest first.",
            action: html`<a class="btn btn-primary" href="#home">${ico("disc")}<span>Go to Listen</span></a>`
          })}`
  };
}

export function renderMine(ctx, playlistId) {
  const playlist = ctx.lib.playlists.find((p) => p.id === playlistId);
  if (!playlist) return notFound("playlist");
  const ids = playlist.tracks.map((t) => t.id);
  return {
    title: playlist.name,
    html: html`${hero({
        art: mosaicArt(ids, { size: 600 }),
        kicker: "Your playlist",
        title: playlist.name,
        meta: plural(ids.length, "song") + (ids.length ? " · " + totalLength(ids) : "") + " · Updated " + timeAgo(playlist.updatedAt),
        actions: html`${playButton(ids, playlist.name)}
          ${playButton(ids, playlist.name, { label: "Shuffle", shuffle: true, primary: false })}
          ${ids.length ? html`<button class="btn" type="button" data-action="share-playlist" data-id="${playlist.id}">${ico("share")}<span>Share</span></button>` : ""}
          <button class="btn" type="button" data-action="rename-playlist" data-id="${playlist.id}">${ico("edit")}<span>Rename</span></button>
          <button class="btn" type="button" data-action="delete-playlist" data-id="${playlist.id}">${ico("trash")}<span>Delete</span></button>`
      })}
      ${ids.length
        ? trackList({
            id: "mine",
            ids,
            source: playlist.name,
            playlistId: playlist.id,
            ctx: ctx.track,
            note: (_, i) => "Added " + timeAgo(playlist.tracks[i].at)
          })
        : emptyState({
            title: "This playlist is empty.",
            text: "Find songs in Browse, then choose Add to playlist from a track's menu.",
            action: html`<a class="btn btn-primary" href="#search">${ico("search")}<span>Browse the catalogue</span></a>`
          })}`
  };
}
