// the track list used by every page. each rendered list is registered so a
// click can play the whole list from the chosen position.

import { html, raw } from "../core/dom.js";
import { pad2 } from "../core/format.js";
import { getSong, artistName, albumTitle, chartRank } from "../data/catalogue.js";
import { songArt } from "./artwork.js";
import { icon } from "./icons.js";

const lists = new Map();

export const resetLists = () => lists.clear();
export const getList = (id) => lists.get(id) || null;

// options:
//   id         unique list id on the page
//   ids        song ids in order
//   source     label shown as "playing from"
//   variant    "default" | "chart" | "album"
//   playlistId set for a user playlist so rows can be removed or moved
//   note(id, i) optional small text per row, e.g. "added 2 days ago"
//   here       cover id of the page itself, so a row does not link to its own page
//   ctx        { isLiked, currentId, status, isUnavailable }
export function trackList({ id, ids, source, variant = "default", playlistId = null, note = null, here = null, ctx, label }) {
  lists.set(id, { ids: ids.slice(), source, playlistId });
  const reorder = !!playlistId && ids.length > 1;
  const rows = ids.map((songId, pos) => trackRow({ listId: id, songId, pos, variant, note, here, ctx, reorder })).join("");
  return html`<ol class="tracks tracks-${variant}${reorder ? " tracks-reorder" : ""}" data-list="${id}" aria-label="${label || source}">${raw(rows)}</ol>`;
}

// a pointer-only grip. keyboard and screen reader users get move up and move
// down in the row menu instead, so the grip stays out of the tab order
export const gripHandle = (title) =>
  html`<span class="drag-handle" aria-hidden="true" title="Drag to move ${title}">${raw(icon("grip"))}</span>`;

function trackRow({ listId, songId, pos, variant, note, here, ctx, reorder = false }) {
  const song = getSong(songId);
  if (!song) return "";
  const isCurrent = ctx.currentId === song.id;
  const playing = isCurrent && (ctx.status === "playing" || ctx.status === "loading");
  const unavailable = ctx.isUnavailable(song.id);
  const liked = ctx.isLiked(song.id);
  const artist = artistName(song);
  const number = variant === "chart" ? pad2(pos + 1) : String(pos + 1);
  // a single has its own page, and its link says which single it is
  const record = song.album || (song.record && song.record !== "Single") ? albumTitle(song) : html`Single<span class="sr-only">, ${song.title}</span>`;
  // songs found on apple music have no record page here, so theirs is plain text
  const album = here === song.cover || song.record ? html`<span class="track-album">${record}</span>` : html`<a class="track-album" href="#album/${song.album || song.cover}">${record}</a>`;
  const extra = note ? note(song.id, pos) : "";
  // outside the chart itself, chart songs carry their place, in words as well as number
  const rank = variant === "chart" ? 0 : chartRank(song.id);

  return String(html`<li class="track${isCurrent ? " is-current" : ""}${playing ? " is-playing" : ""}${unavailable ? " is-unavailable" : ""}"
    data-track-id="${song.id}" data-pos="${pos}"${isCurrent ? raw(' aria-current="true"') : ""}>
    ${reorder ? gripHandle(song.title) : ""}
    <button class="track-main" type="button" data-action="play-list" data-list="${listId}" data-pos="${pos}">
      <span class="track-num" aria-hidden="true"><span class="track-index">${number}</span><span class="eq"><i></i><i></i><i></i></span></span>
      ${variant === "album" ? "" : songArt(song.id, { size: 120, className: "track-art" })}
      <span class="track-text">
        <span class="track-title">${song.title}</span>
        <span class="track-artist">${
          rank ? html`<span class="track-rank" title="Number ${String(rank)} on the WaveMusic chart"><span aria-hidden="true">No. ${String(rank)}</span><span class="sr-only">, number ${String(rank)} on the chart</span></span>` : ""
        }${artist}${
          unavailable ? html`<span class="tag">No preview</span>` : ""
        }</span>
      </span>
      <span class="sr-only track-state">${isCurrent ? (playing ? ", now playing" : ", paused") : ""}${unavailable ? ", preview unavailable" : ""}</span>
    </button>
    ${variant === "album" ? "" : album}
    ${extra ? html`<span class="track-note">${extra}</span>` : ""}
    <span class="track-time" title="Full song length; WaveMusic plays a 30-second preview"><span class="sr-only">Full length </span>${song.length}</span>
    <button class="icon-btn like-btn${liked ? " is-on" : ""}" type="button" data-action="like" data-id="${song.id}"
      aria-pressed="${liked ? "true" : "false"}" aria-label="Like ${song.title}">${raw(icon("heart"))}</button>
    <button class="icon-btn track-more" type="button" data-action="track-menu" data-list="${listId}" data-pos="${pos}"
      aria-haspopup="menu" aria-label="More options for ${song.title}">${raw(icon("more"))}</button>
  </li>`);
}

// update the current and playing markers without re-rendering lists
export function syncTrackStates(root, { currentId, status }) {
  const active = status === "playing" || status === "loading";
  root.querySelectorAll(".record[data-songs]").forEach((disc) => {
    const spin = status === "playing" && disc.dataset.songs.split(",").map(Number).includes(currentId);
    disc.classList.toggle("is-spinning", spin);
  });
  root.querySelectorAll(".track[data-track-id]").forEach((row) => {
    const isCurrent = Number(row.dataset.trackId) === currentId;
    row.classList.toggle("is-current", isCurrent);
    row.classList.toggle("is-playing", isCurrent && active);
    if (isCurrent) row.setAttribute("aria-current", "true");
    else row.removeAttribute("aria-current");
    const state = row.querySelector(".track-state");
    if (state) {
      const unavailable = row.classList.contains("is-unavailable");
      const text = (isCurrent ? (active ? ", now playing" : ", paused") : "") + (unavailable ? ", preview unavailable" : "");
      if (state.textContent !== text) state.textContent = text;
    }
  });
}

export function syncUnavailable(root, isUnavailable) {
  root.querySelectorAll(".track[data-track-id]").forEach((row) => {
    const off = isUnavailable(Number(row.dataset.trackId));
    if (off === row.classList.contains("is-unavailable")) return;
    row.classList.toggle("is-unavailable", off);
    const artist = row.querySelector(".track-artist");
    const tag = artist && artist.querySelector(".tag");
    if (off && artist && !tag) artist.insertAdjacentHTML("beforeend", '<span class="tag">No preview</span>');
    if (!off && tag) tag.remove();
  });
}

// a heart that has just been switched on gets one short pulse
export function popLike(btn) {
  btn.classList.remove("is-popping");
  void btn.offsetWidth; // restart the animation if it is already running
  btn.classList.add("is-popping");
  btn.addEventListener("animationend", () => btn.classList.remove("is-popping"), { once: true });
}

export function syncLikeButtons(root, isLiked) {
  // the deck's own heart is kept by the player ui, which knows when its song changed
  root.querySelectorAll('[data-action="like"][data-id]:not(#deck-like)').forEach((btn) => {
    const on = isLiked(Number(btn.dataset.id));
    const was = btn.classList.contains("is-on");
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    if (on && !was) popLike(btn);
  });
}
