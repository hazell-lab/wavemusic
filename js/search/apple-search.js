// searches all of apple music for songs. it waits for a pause in typing, drops
// answers that are no longer wanted and remembers recent ones, because apple
// only allows a small number of searches a minute.

import { SONGS } from "../data/catalogue.js";
import { remember, songFromApple } from "../data/found.js";
import { normalize } from "./search.js";

// without media=music: on an iphone apple answers that with a redirect to its
// music app, which the browser blocks. songs alone are the same list
const SEARCH_URL = "https://itunes.apple.com/search?entity=song&limit=50&term=";
const SHORTEST = 2;
const SHOWN = 25;
const KEEP = 40;
const PAUSE_MS = 500;
const TIMEOUT_MS = 12000;

const IDLE = { status: "idle", ids: [] };
const LOADING = { status: "loading", ids: [] };
const FAILED = { status: "error", ids: [] };

const keyOf = (query) => String(query || "").trim().toLowerCase().replace(/\s+/g, " ");
const BUILT_IN = new Map(SONGS.map((song) => [song.appleId, song.id]));

// apple's answer as song ids: built-in songs keep their own id, and the same
// song on several records is listed once, unless the rows are one album
export function idsFromResults(rows, { limit = SHOWN, once = true } = {}) {
  const seen = new Set();
  const ids = [];
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const song = songFromApple(row);
    if (!song) return;
    const name = normalize(song.title) + "|" + normalize(song.by);
    // names in other scripts normalise to nothing, so those go by id
    const same = /^\||\|$/.test(name) ? String(song.id) : name;
    if ((once && seen.has(same)) || ids.length >= limit) return;
    seen.add(same);
    const own = BUILT_IN.get(song.id);
    if (!own) remember(song);
    ids.push(own || song.id);
  });
  return ids;
}

export function createAppleSearch({ onChange, fetchImpl = (...args) => globalThis.fetch(...args), pause = PAUSE_MS }) {
  const answers = new Map();
  let wanted = "";
  let timer = null;
  let request = null;

  function settle(key, answer) {
    answers.delete(key);
    answers.set(key, answer);
    if (answers.size > KEEP) answers.delete(answers.keys().next().value);
    if (key === wanted) onChange();
  }

  async function run(key) {
    const mine = new AbortController();
    request = mine;
    const limit = setTimeout(() => mine.abort(), TIMEOUT_MS);
    try {
      const response = await fetchImpl(SEARCH_URL + encodeURIComponent(key), { signal: mine.signal });
      if (!response.ok) throw new Error("Apple Music search failed (" + response.status + ")");
      const data = await response.json();
      settle(key, { status: "ready", ids: idsFromResults(data && data.results) });
    } catch {
      // a search dropped for a newer one says nothing about this query
      if (request === mine) settle(key, FAILED);
    } finally {
      clearTimeout(limit);
      if (request === mine) request = null;
    }
  }

  function stop() {
    clearTimeout(timer);
    const old = request;
    request = null;
    if (old) old.abort();
  }

  return {
    // what is known now, without asking for anything
    get(query) {
      const key = keyOf(query);
      if (key.length < SHORTEST) return IDLE;
      return answers.get(key) || LOADING;
    },
    // ask for these words, or for nothing when they are empty
    want(query, { now = false } = {}) {
      const key = keyOf(query);
      if (key === wanted && !now) return;
      if (key !== wanted) stop();
      wanted = key;
      const known = answers.get(key);
      if (key.length < SHORTEST || (known && known.status === "ready") || request) return;
      if (known) answers.delete(key);
      clearTimeout(timer);
      timer = setTimeout(() => run(key), now ? 0 : pause);
    }
  };
}
