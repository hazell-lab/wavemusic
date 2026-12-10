// small helpers the app modules share

import * as C from "../data/catalogue.js";

// the song ids in an element's data-ids, keeping only real songs
export const idsFrom = (el) => (el.dataset.ids || "").split(",").map(Number).filter((id) => C.getSong(id));

// a song title in quotes for messages, or "Track" when the id is unknown
export function songName(id) {
  const song = C.getSong(id);
  return song ? "“" + song.title + "”" : "Track";
}
