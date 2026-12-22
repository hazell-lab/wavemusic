// every user action, keyed by the data-action of the control that runs it.
// one delegated click listener on the document dispatches to them.

import { plural } from "../core/format.js";
import * as C from "../data/catalogue.js";
import { appleUrlFor, loadCatalogue } from "../data/apple.js";
import { getList } from "../ui/track-list.js";
import { toast, announce, openMenu } from "../ui/overlays.js";
import { wireReorder } from "../ui/reorder.js";
import { scrollRail } from "../ui/rails.js";
import { shareHash, SHARE_MAX } from "../library/share-link.js";
import { idsFrom, songName, share } from "./shared.js";

export function createActions({ view, player, library, router, ui, dialogs, search, storage, isUnavailable, retryPage, needle, backup }) {
  function playFromList(listId, pos) {
    const list = getList(listId);
    if (!list) return;
    const id = list.ids[pos];
    if (isUnavailable(id)) {
      toast(songName(id) + " has no preview available.");
      return;
    }
    player.playList(list.ids, pos, list.source);
  }

  function queueIds(ids, where) {
    if (!ids.length) return;
    const wasEmpty = !player.store.get().queue.entries.length;
    if (where === "next") player.playNext(ids);
    else player.addToQueue(ids);
    if (wasEmpty) return;
    const label = ids.length === 1 ? songName(ids[0]) : plural(ids.length, "track");
    toast(where === "next" ? label + " will play next." : label + " added to the queue.");
  }

  function removeFromPlaylist(playlistId, pos, songId) {
    const removed = library.removeTrackAt(playlistId, pos);
    toast("Removed " + songName(songId) + ".", {
      action: removed && {
        label: "Undo",
        run: () => {
          library.insertTrackAt(playlistId, pos, removed);
          announce("Put " + songName(songId) + " back.");
          // the undo button has gone, so focus the restored row instead, unless
          // another page has been opened since
          requestAnimationFrame(() => {
            const route = router.current;
            if (!route || route.name !== "mine" || route.param !== playlistId) return;
            const row = view.querySelector('.track[data-pos="' + pos + '"] .track-main');
            if (row) row.focus();
          });
        }
      }
    });
  }

  function trackMenuItems(songId, { listId = null, pos = -1 } = {}) {
    const song = C.getSong(songId);
    if (!song) return [];
    const list = listId ? getList(listId) : null;
    const items = [
      { label: "Play next", icon: "queueNext", run: () => queueIds([songId], "next") },
      { label: "Add to queue", icon: "listPlus", run: () => queueIds([songId], "end") },
      { label: "Add to playlist…", icon: "plus", run: () => dialogs.addToPlaylist([songId]) },
      "separator"
    ];
    const album = C.albumHref(song);
    if (album) items.push({ label: C.albumTitle(song) === "Single" ? "Go to single" : "Go to album", icon: "album", run: () => router.go(album) });
    const artist = C.artistHref(song);
    items.push({ label: artist.startsWith("#artist") ? "Go to artist" : "More by " + song.by, icon: "user", run: () => router.go(artist) });
    items.push({ label: "Find lyrics on Genius", icon: "lyrics", run: () => window.open(C.lyricsUrlFor(songId), "_blank", "noopener") });
    const url = appleUrlFor(songId);
    if (url) items.push({ label: "Open in Apple Music", icon: "externalLink", run: () => window.open(url, "_blank", "noopener") });
    if (list && list.playlistId) {
      const count = list.ids.length;
      items.push(
        "separator",
        { label: "Move up", icon: "arrowUp", disabled: pos <= 0, run: () => library.moveTrack(list.playlistId, pos, pos - 1) },
        { label: "Move down", icon: "arrowDown", disabled: pos >= count - 1, run: () => library.moveTrack(list.playlistId, pos, pos + 1) },
        { label: "Remove from this playlist", icon: "trash", run: () => removeFromPlaylist(list.playlistId, pos, songId) }
      );
    }
    return items;
  }

  // focus a queue control again after the queue re-rendered
  function refocusQueue(selector) {
    requestAnimationFrame(() => {
      const target = document.querySelector(selector);
      if (target) target.focus();
    });
  }

  const ACTIONS = {
    ...needle.actions,
    ...backup.actions,
    "play-ids": (el) => {
      const ids = idsFrom(el);
      if (ids.length) player.playList(ids, 0, el.dataset.source || "WaveMusic", el.dataset.shuffle ? { shuffle: true } : {});
    },
    "play-list": (el) => playFromList(el.dataset.list, Number(el.dataset.pos)),
    "queue-ids": (el) => queueIds(idsFrom(el), "next"),
    "toggle-play": () => player.togglePlay(),
    "rail-scroll": (el) => scrollRail(el),
    next: () => player.next(),
    prev: () => player.previous(),
    shuffle: () => announce(player.toggleShuffle() ? "Shuffle on" : "Shuffle off"),
    repeat: () => announce({ off: "Repeat off", all: "Repeat all", one: "Repeat one track" }[player.cycleRepeat()]),
    mute: () => player.toggleMute(),
    like: (el) => {
      const id = Number(el.dataset.id);
      if (!C.getSong(id)) return;
      const on = library.toggleLike(id);
      toast(on ? "Added " + songName(id) + " to Liked songs." : "Removed " + songName(id) + " from Liked songs.");
    },
    follow: (el) => {
      const on = library.toggleFollow(el.dataset.id);
      const artist = C.getArtist(el.dataset.id);
      toast(on ? "Following " + artist.name + "." : "Unfollowed " + artist.name + ".");
    },
    "track-menu": (el) => {
      const list = getList(el.dataset.list);
      const pos = Number(el.dataset.pos);
      if (!list) return;
      const song = C.getSong(list.ids[pos]);
      openMenu(el, trackMenuItems(list.ids[pos], { listId: el.dataset.list, pos }), "Options for " + (song ? song.title : "track"));
    },
    "deck-menu": (el) => {
      const id = player.store.get().current;
      if (id) openMenu(el, trackMenuItems(id), "Options for the current track");
    },
    "deck-add-to-playlist": () => {
      const id = player.store.get().current;
      if (id) dialogs.addToPlaylist([id]);
    },
    "add-ids-to-playlist": (el) => dialogs.addToPlaylist(idsFrom(el)),
    "queue-jump": (el) => player.jumpTo(el.dataset.key),
    "queue-move": (el) => {
      const key = el.dataset.key;
      player.moveInQueue(key, Number(el.dataset.to));
      // keep focus on the moved row
      refocusQueue('.queue-item[data-key="' + CSS.escape(key) + '"] [data-action="queue-move"]:not([disabled])');
    },
    "queue-remove": (el) => {
      const item = el.closest(".queue-item");
      const next = item && (item.nextElementSibling || item.previousElementSibling);
      const nextKey = next && next.dataset.key;
      player.removeFromQueue(el.dataset.key);
      requestAnimationFrame(() => {
        const target =
          (nextKey && document.querySelector('.queue-item[data-key="' + CSS.escape(nextKey) + '"] .queue-main')) ||
          document.getElementById("up-next-heading");
        if (target) {
          if (!target.hasAttribute("tabindex") && target.tagName === "H2") target.setAttribute("tabindex", "-1");
          target.focus();
        }
      });
    },
    "clear-queue": () => {
      player.clearUpNext();
      toast("Cleared the upcoming tracks.");
    },
    "open-deck": () => ui.openSheet(),
    "toggle-room": () => ui.toggleRoom(),
    "close-deck": () => ui.closeSheet(),
    "close-deck-link": () => ui.closeSheet({ restoreFocus: false }),
    "new-playlist": () => dialogs.newPlaylist(),
    "rename-playlist": (el) => {
      const playlist = library.playlist(el.dataset.id);
      if (playlist) dialogs.renamePlaylist(playlist);
    },
    "delete-playlist": (el) => {
      const playlist = library.playlist(el.dataset.id);
      if (!playlist) return;
      dialogs.confirm({
        title: "Delete “" + playlist.name + "”?",
        text: "This removes the playlist from this browser. It cannot be undone. Songs stay in the catalogue.",
        confirmLabel: "Delete playlist",
        onConfirm() {
          library.deletePlaylist(playlist.id);
          toast("Deleted “" + playlist.name + "”.");
          router.go("#library");
        }
      });
    },
    "copy-collection": (el) => {
      const collection = C.getCollection(el.dataset.id);
      if (!collection) return;
      const playlist = library.createPlaylist(library.uniqueName(collection.title), collection.tracks);
      toast("Saved as “" + playlist.name + "” in your Library.");
    },
    "share-playlist": (el) => {
      const playlist = library.playlist(el.dataset.id);
      if (!playlist) return;
      const ids = playlist.tracks.map((t) => t.id);
      const url = new URL(shareHash(playlist.name, ids), location.href).href;
      const cut = ids.length > SHARE_MAX ? " A link holds " + SHARE_MAX + " songs, so it has the first " + SHARE_MAX + "." : "";
      share("", { url, title: playlist.name + " · WaveMusic", copied: "Link to “" + playlist.name + "” copied to the clipboard." + cut });
    },
    "save-shared": (el) => {
      const playlist = library.createPlaylist(library.uniqueName(el.dataset.name), idsFrom(el));
      toast("Saved “" + playlist.name + "” to your Library.");
      router.go("#mine/" + playlist.id);
    },
    "clear-history": () =>
      dialogs.confirm({
        title: "Clear listening history?",
        text: "This removes every entry from Recently played in this browser.",
        confirmLabel: "Clear history",
        onConfirm() {
          library.clearHistory();
          toast("History cleared.");
        }
      }),
    "retry-catalogue": () => loadCatalogue({ storage }),
    share: () => share(),
    shortcuts: () => dialogs.shortcuts(),
    "retry-page": () => retryPage(),
    "jump-apple": () => search.jumpToApple(),
    "retry-apple": () => search.retryApple(),
    "clear-search": () => search.clear(),
    "reset-browse": () => search.reset(),
    skip: (el, event) => {
      event.preventDefault();
      const target = view.querySelector("[data-focus-target]") || view;
      target.focus();
    }
  };

  // drag to reorder playlist rows and the queue; move up and move down stay
  wireReorder({
    handleSelector: ".tracks-reorder .drag-handle",
    itemSelector: ".track",
    onDrop(item, from, to) {
      const list = getList(item.parentElement.dataset.list);
      if (!list || !list.playlistId) return;
      const songId = list.ids[from];
      library.moveTrack(list.playlistId, from, to);
      announce("Moved " + songName(songId) + " to position " + (to + 1) + ".");
    }
  });
  wireReorder({
    handleSelector: ".queue-item .drag-handle",
    itemSelector: ".queue-item",
    onDrop(item, from, to) {
      const state = player.store.get();
      const entry = state.queue.entries.find((e) => e.key === item.dataset.key);
      player.moveInQueue(item.dataset.key, state.queue.index + 1 + to);
      if (entry) announce("Moved " + songName(entry.id) + " to position " + (to + 1) + " in Up next.");
    }
  });

  document.addEventListener("click", (event) => {
    const el = event.target.closest("[data-action]");
    if (!el || el.tagName === "FORM") return;
    const run = ACTIONS[el.dataset.action];
    if (!run) return;
    if (el.getAttribute("aria-disabled") === "true") return;
    run(el, event);
  });

  return { ACTIONS, playFromList };
}
