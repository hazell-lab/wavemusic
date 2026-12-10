# WaveMusic, Stages 2 and 3: structure, features and polish

This finishes the remaining items of `WAVEMUSIC_UPGRADE_ROADMAP.md` after Stage 1 (commit `21535c3`). The design direction is still **Listening Room, Refined**. The app is still vanilla ES modules with **no runtime or dev dependencies**: the new lint and the browser smoke test use only Node's built-in modules.

- **Stage 2 (structure):** P1-3, P1-4, P2-7, P2-8 and P3-3.
- **Stage 3 (features and polish):** P1-2, P2-9, P2-10, P2-11, P3-4, P3-5, P3-6, P3-7, P3-8, P3-9 and P3-10.

Two items were reviewed and deliberately left as they are (see the end).

Nothing here is committed yet.

## Stage 2: structure

### P1-3. `main.js` split (694 → 249 lines)

`main.js` now only composes the app: stores, player, router, page rendering, store subscriptions and global wiring. The rest moved into `js/app/`:

| Module | Holds |
| --- | --- |
| `actions.js` | the `ACTIONS` map, the delegated click listener, the track menu, queueing, Undo for removals and drag-to-reorder wiring |
| `dialogs.js` | new playlist, rename, add to playlist, confirm and shortcuts dialogs (`createDialogs({ library, router })`) |
| `search-wiring.js` | the search fields, the address and the live results region |
| `banner.js` | the loading, error and saved-previews banner |
| `offline.js` | registers the offline shell |
| `shared.js` | `songName` and `idsFrom` |

Behaviour is unchanged. The smoke test below covers the moved code paths in a real browser.

### P1-4. End-to-end smoke test (`npm run e2e`, in CI)

`tests/e2e/cdp.js` is a 180-line DevTools-protocol client built on Node 22's built-in `WebSocket`. It launches headless Chrome or Edge (or `CHROME_PATH`). `tests/e2e/smoke.e2e.js` builds and serves `dist/`, then replaces Apple with fixtures: a lookup answer, silent 30 s WAV previews and 1 px artwork. Runs are deterministic and need no network.

It covers 11 checks:

1. Home renders.
2. Play and pause.
3. Queue move button.
4. Like and its saved state.
5. Create a playlist, add through a row menu, **drag a row with a real mouse**, remove a row and undo.
6. Reload persistence, then delete the playlist.
7. The search query in the address survives a reload.
8. The decade filter.
9. The phone home screen: the button sits above the player bars, with no sideways scroll.
10. No console errors.
11. **With the server stopped**, the app still loads from the offline shell.

The test was shown to catch a real regression. Disabling the address update in `search-wiring.js` failed exactly one check, and the file was then restored.

CI (`pages.yml`) now runs **lint → unit tests → e2e (which builds `dist/`) → deploy**. In CI a missing browser fails the job. Locally the test is skipped with a message.

### P2-7. Lint without dependencies (`npm run lint`, in CI)

`scripts/lint.js` runs `node --check` on every script, then reports:

- unused and duplicate imports
- unused private functions and constants (it would have caught the old `changed` helper)
- `console.log`, `debug` and `info` calls in app code
- comments that start with a capital, which breaks the house style

It has its own unit tests. It passes on all 51 files. This is lighter than ESLint, but it keeps the "no dev dependencies" promise and covers the problems the audit actually found.

### P2-8. Catalogue data separated from logic, and no more mutation

- `js/data/catalogue-data.js` holds only the data. `catalogue.js` holds lookups and queries and re-exports the data, so no import paths changed.
- Song objects are now frozen.
- `apple.js` keeps Apple's answers in its own maps (`TRACKS`, `ARTIST_URLS`, `ARTWORK`) behind `previewFor(id)`, `appleUrlFor(id)` and `artistUrlFor(id)`. It no longer writes `audio`, `art` and `url` onto songs, or `url` onto artists. A new lookup replaces the maps completely, so stale links from an older lookup cannot linger.
- Every reader was moved to the accessors: the player's `resolveTrack`, the unavailable check, the track menu and the artist page. `tests/apple.test.js` now asserts through the accessors and checks that the catalogue is untouched (`getSong(1).audio === undefined`, `Object.isFrozen`). These assertions are stricter than before, not weaker.

### P3-3. `uniqueName` can no longer hang

It moved into `library-ops.js` as a pure function. A base name of 58 or more characters used to loop forever, because "name 2" was always too long to be valid. The base is now shortened so the number always fits. The loop is bounded: with k playlists, one of k + 1 numbered names must be free. It is tested at the 60-character limit.

## Stage 3: features and polish

### P1-2. Search state in the address

The address now carries the search, for example `#search?q=love&type=songs`, `#category/pop?q=x` or `#search?era=2010s`.

- `router.js` gains `parseHash` and `formatHash`, which are pure and tested, plus `router.replace()`. Typing updates the address with `history.replaceState`, so it adds no history entry per keystroke, and only the results region re-renders. Focus and the caret are kept.
- Reload, Back and Forward and shared links all reproduce the search. Checked in the browser: going Back from `q=jazz&type=songs` restored `q=pop` with "Everything" selected.
- The module-level `browseState` is gone. The address is the only source of truth.

### P2-9. Richer Browse before a search

- **"Because you liked" (or "Because you played") "…"** shows up to five songs near your latest like, or your latest play if you have no likes. `songsLike()` scores songs by:
  - the same artist
  - the same genre
  - artists similar to the seed's artist
  - a release year within three years

  The chart breaks ties, and songs you've already liked are left out.
- **By decade** shows the catalogue's decades with song counts (2020s, 2010s, 2000s). They're set like the numbers on a radio dial: serif numerals with a dimmed "0s" that turns amber on hover.
- Each decade opens `#search?era=…`. The `era` filter works on songs and albums, and on artists who have a song from that decade. It combines with words, type and genre, and shows a removable amber chip.

### P2-10. Drag to reorder (playlists and Up next)

- `js/ui/reorder.js` uses Pointer Events, so it works with mouse, pen and touch. `dropIndex` is pure and tested.
- The grip replaces the row number on hover in your own playlists. On touch screens it's always shown and 44 px wide. In Up next it's a 24 px column (36 px on touch).
- The dragged row lifts, and an amber line marks where it will land. The move is announced ("Moved … to position 3."). Esc cancels.
- The grip is `aria-hidden` and outside the tab order. **Move up and Move down stay** for keyboard and screen-reader users, which satisfies WCAG 2.5.7.

### P2-11. Module preloading

The build replaces the single `modulepreload` with one for each of the 34 modules, which removes the import waterfall. Content-hashed file names were **not** added: GitHub Pages controls cache headers (about 10 minutes), and the offline shell fetches from the network first. Hashing would add an import-rewriting step for no benefit on this host. This is documented in the README.

### P3-4. Micro-interactions

- Moved queue rows slide from their old position. This uses FLIP with the Web Animations API, 260 ms, with the ease-out token, and is skipped under reduced motion.
- The like pulse, the play button press and the record spin were already added in the redesign.

### P3-5. Varied mix covers

`build-art.js` now draws mixes as alternating **cassettes** and **open reels**, in each mix's palette. Collections keep their records. The order of random draws for records was kept, so the nine collection covers are byte-for-byte the same as before. Only the six mix SVGs changed. The other covers show as modified in `git status` only because of line endings, with no content diff.

### P3-6. Seekable mini player

The 2 px progress line on the tablet and phone mini player now has an invisible range input on top, with a 20 px hit area (26 px on touch).

- It grows to 4 px on hover or drag, and shows an amber outline on keyboard focus.
- It shares the deck seek bar's handlers, labelled "Seek in the preview" with value text such as "0:18 of 0:30".
- It is disabled when nothing is loaded.

The mini player still opens with its button. No swipe gesture was added.

### P3-7. Loading sheen

A slow diagonal sheen runs across artwork while the catalogue loads (`html[data-catalogue="loading"]`) or while an image is still downloading. It is static under reduced motion.

### P3-8. `srcset` for artwork

Apple artwork now carries a `2x` candidate, capped at 1200 px, both in the initial markup and when artwork is filled in later.

### P3-9. Offline shell

`sw.js` uses a network-first strategy for the app's own files and serves the cache when the network is gone. Unknown page addresses get the app shell. Apple's previews and artwork are not intercepted.

- The build writes the precache list (every file in `dist/`) and a version taken from a content hash, and old caches are removed on activation.
- In development the list is empty and files are cached as they're fetched.
- Registration happens only in secure contexts, and a failure is ignored.
- Together with the Stage 1 saved-lookup fallback, a returning visitor can open the app offline. Previews still need the network.

### P3-10. Browser support

There is now a "Browser support" section in the README. Full support starts at:

- Chrome and Edge 111, limited by `color-mix()`
- Safari 16.4, limited by `@property`
- Firefox 121, limited by `:has()`

The README also notes `text-wrap: balance` as a refinement that older browsers simply skip.

### Small fixes found along the way

- The decade chip stretched across the whole filter grid. It now fits its label.
- `serve.js` accepts `--port 0` and prints the real port. It now serves `.woff2` as `font/woff2`, where it used to send `application/octet-stream`.
- The README said `npm run preview` serves port 5174. It's 5173, and the README is corrected.
- `setPointerCapture` is guarded so a synthetic pointer cannot throw.

## Reviewed and left as they are

- **P3-2, legacy compatibility** (`migrateLegacy`, the old route names and the `apple.v1` cache key). It still protects people upgrading from the original app, and it's covered by tests. The Stage 1 brief said to keep it unless removal is proven safe, and that can't be proven without knowing who still holds old data.
- **Content-hashed file names** (part of P2-11). See the reason above.

## Remaining issues and limitations

- The smoke test ran locally in **headless Microsoft Edge 158** (Chromium). It has not yet run in CI's Google Chrome on Ubuntu, because nothing is pushed. The first CI run will confirm it.
- Not tested in Safari or Firefox, or on real touch hardware. Touch dragging was exercised with synthetic touch-type pointer events, and the real-mouse drag ran in the smoke test.
- The offline shell was verified on localhost. On GitHub Pages it will register at `/wavemusic/sw.js` with that scope. This is expected to work, because the paths are relative, but it hasn't been checked live yet.
- In development the service worker also registers on `localhost:5173`. It's network-first, so edits show up straight away. If the dev server is stopped, the last cached files are served until you unregister it in DevTools.
- Dragging does not auto-scroll a long list while you drag to its edge. Very long moves are easier with several drags or the Move buttons.
- `songsLike` is a simple heuristic over a 63-song catalogue, not a recommender.
