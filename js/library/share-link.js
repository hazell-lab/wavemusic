// a playlist as a link. the name and the song ids travel in the address after
// "#", which browsers never send to a server, so nothing is uploaded.

import { formatHash } from "../router.js";
import { NAME_MAX } from "./library-ops.js";

export const SHARE_MAX = 300;

// ids are written in base 36, which keeps long links about a third shorter
export function shareHash(name, ids) {
  return formatHash("shared", "", { name, songs: ids.slice(0, SHARE_MAX).map((id) => id.toString(36)).join(".") });
}

// a link can be typed or damaged, so only whole ids are kept, each once
export function readShared(query = {}) {
  const name = String(query.name || "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX) || "Shared playlist";
  const ids = String(query.songs || "")
    .split(".")
    .filter((part) => /^[0-9a-z]{1,9}$/i.test(part))
    .map((part) => parseInt(part, 36))
    .filter((id) => id > 0);
  return { name, ids: [...new Set(ids)].slice(0, SHARE_MAX) };
}
