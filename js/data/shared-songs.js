// looks up the songs of a shared playlist that this browser does not know yet

import { getSong } from "./catalogue.js";
import { remember, songFromApple } from "./found.js";

const LOOKUP_URL = "https://itunes.apple.com/lookup?id=";
const PER_LOOKUP = 100;
const TIMEOUT_MS = 12000;

export const unknownIds = (ids) => ids.filter((id) => !getSong(id));

export function createSharedSongs({ onChange, fetchImpl = (...args) => globalThis.fetch(...args) }) {
  const answers = new Map();

  async function load(ids) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      for (let i = 0; i < ids.length; i += PER_LOOKUP) {
        const response = await fetchImpl(LOOKUP_URL + ids.slice(i, i + PER_LOOKUP).join(","), { signal: controller.signal });
        if (!response.ok) return "error";
        const data = await response.json();
        (Array.isArray(data.results) ? data.results : []).forEach((row) => {
          const song = songFromApple(row);
          if (song && ids.includes(song.id)) remember(song);
        });
      }
      return "ready";
    } catch {
      return "error";
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    // ready also when apple answered without some of them
    status: (ids) => (unknownIds(ids).length ? answers.get(ids.join()) || "loading" : "ready"),
    async want(ids, { again = false } = {}) {
      const key = ids.join();
      const missing = unknownIds(ids);
      if (!missing.length || (answers.has(key) && !(again && answers.get(key) === "error"))) return;
      answers.set(key, "loading");
      if (again) onChange();
      answers.set(key, await load(missing));
      onChange();
    }
  };
}
