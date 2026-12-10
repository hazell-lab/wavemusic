// search and browse wiring. the query, type and decade live in the address
// (#search?q=love&type=songs), so typing replaces the address in place, and only
// the results region re-renders, so focus and the caret are never lost.

import { setText } from "../core/dom.js";
import { debounce } from "../core/storage.js";
import { hydrateArtwork } from "../ui/artwork.js";
import { resetLists } from "../ui/track-list.js";
import * as browse from "../views/browse.js";

const isBrowse = (route) => !!route && (route.name === "search" || route.name === "category");

export function wireSearch({ view, router, context, markCachedImages }) {
  const genreOf = (route) => (route && route.name === "category" ? route.param : "");
  const stateOf = (route) => browse.browseQuery(isBrowse(route) ? route.query : {});

  const updateResults = debounce(() => {
    const results = document.getElementById("browse-results");
    if (!results) return;
    const route = router.current;
    resetLists();
    const out = browse.renderResults(context(), genreOf(route), stateOf(route));
    results.innerHTML = String(out.html);
    setText(document.getElementById("browse-summary"), out.summary);
    hydrateArtwork(results);
    markCachedImages(results);
  }, 140);

  // keep both search fields showing the same words
  function syncInputs(value, source = null) {
    const top = document.getElementById("top-search");
    const page = document.getElementById("search-input");
    if (top && source !== top) top.value = value;
    if (page && source !== page) page.value = value;
    const clear = view.querySelector(".browse-clear");
    if (clear) clear.hidden = !value;
  }

  function setQuery(value, source) {
    const route = router.current;
    syncInputs(value, source);
    if (!isBrowse(route)) {
      router.go(browse.browseHash("", { q: value, type: "all", era: "" }), { preserveFocus: true });
      return;
    }
    router.replace(browse.browseHash(genreOf(route), { ...stateOf(route), q: value }));
    updateResults();
  }

  document.addEventListener("input", (event) => {
    const el = event.target;
    if (el.id === "top-search" || el.id === "search-input") setQuery(el.value, el);
  });

  document.addEventListener("change", (event) => {
    const el = event.target;
    if (!view.contains(el) || el.type !== "radio") return;
    const route = router.current;
    if (el.name === "type") {
      router.replace(browse.browseHash(genreOf(route), { ...stateOf(route), type: el.value }));
      updateResults.flush();
    } else if (el.name === "genre") {
      router.go(browse.browseHash(el.value, stateOf(route)), { preserveFocus: true });
    }
  });

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (form.dataset.action !== "submit-search") return;
    event.preventDefault();
    if (form.id === "browse-form") {
      updateResults.flush();
      return;
    }
    const value = document.getElementById("top-search").value;
    router.go(browse.browseHash("", { q: value, type: "all", era: "" }));
  });

  return {
    // after a page render, show the address's words in the masthead field too
    onRender(route) {
      if (isBrowse(route)) syncInputs(stateOf(route).q);
    },
    clear() {
      const input = document.getElementById("search-input");
      setQuery("", null);
      updateResults.flush();
      if (input) input.focus();
    },
    reset() {
      syncInputs("");
      router.go("#search", { focus: "#search-input" });
    }
  };
}
