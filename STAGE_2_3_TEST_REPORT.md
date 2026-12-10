# WaveMusic, Stages 2 and 3: test report

Date: 11 December 2026. Base commit: `21535c3` (Stage 1), plus the uncommitted Stages 2 and 3. All results below come from runs in this session.

## Baseline

| Check | Result |
| --- | --- |
| `git status` | clean apart from the four untracked audit files |
| `npm test` | 56 tests, 56 pass |

## Automated checks (final run)

| Check | Command | Result |
| --- | --- | --- |
| Lint | `npm run lint` | "Lint passed: 51 files, no problems." |
| Unit tests | `npm test` | **68 tests, 68 pass, 0 fail** |
| Build | `npm run build` | "Built dist/ with 65 files (428 KB). All 188 local references resolve. 34 modules preloaded, offline shell fb379273a99a." |
| Browser smoke test | `npm run e2e` (headless Edge 158 on Windows) | **11 tests, 11 pass, 0 fail**, about 9 s |

### New unit tests (12)

| File | Tests |
| --- | --- |
| `router.test.js` (new) | reading routes with a query; broken escapes; `formatHash` round trip and dropping empty values |
| `search.test.js` | the decade filter alone and with words; decade counts adding up to the catalogue; `songsLike` ranking and exclusions |
| `library.test.js` | `uniqueName` numbering, including the 60-character case that used to hang |
| `reorder.test.js` (new) | `dropIndex` gaps and edges |
| `lint.test.js` (new) | clean code passes; unused or duplicate imports; an unused private helper; console calls in app code only; capitalised comments |
| `apple.test.js` (changed) | the same assertions now go through `previewFor`, `appleUrlFor` and `artistUrlFor`, plus new checks that the catalogue is never written to and songs are frozen |

### Do the tests catch what they claim?

- **Smoke test:** disabling the address update in `js/app/search-wiring.js` made "search lives in the address and survives a reload" fail (9 pass, 1 fail, on the 10-check version of the test). The file was restored, and the full run passed again.
- **Offline test:** it stops the site server before the final reload, so it can only pass if the service worker serves the page.
- **Drag test:** it uses `Input.dispatchMouseEvent` (real browser input, not synthetic DOM events). It passes only if the two rows swap both in the page and in the order it asserts.

### Smoke test checks (all pass)

1. The home page renders the chart (20 rows) and the feature.
2. "Play the chart" plays the fixture preview of the number-one song, and the deck button pauses it.
3. The queue's move button reorders Up next.
4. Liking the current song shows the pressed state and saves it.
5. Create a playlist from the deck, add a second song from an album row menu, drag row 1 below row 2 with the mouse, remove a row, press Undo in the toast, and check that the saved state matches.
6. After a reload the playlist is still there. It is then deleted with confirmation, and storage is empty.
7. Typing "weeknd" gives `#search?q=weeknd`. After a reload the field and the results come back.
8. Browse shows the decade shelf. A decade sets `era=` and shows the removable chip.
9. At 375 × 812 (mobile emulation) the main button ends above the mini player, with no sideways scroll.
10. No exceptions or `console.error` calls during the run.
11. With the server process stopped, a reload still renders the home page from the offline shell.

## Manual browser checks (built-in browser, Chromium, `npm run dev`)

**Desktop, 1440 × 900**

- The Browse start page shows "Because you liked “Blinding Lights”" (5 songs, 4 by The Weeknd and then SZA).
- The decade shelf lists 2020s (28), 2010s (27) and 2000s (8).
- The decade page `#search?era=2010s` shows "45 results from the 2010s". The chip stretched across the whole width and was fixed to fit its label.
- Mixes show alternating cassette and reel covers, and the collection covers are unchanged.
- In a playlist, the grip replaces the row number on hover. A pointer drag moved "Blinding Lights" from 1 to 3, the drop line appeared during the drag, and the announcer said "Moved “Blinding Lights” to position 3."

**Phone, 375 × 812**

- Mini seek: set to 60% while playing gives 18.4 s of a 30 s preview. The hit area is 26 px tall, the label is "Seek in the preview" and the value text is "0:18 of 0:30".
- The queue grips in the player sheet are 36 × 57 px. A touch-type pointer drag moved APT. from 1st to 3rd.
- Browse has no horizontal overflow.

**Back and forward:** going back from `#search?q=jazz&type=songs` restored `q=pop` with "Everything" selected, and showed "36 results for “pop”".

**Loading sheen:** with `data-catalogue="loading"` artwork runs the `art-sheen` animation. With `ready` it doesn't.

**Service worker:** it registered on localhost. It was unregistered afterwards and its caches were cleared.

**Console:** a `setPointerCapture` error appeared, caused by the synthetic test events. A guard was added, and later loads showed no app errors. One `ERR_QUIC_PROTOCOL_ERROR` was a transient network failure reaching Apple.

**Cleanup:** the test likes and playlists were removed, playback was paused, the viewport was reset and the dev server was stopped.

## Not tested

- The CI run on GitHub's Ubuntu runner with Google Chrome (nothing pushed).
- Safari, Firefox, and real touch devices.
- The service worker on the live GitHub Pages path (`/wavemusic/`).
- Screen-reader output with real assistive technology. Only the announcer text and ARIA attributes were checked.
