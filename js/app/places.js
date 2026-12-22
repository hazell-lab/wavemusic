// remembers where each visited page was left, so back, forward and a reload
// return to the same spot. pages are redrawn on every visit, which is why the
// browser cannot do this by itself. each history entry gets its own key.

const SAVED = "wavemusic.place";

const makeKey = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function createPlaces({ history, session, newKey = makeKey }) {
  const places = new Map();
  let current = null;

  function mark() {
    current = newKey();
    history.replaceState({ ...history.state, place: current }, "");
  }

  return {
    // call once at startup. gives the saved place back after a reload
    start() {
      if ("scrollRestoration" in history) history.scrollRestoration = "manual";
      const key = history.state && history.state.place;
      if (!key) {
        mark();
        return null;
      }
      current = key;
      try {
        const saved = JSON.parse(session.getItem(SAVED));
        return saved && saved.key === key ? saved.place : null;
      } catch {
        return null;
      }
    },
    // call when the address has changed but the old page is still drawn.
    // gives the place to return to, or null for a page opened fresh
    move(place) {
      if (current) places.set(current, place);
      const key = history.state && history.state.place;
      if (!key) {
        mark();
        return null;
      }
      current = key;
      return places.get(key) || null;
    },
    // call when the document is going away
    save(place) {
      try {
        session.setItem(SAVED, JSON.stringify({ key: current, place }));
      } catch {
        // private windows can refuse storage; a reload then starts at the top
      }
    }
  };
}
