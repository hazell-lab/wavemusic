// hash router. routes look like #album/after-hours. the original app's
// routes (#home, #search, #playlist/x, #category/x ...) still work.
// a route can carry a query after "?", as in #search?q=love&type=songs.

// split a hash into its route name, its parameter and its query values
export function parseHash(hash) {
  const raw = String(hash || "").replace(/^#\/?/, "");
  const at = raw.indexOf("?");
  const path = at === -1 ? raw : raw.slice(0, at);
  const query = {};
  if (at !== -1) {
    new URLSearchParams(raw.slice(at + 1)).forEach((value, key) => {
      query[key] = value;
    });
  }
  let clean = path;
  try {
    clean = decodeURIComponent(path);
  } catch {
    // a broken escape is kept as typed
  }
  const [name, ...rest] = clean.split("/");
  return { name: name || "home", param: rest.join("/"), query };
}

// the reverse of parseHash. empty query values are left out
export function formatHash(name, param = "", query = {}) {
  const path = "#" + name + (param ? "/" + encodeURIComponent(param).replace(/%2F/g, "/") : "");
  const params = new URLSearchParams();
  Object.keys(query).forEach((key) => {
    const value = query[key];
    if (value != null && String(value) !== "") params.set(key, String(value));
  });
  const search = params.toString();
  return search ? path + "?" + search : path;
}

export function createRouter({ routes, fallback, onRender }) {
  let current = null;
  let nextOptions = null;

  function resolve() {
    const route = parseHash(location.hash);
    const view = routes[route.name] ? route : { name: fallback, param: "", query: {}, unknown: !!location.hash && route.name !== fallback };
    return view;
  }

  function render(options = {}) {
    const route = resolve();
    const isNew = !current || current.name !== route.name || current.param !== route.param;
    current = route;
    onRender(route, { ...options, isNew });
  }

  window.addEventListener("hashchange", () => {
    const options = nextOptions || {};
    nextOptions = null;
    render(options);
  });

  return {
    start: () => render({ initial: true }),
    refresh: (options) => render({ ...options, refresh: true }),
    // options apply to the render that this navigation causes
    go(hash, options = null) {
      if (location.hash === hash || (hash === "#home" && !location.hash)) {
        render(options || {});
        return;
      }
      nextOptions = options;
      location.hash = hash;
    },
    // change the address without rendering or adding a history entry,
    // for state the page has already shown (like a search being typed)
    replace(hash) {
      if (location.hash === hash) return;
      history.replaceState(history.state, "", hash);
      current = resolve();
    },
    get current() {
      return current;
    }
  };
}
