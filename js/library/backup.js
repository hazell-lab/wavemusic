// a copy of the library as a file, and adding one back. loading a backup only
// ever adds: nothing already in this browser is replaced or removed.

import { HISTORY_MAX, newPlaylistId, uniqueName } from "./library-ops.js";

const APP = "wavemusic";
const VERSION = 1;
export const BACKUP_MAX_BYTES = 10 * 1024 * 1024;

export const makeBackup = ({ library, songs, best, now = new Date() }) => ({
  app: APP,
  version: VERSION,
  savedAt: now.toISOString(),
  library,
  songs,
  needle: best
});

// the local day, so the file is named for the day the person made it
export function backupName(now = new Date()) {
  const two = (n) => String(n).padStart(2, "0");
  return "wavemusic-backup-" + now.getFullYear() + "-" + two(now.getMonth() + 1) + "-" + two(now.getDate()) + ".json";
}

// the file's contents, or an error a person can act on
export function readBackup(text) {
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    // handled below, like any other file that is not a backup
  }
  if (!data || data.app !== APP || !data.library || typeof data.library !== "object") return { error: "That file is not a WaveMusic backup." };
  if (!(data.version <= VERSION)) return { error: "That backup was made by a newer WaveMusic. Reload the page and try again." };
  return { data };
}

const newestFirst = (list) => list.sort((a, b) => b.at - a.at);
const trackIds = (playlist) => playlist.tracks.map((t) => t.id).join();

function once(list, keyOf) {
  const seen = new Set();
  return list.filter((x) => !seen.has(keyOf(x)) && seen.add(keyOf(x)));
}

// both libraries must already be clean. added says how much was new
export function mergeLibrary(mine, theirs) {
  const liked = newestFirst(once([...mine.liked, ...theirs.liked], (x) => x.id));
  const followed = once([...mine.followed, ...theirs.followed], (id) => id);
  const history = newestFirst(once([...mine.history, ...theirs.history], (x) => x.id + "@" + x.at)).slice(0, HISTORY_MAX);

  let lib = { ...mine, liked, followed, history };
  theirs.playlists.forEach((playlist) => {
    const tracks = once(playlist.tracks, (t) => t.id);
    const same = (p) => p.name.toLowerCase() === playlist.name.toLowerCase() && trackIds(p) === trackIds({ tracks });
    if (lib.playlists.some(same)) return;
    lib = { ...lib, playlists: [...lib.playlists, { ...playlist, tracks, id: newPlaylistId(lib), name: uniqueName(playlist.name, lib) }] };
  });

  const added = {
    likes: liked.length - mine.liked.length,
    playlists: lib.playlists.length - mine.playlists.length,
    artists: followed.length - mine.followed.length,
    plays: Math.max(0, history.length - mine.history.length)
  };
  return { lib, added };
}
