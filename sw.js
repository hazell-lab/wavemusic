// offline shell. the app's own files are fetched from the network first, so a
// new deploy shows up straight away, and the last copy is served when the
// network is gone. previews and artwork come from apple and are not cached.
// the build fills in VERSION and FILES; in development both stay empty and
// files are cached as they are fetched.

const VERSION = "dev";
const FILES = [];
const CACHE = "wavemusic-" + VERSION;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("wavemusic-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // only the app's own files; apple's previews and artwork go straight through
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request, { ignoreSearch: request.mode === "navigate" });
        if (cached) return cached;
        // a page address the cache has not seen still gets the app shell
        if (request.mode === "navigate") return (await caches.match("./")) || (await caches.match("index.html")) || Response.error();
        return Response.error();
      })
  );
});
