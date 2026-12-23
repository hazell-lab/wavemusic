// app entry: creates the stores, the player and the router, renders pages,
// and connects the app modules. the actions, dialogs, search wiring and
// banner live in js/app/.

import { createStorage, browserBackend } from "./core/storage.js";
import * as C from "./data/catalogue.js";
import { catalogueStore, loadCatalogue, artworkFor, previewFor } from "./data/apple.js";
import { restoreFound, saveFound, refreshFound } from "./data/found.js";
import { createPlayer } from "./player/player.js";
import { createLibrary } from "./library/library.js";
import { createRouter } from "./router.js";
import { injectIcons } from "./ui/icons.js";
import { hydrateArtwork, watchImages } from "./ui/artwork.js";
import { resetLists, syncTrackStates, syncUnavailable, syncLikeButtons } from "./ui/track-list.js";
import { syncRails, watchRails, railPositions, restoreRails } from "./ui/rails.js";
import { watchMorph, morphTo, whenStill } from "./ui/morph.js";
import { createPlayerUI } from "./ui/player-ui.js";
import { toast, announce, undoLast, closeMenu, wireMenu, wireDialog } from "./ui/overlays.js";
import { wireKeyboard, createShortcutSetting } from "./ui/keyboard.js";
import * as home from "./views/home.js";
import * as browse from "./views/browse.js";
import { renderLibrary, renderLiked, renderRecent, renderMine } from "./views/library.js";
import { renderAlbum, renderArtist, renderCollection } from "./views/detail.js";
import { renderAppleAlbum, renderAppleArtist } from "./views/apple.js";
import { renderNeedle } from "./views/needle.js";
import { renderShared } from "./views/shared.js";
import { createSharedSongs } from "./data/shared-songs.js";
import { readShared } from "./library/share-link.js";
import { createBackup } from "./app/backup-wiring.js";
import { appleIdOf, createApplePages } from "./data/apple-pages.js";
import { createDialogs } from "./app/dialogs.js";
import { createActions } from "./app/actions.js";
import { wireSearch } from "./app/search-wiring.js";
import { wireNeedle } from "./app/needle-wiring.js";
import { share } from "./app/shared.js";
import { createBanner } from "./app/banner.js";
import { createPlaces } from "./app/places.js";
import { registerOffline } from "./app/offline.js";

injectIcons();

const storage = createStorage(browserBackend());
restoreFound(storage);
const library = createLibrary({
  storage,
  isSong: (id) => !!C.getSong(id),
  isArtist: (id) => !!C.getArtist(id)
});

const isUnavailable = (id) => catalogueStore.get().status === "ready" && !previewFor(id);

function resolveTrack(id) {
  const song = C.getSong(id);
  if (!song) return null;
  return {
    id: song.id,
    title: song.title,
    artist: C.artistName(song),
    album: C.albumTitle(song),
    src: previewFor(song.id),
    artwork: [256, 512]
      .map((size) => ({ src: artworkFor(song.cover, size), sizes: size + "x" + size, type: "image/jpeg" }))
      .filter((a) => a.src)
  };
}

const player = createPlayer({
  audio: document.getElementById("audio"),
  resolveTrack,
  catalogue: catalogueStore,
  storage,
  defaultList: () => C.CHART,
  onNotice: toast,
  onTrackStart(id) {
    library.recordPlay(id);
    const song = C.getSong(id);
    if (song) announce("Now playing: " + song.title + " by " + C.artistName(song));
  }
});

const view = document.getElementById("view");
const ui = createPlayerUI({ player, library, isUnavailable });

// rendering

const ROUTES = {
  home: (ctx) => home.render(ctx),
  needle: () => renderNeedle(),
  shared: (ctx, param, query) => renderShared(ctx, query),
  search: (ctx, param, query) => browse.render(ctx, "", query),
  category: (ctx, param, query) => browse.render(ctx, param, query),
  library: (ctx) => renderLibrary(ctx),
  liked: (ctx) => renderLiked(ctx),
  recent: (ctx) => renderRecent(ctx),
  mine: (ctx, param) => renderMine(ctx, param),
  playlist: (ctx, param) => renderCollection(ctx, param),
  album: (ctx, param) => (appleIdOf(param) ? renderAppleAlbum(ctx, param) : renderAlbum(ctx, param)),
  artist: (ctx, param) => (appleIdOf(param) ? renderAppleArtist(ctx, param) : renderArtist(ctx, param))
};

// pages looked up on apple music are drawn again when the answer arrives
const applePages = createApplePages({
  async onChange(kind, param) {
    await whenStill();
    const route = router.current;
    if (route.name !== kind || route.param !== param) return;
    router.refresh();
    sayApplePage();
  }
});
const sharedSongs = createSharedSongs({
  async onChange() {
    await whenStill();
    if (router.current.name !== "shared") return;
    router.refresh();
    sayApplePage();
  }
});
// a built-in record or artist drawn before apple's links arrived gets its buttons to them
async function addAppleLinks() {
  const drawn = router.current;
  if (!drawn || (drawn.name !== "album" && drawn.name !== "artist") || appleIdOf(drawn.param)) return;
  await whenStill();
  const route = router.current;
  if (route.name === drawn.name && route.param === drawn.param) router.refresh();
}
const wantPage = (route, options) => {
  if (route.name === "album" || route.name === "artist") applePages.want(route.name, route.param, options);
  if (route.name === "shared") sharedSongs.want(readShared(route.query).ids, options);
};

// these pages change after they open, which only shows on screen unless it is said
function sayApplePage() {
  const problem = view.querySelector(".empty-title");
  const meta = view.querySelector(".hero-meta");
  if (view.querySelector(".apple-note")) announce("Loading from Apple Music");
  else if (problem) announce(problem.textContent + (view.querySelector('[data-action="retry-page"]') ? " There is a Try again button." : ""));
  else if (meta) announce("Loaded. " + meta.textContent);
}

const NAV_GROUP = { home: "home", needle: "needle", search: "search", category: "search", library: "library", liked: "library", recent: "library", mine: "library" };

function context() {
  const state = player.store.get();
  return {
    lib: library.store.get(),
    library,
    page: applePages.get,
    shared: sharedSongs.status,
    apple: (query) => (search ? search.apple(query) : { status: "loading", ids: [] }),
    track: { isLiked: library.isLiked, currentId: state.current, status: state.status, isUnavailable }
  };
}

// a selector that finds "the same" control again after a re-render
function focusKey(el) {
  if (!el || el === document.body || !view.contains(el)) return null;
  if (el.id) return "#" + CSS.escape(el.id);
  if (el.matches("[data-focus-target]")) return "[data-focus-target]";
  if (el.type === "radio") return 'input[name="' + CSS.escape(el.name) + '"][value="' + CSS.escape(el.value) + '"]';
  const parts = ["action", "id", "list", "pos", "key"]
    .filter((k) => el.dataset[k] !== undefined)
    .map((k) => "[data-" + k + '="' + CSS.escape(el.dataset[k]) + '"]');
  if (parts.length) return parts.join("");
  if (el.getAttribute("href")) {
    // one page can link to the same place twice, so say which part of it
    const list = el.closest("ol[data-list]");
    const part = list ? 'ol[data-list="' + CSS.escape(list.dataset.list) + '"] ' : el.closest("[id]") !== view ? "#" + CSS.escape(el.closest("[id]").id) + " " : "";
    return part + 'a[href="' + CSS.escape(el.getAttribute("href")) + '"]';
  }
  return null;
}

// when a row has gone, such as a song that was just unliked, the same button on
// the row that took its place is the nearest thing to where focus was
function rowSpot(el) {
  const row = el && view.contains(el) && el.closest(".track[data-pos]");
  if (!row || !el.dataset.action) return null;
  const list = row.closest("ol[data-list]").dataset.list;
  return () => {
    const rows = view.querySelectorAll('ol[data-list="' + CSS.escape(list) + '"] .track');
    const next = rows[Math.min(Number(row.dataset.pos), rows.length - 1)];
    return next ? next.querySelector('[data-action="' + CSS.escape(el.dataset.action) + '"]') : null;
  };
}

function markCachedImages(root) {
  root.querySelectorAll("img").forEach((img) => {
    if (img.complete && img.naturalWidth) img.classList.add("is-loaded");
  });
}

let search = null;
let needle = null;

const places = createPlaces({ history: window.history, session: window.sessionStorage });
const firstPlace = places.start();

const placeNow = () => ({
  y: window.scrollY,
  rails: [...railPositions(view)],
  focus: focusKey(document.activeElement)
});

const router = createRouter({
  routes: ROUTES,
  fallback: "home",
  onRender(route, options) {
    const back = options.initial ? firstPlace : options.refresh ? null : places.move(placeNow());
    closeMenu(false);
    if (options.isNew && !options.initial) ui.closeSheet({ restoreFocus: false });
    if (options.isNew && !options.initial && !options.refresh) morphTo(view, (travelling) => renderPage(route, options, travelling, back));
    else renderPage(route, options, false, back);
  }
});

// travelling is true when the clicked cover is moving to its place on the new page.
// back is where this page was left, when it is being returned to
function renderPage(route, options, travelling, back) {
  const keep = options.refresh || options.preserveFocus;
  const key = keep ? focusKey(document.activeElement) : null;
  const nearby = keep ? rowSpot(document.activeElement) : null;
  const scroll = window.scrollY;
  const rails = keep ? railPositions(view) : new Map(options.isNew && back ? back.rails : []);

  resetLists();
  const out = ROUTES[route.name](context(), route.param, route.query || {});
  view.innerHTML = String(out.html);
  document.title = out.title + " · WaveMusic";
  hydrateArtwork(view);
  markCachedImages(view);
  restoreRails(view, rails);
  syncRails(view);
  const now = player.store.get();
  syncTrackStates(view, { currentId: now.current, status: now.status });
  updateNav(route.name);
  if (search) search.onRender(route);
  if (needle) needle.onRender(route);
  wantPage(route);
  if (route.unknown) toast("That page does not exist, so here is Listen.");

  if (keep) {
    window.scrollTo(0, scroll);
    const again = key && (view.querySelector(key) || (nearby && nearby()));
    if (again) again.focus({ preventScroll: true });
    // the focused control disappeared, so land on the page heading
    else if (key) (view.querySelector("[data-focus-target]") || view).focus({ preventScroll: true });
  } else if (options.isNew) {
    view.classList.toggle("is-travelling", travelling);
    view.classList.remove("view-enter");
    void view.offsetWidth;
    view.classList.add("view-enter");
    window.scrollTo(0, back ? back.y : 0);
    if (!options.initial) {
      // coming back, focus returns to the link that was followed
      const target = (back && back.focus && view.querySelector(back.focus)) || (options.focus && view.querySelector(options.focus)) || view.querySelector("[data-focus-target]") || view;
      target.focus({ preventScroll: true });
    }
    // the search page says its own results
    if (["album", "artist", "shared"].includes(route.name) && view.querySelector('.apple-note, [data-action="retry-page"]')) sayApplePage();
  } else if (options.focus) {
    // same page with a new query, such as a reset search
    const target = view.querySelector(options.focus);
    if (target) target.focus({ preventScroll: true });
  }
}

function updateNav(name) {
  const group = NAV_GROUP[name] || "";
  document.querySelectorAll("[data-nav]").forEach((link) => {
    if (link.dataset.nav === group) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

// app modules

search = wireSearch({ view, router, context, markCachedImages });
needle = wireNeedle({ player, library, storage, context, markCachedImages, share });
const shortcutSetting = createShortcutSetting(storage);
const dialogs = createDialogs({ library, router, shortcutSetting });
createActions({ view, player, library, router, ui, dialogs, search, storage, isUnavailable, retryPage: () => wantPage(router.current, { again: true }), needle, backup: createBackup({ library, storage }) });
const renderBanner = createBanner(document.getElementById("catalogue-banner"));

// store subscriptions

// a found song is saved as soon as the library or the queue holds it
library.store.subscribe((next) =>
  saveFound(storage, [next.liked, next.history, ...next.playlists.map((p) => p.tracks)].flat().map((x) => x.id))
);
player.store.subscribe((next, prev) => {
  if (next.queue !== prev.queue) saveFound(storage, next.queue.entries.map((entry) => entry.id));
});

player.store.subscribe((next, prev) => {
  if (next.current !== prev.current || next.status !== prev.status) {
    syncTrackStates(view, { currentId: next.current, status: next.status });
  }
});

library.store.subscribe((next, prev) => {
  syncLikeButtons(document, library.isLiked);
  ui.syncLike();
  const route = router.current;
  if (!route) return;
  const affects =
    route.name === "library" ||
    route.name === "mine" ||
    (route.name === "liked" && next.liked !== prev.liked) ||
    (route.name === "recent" && next.history !== prev.history) ||
    (route.name === "artist" && next.followed !== prev.followed) ||
    // the "because you liked" shelf on the browse start page
    (route.name === "search" && !browse.browseQuery(route.query).q && next.liked !== prev.liked);
  if (affects) router.refresh();
});

catalogueStore.subscribe((next, prev) => {
  renderBanner(next);
  document.documentElement.dataset.catalogue = next.status;
  if (next.status === "ready" && prev.status !== "ready") {
    hydrateArtwork(document);
    syncUnavailable(view, isUnavailable);
    ui.refresh();
    addAppleLinks();
  }
});

// global wiring

watchImages(document);
watchRails(view);
watchMorph(view);
markCachedImages(document);
wireMenu();
wireDialog();
wireKeyboard({
  player,
  setting: shortcutSetting,
  onShortcuts: dialogs.shortcuts,
  onSearch() {
    const input = document.getElementById("search-input") || document.getElementById("top-search");
    if (input && input.offsetParent !== null) input.focus();
    else router.go("#search");
  },
  onQueue: () => ui.openSheet(),
  onRoom: () => ui.toggleRoom(),
  onUndo: undoLast,
  onGame: needle.onKey,
  onMute() {
    player.toggleMute();
    announce(player.store.get().muted ? "Sound off" : "Sound on");
  },
  onEscape() {
    const menu = document.getElementById("menu");
    if (!menu.hidden) return closeMenu(true);
    if (document.getElementById("dialog").open) return;
    ui.closeSheet();
  }
});

player.setMediaHandlers();

window.addEventListener("pagehide", () => {
  player.savePosition();
  places.save(placeNow());
  library.flush();
});
window.addEventListener("online", () => {
  const state = catalogueStore.get();
  if (state.status === "error" || state.savedAt) loadCatalogue({ storage });
});

router.start();
player.restore((id) => !!C.getSong(id));
loadCatalogue({ storage });
refreshFound({ storage });
registerOffline();
