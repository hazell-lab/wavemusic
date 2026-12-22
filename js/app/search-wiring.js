// search and browse wiring. the query, type and decade live in the address
// (#search?q=love&type=songs), so typing replaces the address in place, and only
// the results region re-renders, so focus and the caret are never lost.

import { setText, prefersReducedMotion } from "../core/dom.js";
import { debounce } from "../core/storage.js";
import { hydrateArtwork } from "../ui/artwork.js";
import { resetLists } from "../ui/track-list.js";
import { createAppleSearch } from "../search/apple-search.js";
import * as browse from "../views/browse.js";

const isBrowse = (route) => !!route && (route.name === "search" || route.name === "category");

export function wireSearch({ view, router, context, markCachedImages }) {
  const genreOf = (route) => (route && route.name === "category" ? route.param : "");
  const stateOf = (route) => browse.browseQuery(isBrowse(route) ? route.query : {});

  const apple = createAppleSearch({ onChange: showApple });

  // only words are searched on apple music, not a genre or a decade
  function askApple(options) {
    const route = router.current;
    const state = stateOf(route);
    apple.want(isBrowse(route) && browse.wantsApple(genreOf(route), state) ? state.q : "", options);
  }

  function showSummary(out) {
    setText(document.getElementById("browse-summary"), out.summary);
    document.getElementById("apple-jump").hidden = !out.jump;
  }

  // redraw apple's part alone, so the results above it and focus stay put
  function showApple() {
    const part = document.getElementById("apple-results");
    if (!part) return;
    const route = router.current;
    const hadFocus = part.contains(document.activeElement);
    const out = browse.renderResults(context(), genreOf(route), stateOf(route));
    part.innerHTML = String(out.apple);
    showSummary(out);
    hydrateArtwork(part);
    markCachedImages(part);
    if (hadFocus) focusApple({ preventScroll: true });
  }

  function focusApple(options) {
    const heading = document.querySelector("#apple-results h2, #apple-results .empty-title");
    if (!heading) return;
    heading.setAttribute("tabindex", "-1");
    heading.focus(options);
  }

  const updateResults = debounce(() => {
    const results = document.getElementById("browse-results");
    if (!results) return;
    const route = router.current;
    resetLists();
    const out = browse.renderResults(context(), genreOf(route), stateOf(route));
    results.innerHTML = String(out.html);
    showSummary(out);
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
    askApple();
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
      askApple();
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
      askApple({ now: true });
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
      askApple();
    },
    apple: (query) => apple.get(query),
    jumpToApple() {
      const part = document.getElementById("apple-results");
      if (part) part.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      focusApple({ preventScroll: true });
    },
    retryApple() {
      askApple({ now: true });
      showApple();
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
