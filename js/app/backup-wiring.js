// the save and load buttons for a backup file on the library page

import { plural } from "../core/format.js";
import { exportFound, importFound } from "../data/found.js";
import { readBest } from "../game/needle.js";
import { BACKUP_MAX_BYTES, backupName, makeBackup, readBackup } from "../library/backup.js";
import { toast } from "../ui/overlays.js";

const NEEDLE = "needle.v1";

function sentence(added) {
  const parts = [
    [added.likes, "liked song"],
    [added.playlists, "playlist"],
    [added.artists, "artist"],
    [added.plays, "play"]
  ]
    .filter(([n]) => n)
    .map(([n, word]) => plural(n, word));
  if (!parts.length) return "";
  return "Added " + (parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] : parts[0]) + ".";
}

export function createBackup({ library, storage }) {
  function save() {
    const lib = library.store.get();
    const best = readBest(storage.read(NEEDLE, null));
    const lists = [lib.liked, lib.history, ...lib.playlists.map((p) => p.tracks)].flat().map((x) => x.id);
    if (!lists.length && !lib.playlists.length && !lib.followed.length && !Object.values(best).some(Boolean)) {
      toast("There is nothing to back up yet.");
      return;
    }
    const file = new Blob([JSON.stringify(makeBackup({ library: lib, songs: exportFound(lists), best }))], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = backupName();
    link.click();
    // the browser needs the address until it has started saving
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    toast("Saved a backup to your downloads.");
  }

  async function load(file) {
    if (file.size > BACKUP_MAX_BYTES) return toast("That file is too large to be a WaveMusic backup.");
    let text = "";
    try {
      text = await file.text();
    } catch {
      return toast("That file could not be read.");
    }
    const { data, error } = readBackup(text);
    if (error) return toast(error);

    // found songs come first, because the library drops songs it does not know
    importFound(data.songs);
    const { added, undo } = library.merge(data.library);
    const mine = readBest(storage.read(NEEDLE, null));
    const theirs = readBest(data.needle);
    const best = Object.fromEntries(Object.keys(mine).map((crate) => [crate, Math.max(mine[crate], theirs[crate])]));
    const better = Object.keys(mine).some((crate) => best[crate] > mine[crate]);
    if (better) storage.write(NEEDLE, best);

    const message = sentence(added);
    if (!message) return toast(better ? "Added your best scores. The rest was already here." : "Everything in that backup is already here.");
    toast(message, {
      action: {
        label: "Undo",
        run: () => toast(undo() ? "Your library is back as it was." : "Your library has changed since then, so nothing was undone.")
      }
    });
  }

  function choose() {
    const input = document.createElement("input");
    input.type = "file";
    input.id = "backup-file";
    input.accept = ".json,application/json";
    input.hidden = true;
    const old = document.getElementById(input.id);
    if (old) old.remove();
    input.addEventListener("change", () => {
      const [file] = input.files;
      input.remove();
      if (file) load(file);
    });
    document.body.append(input);
    input.click();
  }

  return { actions: { "save-backup": save, "load-backup": choose } };
}
