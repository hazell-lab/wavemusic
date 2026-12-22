// small helpers the app modules share

import * as C from "../data/catalogue.js";
import { toast } from "../ui/overlays.js";

// the song ids in an element's data-ids, keeping only real songs
export const idsFrom = (el) => (el.dataset.ids || "").split(",").map(Number).filter((id) => C.getSong(id));

// share the page through the system, or copy its link where that is missing
export async function share(text = "", { url = location.href, title = document.title, copied = text ? "Score and link copied to the clipboard." : "Link copied to the clipboard." } = {}) {
  try {
    if (navigator.share) {
      await navigator.share({ title, url, ...(text && { text }) });
      return;
    }
    await navigator.clipboard.writeText(text ? text + " " + url : url);
    toast(copied);
  } catch (err) {
    if (err && err.name === "AbortError") return;
    toast("Could not share automatically. " + (url === location.href ? "Copy the address bar instead." : "Your browser did not allow it."));
  }
}

// a song title in quotes for messages, or "Track" when the id is unknown
export function songName(id) {
  const song = C.getSong(id);
  return song ? "“" + song.title + "”" : "Track";
}
