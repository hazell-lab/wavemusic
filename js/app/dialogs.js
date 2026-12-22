// the app's dialogs: naming a playlist, picking a playlist, confirming a
// destructive step and listing the keyboard shortcuts

import { html, raw } from "../core/dom.js";
import { plural } from "../core/format.js";
import { icon } from "../ui/icons.js";
import { toast, openDialog, closeDialog } from "../ui/overlays.js";
import { SHORTCUTS } from "../ui/keyboard.js";
import { mediaSessionSupported } from "../player/media-session.js";
import { songName } from "./shared.js";

export function createDialogs({ library, router, shortcutSetting }) {
  function nameForm({ value = "", submitLabel, ignoreId = null, onSubmit }) {
    return {
      body: html`<form class="dialog-form" id="name-form" novalidate>
        <label class="field-label" for="playlist-name">Name</label>
        <input class="field" id="playlist-name" name="name" type="text" maxlength="60" value="${value}" autocomplete="off" required
          aria-describedby="name-error" autofocus>
        <p class="field-error" id="name-error" aria-live="polite"></p>
        <div class="dialog-actions">
          <button class="btn" type="button" data-dialog-close>Cancel</button>
          <button class="btn btn-primary" type="submit">${submitLabel}</button>
        </div>
      </form>`,
      onOpen(dialog) {
        const form = dialog.querySelector("#name-form");
        const input = form.querySelector("input");
        input.select();
        form.addEventListener("submit", (event) => {
          event.preventDefault();
          const error = library.validateName(input.value, ignoreId);
          const out = form.querySelector("#name-error");
          out.textContent = error;
          input.setAttribute("aria-invalid", error ? "true" : "false");
          if (error) {
            input.focus();
            return;
          }
          closeDialog();
          onSubmit(input.value.trim());
        });
      }
    };
  }

  function newPlaylist(ids = []) {
    const form = nameForm({
      submitLabel: "Create",
      onSubmit(name) {
        const playlist = library.createPlaylist(name, ids);
        if (ids.length) toast("Created “" + playlist.name + "” with " + plural(ids.length, "song") + ".");
        else {
          toast("Created “" + playlist.name + "”.");
          router.go("#mine/" + playlist.id);
        }
      }
    });
    openDialog({ title: ids.length ? "New playlist with " + plural(ids.length, "song") : "New playlist", ...form });
  }

  function renamePlaylist(playlist) {
    openDialog({
      title: "Rename playlist",
      ...nameForm({
        value: playlist.name,
        submitLabel: "Save",
        ignoreId: playlist.id,
        onSubmit(name) {
          library.renamePlaylist(playlist.id, name);
          toast("Renamed to “" + name + "”.");
        }
      })
    });
  }

  function addToPlaylist(ids) {
    const playlists = library.store.get().playlists;
    const title = ids.length === 1 ? "Add " + songName(ids[0]) + " to a playlist" : "Add " + plural(ids.length, "song") + " to a playlist";
    openDialog({
      title,
      body: html`${playlists.length
          ? html`<ul class="pick-list">${playlists.map(
              (p) => html`<li><button class="pick" type="button" data-pick="${p.id}">
                <span class="pick-name">${p.name}</span><span class="pick-meta">${plural(p.tracks.length, "song")}</span></button></li>`
            )}</ul>`
          : html`<p class="dialog-text">You have no playlists yet.</p>`}
        <div class="dialog-actions">
          <button class="btn" type="button" data-dialog-close>Cancel</button>
          <button class="btn btn-primary" type="button" data-new-playlist>${raw(icon("plus"))}<span>New playlist</span></button>
        </div>`,
      onOpen(dialog) {
        dialog.querySelector(".dialog-body").addEventListener("click", (event) => {
          const pick = event.target.closest("[data-pick]");
          if (pick) {
            const playlist = library.playlist(pick.dataset.pick);
            const added = library.addTracks(pick.dataset.pick, ids);
            closeDialog();
            if (!added) toast("Already in “" + playlist.name + "”.");
            else toast("Added " + (ids.length === 1 ? songName(ids[0]) : plural(added, "song")) + " to “" + playlist.name + "”.");
            return;
          }
          if (event.target.closest("[data-new-playlist]")) newPlaylist(ids);
        });
      }
    });
  }

  function confirm({ title, text, confirmLabel, onConfirm }) {
    openDialog({
      title,
      body: html`<p class="dialog-text">${text}</p>
        <div class="dialog-actions">
          <button class="btn" type="button" data-dialog-close autofocus>Cancel</button>
          <button class="btn btn-danger" type="button" data-confirm>${confirmLabel}</button>
        </div>`,
      onOpen(dialog) {
        dialog.querySelector("[data-confirm]").addEventListener("click", () => {
          closeDialog();
          onConfirm();
        });
      }
    });
  }

  function shortcuts() {
    openDialog({
      title: "Keyboard shortcuts",
      body: html`<label class="switch"><input type="checkbox" id="shortcuts-on"${shortcutSetting.on ? raw(" checked") : ""}>
          <span>Use letter and symbol shortcuts</span></label>
        <p class="dialog-text">Turn this off if voice control or stray key presses set them off. Space, the arrow keys and Esc always work.</p>
        <dl class="shortcuts">${SHORTCUTS.map(([keys, text]) => html`<div><dt><kbd>${keys}</kbd></dt><dd>${text}</dd></div>`)}</dl>
        <p class="dialog-text">Shortcuts pause while you type in a text field.${
          mediaSessionSupported() ? " Your keyboard's media keys and the system media controls also work here." : ""
        }</p>`,
      onOpen(dialog) {
        dialog.querySelector("#shortcuts-on").addEventListener("change", (event) => shortcutSetting.set(event.target.checked));
      }
    });
  }

  return { newPlaylist, renamePlaylist, addToPlaylist, confirm, shortcuts };
}
