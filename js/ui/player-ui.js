// renders the player deck, the mini player and the up next list from the
// player store. playback progress is drawn with requestAnimationFrame
// straight into the dom, so it never re-renders anything else.

import { $, html, raw, setText, prefersReducedMotion } from "../core/dom.js";
import { formatTime, plural } from "../core/format.js";
import { getSong, artistName, artistHref, albumTitle, albumHref, lyricsUrlFor, paletteFor, CHART } from "../data/catalogue.js";
import { artworkFor, previewFor } from "../data/apple.js";
import { DEFAULT_COVER, songArt } from "./artwork.js";
import { icon } from "./icons.js";
import { popLike, gripHandle } from "./track-list.js";
import { upNext } from "../player/queue.js";
import { knownWaveform, loadWaveform, levelAt, isFrugal } from "../player/waveform.js";
import { createWave } from "./wave.js";
import { canMorph } from "./morph.js";
import { wirePullToClose, wireSwipe } from "./gestures.js";

const SHEET_QUERY = "(max-width: 1099px)";

const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";

// how brightly the cover lights the room: a resting level, and what loud music adds
// together they stay low enough for text to keep 4.5:1 over a pure white cover
const GLOW_REST = 0.16;
const GLOW_ADDS = 0.08;

// seconds the arrow and page keys move the seek bar
const KEY_STEPS = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 };

const STATUS_TEXT = {
  idle: "Idle",
  loading: "Loading",
  playing: "Playing",
  paused: "Paused",
  ended: "Finished",
  error: "Unavailable"
};

// nothing loaded and nothing queued: play would start the chart from the top
const isCued = (state) => !state.current && !state.queue.entries.length;

export function createPlayerUI({ player, library, isUnavailable }) {
  const el = {
    deck: $("#deck"),
    shell: $("#shell"),
    status: $("#deck-status .deck-status-text"),
    art: $("#deck-art"),
    artFrame: $("#deck-art-frame"),
    record: $("#deck-record"),
    glow: $("#deck-glow"),
    head: $("#deck-head"),
    room: $("#room-btn"),
    wave: $("#wave"),
    title: $("#deck-title"),
    sub: $("#deck-sub"),
    tools: $("#deck-tools"),
    like: $("#deck-like"),
    lyrics: $("#deck-lyrics"),
    error: $("#deck-error"),
    seek: $("#seek-range"),
    current: $("#time-current"),
    total: $("#time-total"),
    shuffle: $("#shuffle-btn"),
    repeat: $("#repeat-btn"),
    mute: $("#mute-btn"),
    volume: $("#volume-range"),
    volumeValue: $("#volume-value"),
    queue: $("#queue-list"),
    queueEmpty: $("#queue-empty"),
    queueCount: $("#up-next-count"),
    queueSource: $("#up-next-source"),
    clearQueue: $("#clear-queue"),
    mini: $("#mini"),
    miniOpen: $("#mini-open"),
    miniArt: $("#mini-art"),
    miniTitle: $("#mini-title"),
    miniArtist: $("#mini-artist"),
    miniTime: $("#mini-time"),
    miniProgress: $("#mini-progress"),
    miniSeek: $("#mini-seek"),
    playButtons: Array.from(document.querySelectorAll("[data-play-button]"))
  };

  const sheetMedia = window.matchMedia(SHEET_QUERY);
  let seeking = false;
  let frame = 0;
  let lastSecond = -1;
  let lastRatio = -1;
  const wave = createWave(el.wave);
  let shape = null;
  let measured = null; // the song whose preview was last read
  let glow = GLOW_REST;
  let glowTime = 0;
  let artTurn = 0;

  // track info

  // direction is 1 when moving on through the queue, -1 when going back
  function renderTrack(state, direction = 1) {
    const changed = renderTrackInfo(state, direction);
    if (changed) arriveText();
    shape = knownWaveform(previewFor(state.current));
    if (shape) wave.show(shape);
    else wave.hide();
  }

  // the new name comes into focus as the new cover lands
  function arriveText() {
    if (prefersReducedMotion()) return;
    [el.title, el.sub].forEach((node, i) => {
      node.animate([{ opacity: 0, filter: "blur(6px)", transform: "translateY(6px)" }, { opacity: 1, filter: "blur(0)", transform: "none" }], {
        duration: 320,
        delay: i * 50,
        easing: EASE_OUT,
        fill: "backwards"
      });
    });
  }

  // read once per song, and only when the player holds the whole preview: the
  // browser then answers from its cache instead of downloading it again
  function requestWave() {
    const id = player.store.get().current;
    if (shape || measured === id || !player.loaded) return;
    // the browser's guess at the speed can be wrong for a moment, so the song
    // is not given up on and gets its bars if the guess improves
    if (isFrugal(navigator.connection)) return;
    measured = id;
    loadWaveform(previewFor(id)).then((found) => {
      if (!found || player.store.get().current !== id) return;
      shape = found;
      wave.show(found);
    });
  }

  // returns true when the deck now names a different song than before
  function renderTrackInfo(state, direction) {
    const was = el.title.textContent;
    const song = getSong(state.current);
    const has = !!song;
    el.tools.hidden = !has;
    el.seek.disabled = !has;
    el.miniSeek.disabled = !has;
    // with an empty queue, play starts the chart, so the deck shows its first song as cued
    const cued = isCued(state) ? getSong(CHART[0]) : null;
    el.deck.dataset.cued = cued ? "true" : "false";
    el.mini.dataset.cued = cued ? "true" : "false";
    if (cued) {
      setText(el.title, cued.title);
      setGlow(cued.cover);
      el.sub.textContent = artistName(cued) + ". Number one on the chart, ready when you press play.";
      setArt(el.art, artworkFor(cued.cover, 600) || DEFAULT_COVER, "Cover of " + albumTitle(cued) + ", cued");
      setArt(el.miniArt, artworkFor(cued.cover, 120) || DEFAULT_COVER, "");
      setText(el.miniTitle, cued.title);
      setText(el.miniArtist, "Cued. Tap play to start");
      el.miniOpen.setAttribute("aria-label", "Open player: " + cued.title + " is cued");
      el.deck.style.setProperty("--tint", paletteFor(cued.cover)[0]);
      return false;
    }
    if (!song) {
      setText(el.title, "Nothing playing");
      el.sub.textContent = "Pick a track, or start the chart.";
      setArt(el.art, DEFAULT_COVER, "");
      setArt(el.miniArt, DEFAULT_COVER, "");
      setText(el.miniTitle, "Nothing playing");
      setText(el.miniArtist, "Tap play to start the chart");
      el.miniOpen.setAttribute("aria-label", "Open player");
      el.deck.style.removeProperty("--tint");
      setGlow("");
      return false;
    }
    setText(el.title, song.title);
    el.sub.innerHTML = String(
      html`<a href="${artistHref(song)}" data-action="close-deck-link">${artistName(song)}</a>
        <span aria-hidden="true">·</span>
        ${(song.album || song.record) && albumHref(song)
          ? html`<a href="${albumHref(song)}" data-action="close-deck-link">${albumTitle(song)}</a>`
          : html`<span>${song.record && song.record !== "Single" ? song.record : "Single" + (song.year ? ", " + song.year : "")}</span>`}`
    );
    setArt(el.art, artworkFor(song.cover, 600) || DEFAULT_COVER, "Cover of " + albumTitle(song) + " by " + artistName(song), direction);
    setGlow(song.cover);
    setArt(el.miniArt, artworkFor(song.cover, 120) || DEFAULT_COVER, "");
    setText(el.miniTitle, song.title);
    setText(el.miniArtist, artistName(song));
    el.miniOpen.setAttribute("aria-label", "Open player: " + song.title + " by " + artistName(song));
    el.deck.style.setProperty("--tint", paletteFor(song.cover)[0]);
    el.like.dataset.id = String(song.id);
    el.lyrics.href = lyricsUrlFor(song.id);
    el.lyrics.setAttribute("aria-label", "Lyrics for " + song.title + " on Genius, opens in a new tab");
    syncLike();
    return was !== song.title;
  }

  function setArt(img, src, alt, direction = 1) {
    if (img.getAttribute("src") === src) {
      img.alt = alt;
      return;
    }
    if (img === el.art) {
      if (prefersReducedMotion()) dropOldCover();
      else if (img.classList.contains("is-loaded")) changeRecord(direction);
    }
    img.alt = alt;
    img.src = src;
  }

  // ends a change that is still running, so an old cover never sits on a new one
  function dropOldCover() {
    artTurn += 1;
    el.artFrame.querySelectorAll(".deck-art-out").forEach((old) => old.remove());
  }

  // one sleeve leaves the way the queue moves and the next follows it in, then
  // its record slides out. the old cover waits until the new one has loaded
  function changeRecord(direction) {
    dropOldCover();
    const turn = artTurn;
    const out = el.art.cloneNode();
    out.removeAttribute("id");
    out.alt = "";
    out.setAttribute("aria-hidden", "true");
    out.classList.add("deck-art-out");
    el.artFrame.append(out);
    el.art.style.transform = "";
    el.art.classList.remove("is-loaded");

    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      if (turn !== artTurn) return;
      const away = (sign) => "translateX(" + sign * direction * 18 + "%)";
      out.animate({ transform: away(-1), opacity: 0 }, { duration: 240, easing: EASE_OUT, fill: "forwards" }).finished.then(
        () => out.remove(),
        () => out.remove()
      );
      el.art.animate([{ transform: away(1), opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, easing: EASE_OUT });
      el.record.animate([{ transform: "translateX(-34%)" }, { transform: "none" }], { duration: 520, delay: 160, easing: EASE_OUT, fill: "backwards" });
    };
    el.art.addEventListener("load", go, { once: true });
    // a cover that never loads must not leave the old one in place
    setTimeout(go, 1500);
  }

  // the cover, blurred, as the light in the room. the old light fades under the new
  function setGlow(cover) {
    const src = cover ? artworkFor(cover, 120) : "";
    const lit = el.glow.lastElementChild;
    if ((lit ? lit.getAttribute("src") : "") === src) return;
    if (!src) {
      el.glow.replaceChildren();
      return;
    }
    const next = document.createElement("img");
    next.alt = "";
    next.src = src;
    next.addEventListener("load", () => {
      setTimeout(() => {
        while (next.isConnected && next.previousElementSibling) next.previousElementSibling.remove();
      }, 900);
    });
    el.glow.append(next);
  }

  let likeShownFor = 0;
  function syncLike() {
    const id = Number(el.like.dataset.id);
    const on = !!id && library.isLiked(id);
    if (on && id === likeShownFor && !el.like.classList.contains("is-on")) popLike(el.like);
    likeShownFor = id;
    el.like.classList.toggle("is-on", on);
    el.like.setAttribute("aria-pressed", on ? "true" : "false");
    const song = getSong(id);
    el.like.setAttribute("aria-label", song ? "Like " + song.title : "Like");
  }

  // status, buttons and errors

  function renderStatus(state) {
    const status = state.status;
    el.deck.dataset.status = status;
    el.mini.dataset.status = status;
    setText(el.status, status === "idle" && isCued(state) ? "Cued" : STATUS_TEXT[status] || status);
    const playing = status === "playing" || status === "loading";
    el.playButtons.forEach((btn) => {
      btn.setAttribute("aria-label", playing ? "Pause" : "Play");
      btn.classList.toggle("is-playing", playing);
      btn.classList.toggle("is-loading", status === "loading");
    });
    el.error.hidden = status !== "error";
    if (status === "error") {
      el.error.innerHTML = String(html`${raw(icon("alert"))}<span>${state.error || "This preview is not available."}</span>`);
    }
    if (status !== "playing") {
      drawProgress(true);
      setGlowLevel(GLOW_REST);
    }
    loop();
  }

  function renderModes(state) {
    el.shuffle.setAttribute("aria-pressed", state.shuffle ? "true" : "false");
    const repeatLabel = { off: "Repeat: off", all: "Repeat: all", one: "Repeat: one track" }[state.repeat];
    el.repeat.setAttribute("aria-pressed", state.repeat === "off" ? "false" : "true");
    el.repeat.setAttribute("aria-label", repeatLabel);
    el.repeat.title = repeatLabel + " (R)";
    el.repeat.dataset.mode = state.repeat;
  }

  function renderVolume(state) {
    const muted = state.muted || state.volume === 0;
    const pct = Math.round(state.volume * 100);
    const shown = muted ? 0 : pct;
    if (document.activeElement !== el.volume) el.volume.value = String(shown);
    el.volume.style.setProperty("--fill", shown + "%");
    el.volume.setAttribute("aria-valuetext", muted ? "Muted" : pct + "%");
    el.volumeValue.textContent = muted ? "Mute" : String(pct);
    el.mute.setAttribute("aria-pressed", muted ? "true" : "false");
    el.mute.setAttribute("aria-label", muted ? "Unmute" : "Mute");
    const name = muted ? "volumeMute" : state.volume < 0.5 ? "volumeLow" : "volume";
    el.mute.innerHTML = icon(name);
  }

  // up next

  // where each queue row was, so moved rows can slide from there instead of jumping
  function queuePositions() {
    const out = new Map();
    el.queue.querySelectorAll(".queue-item").forEach((item) => out.set(item.dataset.key, item.getBoundingClientRect().top));
    return out;
  }

  function slideFrom(before) {
    if (!before.size || prefersReducedMotion() || el.queue.offsetParent === null) return;
    el.queue.querySelectorAll(".queue-item").forEach((item) => {
      const was = before.get(item.dataset.key);
      if (was === undefined) return;
      const shift = was - item.getBoundingClientRect().top;
      if (Math.abs(shift) < 1) return;
      item.animate([{ transform: "translateY(" + shift + "px)" }, { transform: "none" }], {
        duration: 260,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)"
      });
    });
  }

  function renderQueue(state) {
    const before = queuePositions();
    const upcoming = upNext(state.queue);
    const startAt = state.queue.index + 1;
    el.queueEmpty.hidden = upcoming.length > 0;
    el.clearQueue.hidden = upcoming.length === 0;
    setText(el.queueCount, upcoming.length ? plural(upcoming.length, "track") : "");
    setText(el.queueSource, state.source && state.current ? "Playing from " + state.source : "");
    el.queue.innerHTML = upcoming
      .map((entry, i) => {
        const song = getSong(entry.id);
        if (!song) return "";
        const position = startAt + i;
        const unavailable = isUnavailable(song.id);
        return String(html`<li class="queue-item${unavailable ? " is-unavailable" : ""}" data-key="${entry.key}">
          ${upcoming.length > 1 ? gripHandle(song.title) : ""}
          <button class="queue-main" type="button" data-action="queue-jump" data-key="${entry.key}"
            aria-label="Play ${song.title} by ${artistName(song)} now${unavailable ? ", preview unavailable" : ""}">
            ${songArt(song.id, { size: 120, className: "queue-art" })}
            <span class="queue-text"><span class="queue-title">${song.title}</span><span class="queue-artist">${artistName(song)}</span></span>
          </button>
          <span class="queue-tools">
            <button class="icon-btn" type="button" data-action="queue-move" data-key="${entry.key}" data-to="${position - 1}"
              aria-label="Move ${song.title} up"${i === 0 ? raw(" disabled") : ""}>${raw(icon("arrowUp"))}</button>
            <button class="icon-btn" type="button" data-action="queue-move" data-key="${entry.key}" data-to="${position + 1}"
              aria-label="Move ${song.title} down"${i === upcoming.length - 1 ? raw(" disabled") : ""}>${raw(icon("arrowDown"))}</button>
            <button class="icon-btn" type="button" data-action="queue-remove" data-key="${entry.key}"
              aria-label="Remove ${song.title} from the queue">${raw(icon("close"))}</button>
          </span>
        </li>`);
      })
      .join("");
    slideFrom(before);
  }

  // progress

  function setGlowLevel(level) {
    glow = level;
    el.glow.style.opacity = level.toFixed(3);
  }

  // the light follows the measured loudness: quick to rise, slow to fall
  function drawGlow() {
    if (!shape || el.glow.offsetParent === null || prefersReducedMotion()) return;
    const now = performance.now();
    const elapsed = Math.min(100, now - glowTime);
    glowTime = now;
    const target = GLOW_REST + GLOW_ADDS * levelAt(shape, player.currentTime);
    // eased by time, not by frame, so it moves the same on any screen
    setGlowLevel(glow + (target - glow) * (1 - Math.exp(-elapsed / (target > glow ? 90 : 280))));
  }

  function drawProgress(force = false) {
    const duration = player.duration;
    const time = player.currentTime;
    const ratio = duration > 0 ? Math.min(1, time / duration) : 0;
    const second = Math.floor(time);
    if (!seeking && (force || Math.abs(ratio - lastRatio) > 0.0005)) {
      lastRatio = ratio;
      el.seek.value = String(Math.round(ratio * 1000));
      el.wave.style.setProperty("--fill", ratio * 100 + "%");
      el.miniProgress.style.transform = "scaleX(" + ratio + ")";
      el.miniSeek.value = el.seek.value;
    }
    if (force || second !== lastSecond) {
      lastSecond = second;
      if (!seeking) setText(el.current, formatTime(time));
      setText(el.total, duration ? formatTime(duration) : "0:00");
      setText(el.miniTime, duration ? formatTime(time) + " / " + formatTime(duration) : "");
      el.seek.setAttribute("aria-valuetext", formatTime(time) + " of " + formatTime(duration));
      el.miniSeek.setAttribute("aria-valuetext", formatTime(time) + " of " + formatTime(duration));
    }
  }

  // runs only while playing and while the page is visible
  function loop() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (player.store.get().status !== "playing" || document.hidden) return;
    const tick = () => {
      requestWave();
      drawProgress();
      drawGlow();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }

  // inputs

  // the deck's seek bar and the mini player's thin one behave the same
  [el.seek, el.miniSeek].forEach((range) => {
    // the range has 1000 steps so dragging is smooth, which is far too fine for keys
    range.addEventListener("keydown", (event) => {
      const step = KEY_STEPS[event.key];
      if (!step || !player.duration || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      player.seek(Math.min(player.duration, Math.max(0, player.currentTime + step)));
      drawProgress(true);
    });
    range.addEventListener("input", () => {
      seeking = true;
      const ratio = Number(range.value) / 1000;
      el.wave.style.setProperty("--fill", ratio * 100 + "%");
      el.miniProgress.style.transform = "scaleX(" + ratio + ")";
      setText(el.current, formatTime(ratio * player.duration));
      range.setAttribute("aria-valuetext", formatTime(ratio * player.duration) + " of " + formatTime(player.duration));
      setText(el.miniTime, player.duration ? formatTime(ratio * player.duration) + " / " + formatTime(player.duration) : "");
    });
    range.addEventListener("change", () => {
      const ratio = Number(range.value) / 1000;
      player.seek(ratio * player.duration);
      seeking = false;
      drawProgress(true);
    });
    range.addEventListener("blur", () => {
      seeking = false;
    });
  });

  el.volume.addEventListener("input", () => player.setVolume(Number(el.volume.value) / 100));

  // the sheet on small screens

  function isSheet() {
    return sheetMedia.matches;
  }

  function openSheet() {
    if (!isSheet()) {
      el.deck.querySelector("[data-play-button]").focus();
      return;
    }
    el.deck.classList.add("is-open");
    el.deck.inert = false;
    el.deck.setAttribute("role", "dialog");
    setInert(true);
    document.body.classList.add("sheet-open");
    requestAnimationFrame(() => el.deck.querySelector(".deck-close").focus());
  }

  // the listening room: on wide screens the deck opens up to fill the window.
  // on small ones the sheet already does

  let roomReturn = null;
  const inRoom = () => el.deck.classList.contains("is-room");

  // the page behind stays still while the room is open. safari's engine crashes
  // if that changes while the cover is travelling, so then it waits for the end
  let travelling = null;
  let opening = false;
  function holdPage(on) {
    if (!travelling) document.body.classList.toggle("sheet-open", on);
  }

  function setRoom(on) {
    el.deck.classList.toggle("is-room", on);
    holdPage(on);
    setInert(on);
    if (on) el.deck.setAttribute("role", "dialog");
    else el.deck.removeAttribute("role");
    el.room.setAttribute("aria-label", on ? "Leave the listening room" : "Open the listening room");
    el.room.title = on ? "Leave the listening room (F or Esc)" : "Listening room (F)";
  }

  function toggleRoom() {
    if (isSheet()) {
      if (!closeSheet()) openSheet();
      return;
    }
    // on the way, the room is not yet what it was last asked to be
    changeRoom(travelling ? !opening : !inRoom());
  }

  function changeRoom(on) {
    if (travelling && opening === on) return;
    if (on) roomReturn = document.activeElement;
    const change = () => {
      setRoom(on);
      // leaving goes back to where the room was opened from, if that is still there
      const back = !on && roomReturn && roomReturn !== document.body && roomReturn.isConnected ? roomReturn : el.room;
      back.focus({ preventScroll: true });
    };
    if (!canMorph()) {
      change();
      return;
    }
    // the cover travels between its place in the column and in the room
    const root = document.documentElement;
    root.classList.add("is-changing-room");
    holdPage(on);
    opening = on;
    const transition = document.startViewTransition(change);
    travelling = transition;
    transition.ready.catch(() => {});
    transition.finished.finally(() => {
      // pressed again before it ended: the newer one finishes the job
      if (travelling !== transition) return;
      travelling = null;
      root.classList.remove("is-changing-room");
      holdPage(inRoom());
    });
  }

  function closeSheet({ restoreFocus = true } = {}) {
    if (inRoom()) {
      if (restoreFocus) changeRoom(false);
      else setRoom(false);
      return true;
    }
    if (!el.deck.classList.contains("is-open")) return false;
    el.deck.classList.remove("is-open");
    el.deck.removeAttribute("role");
    setInert(false);
    syncDeckVisibility();
    document.body.classList.remove("sheet-open");
    if (restoreFocus) el.miniOpen.focus();
    return true;
  }

  // everything behind the open player is inert, which is what makes it modal.
  // aria-modal is left out on purpose: it can also hide the live regions, and
  // then "now playing" and toasts are never read out
  function setInert(on) {
    [el.shell, el.mini, document.querySelector(".tabbar"), document.querySelector(".skip-link")].forEach((node) => {
      if (node) node.inert = on;
    });
  }

  // on wide screens the deck is a normal column, so drop sheet state
  sheetMedia.addEventListener("change", () => {
    closeSheet({ restoreFocus: false });
    syncDeckVisibility();
  });

  // the closed sheet must not be reachable by keyboard
  function syncDeckVisibility() {
    el.deck.inert = isSheet() && !el.deck.classList.contains("is-open");
  }
  syncDeckVisibility();

  wirePullToClose({
    sheet: el.deck,
    handle: el.head,
    isOpen: () => el.deck.classList.contains("is-open"),
    onClose: () => closeSheet()
  });
  wireSwipe({
    frame: el.artFrame,
    cover: el.art,
    when: () => !!player.store.get().current,
    onNext: () => player.next(),
    onPrevious: () => player.previous()
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) player.savePosition();
    else drawProgress(true);
    loop();
  });

  // store subscription

  function render(state, prev) {
    const cueChanged = !!prev && isCued(state) !== isCued(prev);
    if (!prev || state.current !== prev.current || cueChanged) renderTrack(state, prev && state.queue.index < prev.queue.index ? -1 : 1);
    if (!prev || state.status !== prev.status || state.error !== prev.error || cueChanged) renderStatus(state);
    if (!prev || state.shuffle !== prev.shuffle || state.repeat !== prev.repeat) renderModes(state);
    if (!prev || state.volume !== prev.volume || state.muted !== prev.muted) renderVolume(state);
    if (!prev || state.queue !== prev.queue || state.source !== prev.source || state.current !== prev.current) renderQueue(state);
    if (!prev || state.duration !== prev.duration || state.current !== prev.current) drawProgress(true);
  }

  player.store.subscribe(render);
  render(player.store.get(), null);

  return {
    openSheet,
    closeSheet,
    toggleRoom,
    syncLike,
    refresh() {
      const state = player.store.get();
      renderTrack(state);
      renderQueue(state);
    }
  };
}
