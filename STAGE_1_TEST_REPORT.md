# WaveMusic, Stage 1 test report

Date: 11 December 2026. Base commit: `a821ed4`, plus uncommitted changes. All results below come from runs in this session, with the output quoted where it matters.

## Baseline (before this pass)

| Check | Result |
| --- | --- |
| `git status` | 17 modified files from the uncommitted redesign, untracked `assets/fonts/` and four audit files. Nothing unrelated was changed. |
| `npm test` | 54 tests, 54 pass, 0 fail |

## Automated checks (after)

| Check | Command | Result |
| --- | --- | --- |
| Unit tests | `npm test` | **56 tests, 56 pass, 0 fail** |
| Build and reference check (same step as CI) | `npm run build` | "Built dist/ with 56 files (402 KB). All 108 local references resolve." |
| Syntax | `node --check js/data/apple.js` | ok |

The CI workflow (`.github/workflows/pages.yml`) runs exactly `npm test` and `npm run build`. It was not run on GitHub, because nothing has been pushed.

### Stale-cache coverage (`tests/apple.test.js`)

| Case asked for | Test | Result |
| --- | --- | --- |
| Fresh cache | "a fresh cache is used without asking apple" (new): the fetch is never called, status is ready, no notice | pass |
| Expired cache, network succeeds | "an expired cache is used when the lookup fails, and replaced when it succeeds", second half: notice cleared, new preview URL used | pass |
| Expired cache, network fails | same test, first half: status ready, `savedAt` set, error message present, saved preview URL used | pass |
| No cache, network fails | "with no saved lookup at all, a failure is still an error" | pass |
| Invalid cache data | "damaged cache data is ignored, not trusted" (new): six damaged shapes. Each gives an error when Apple is down and is overwritten when Apple is back. | pass |

To check that the new test can actually fail, it was run against the committed `apple.js` from before the fix. It **failed** there ("damaged cache data is ignored, not trusted"; 6 pass, 1 fail). It passes with the fix.

## Browser checks

These ran in the Claude desktop built-in browser (Chromium) with viewport emulation, against `npm run dev` on localhost:5173. Measurements come from `getBoundingClientRect` and `getComputedStyle`.

### Mobile home layout

| Viewport | Hero art | Play the chart (top–bottom) | First fixed bar starts at | Horizontal overflow | Text under 12 px |
| --- | --- | --- | --- | --- | --- |
| 375 × 812 | 96 × 84 | 442–486 | 628 | none | none |
| 390 × 844 | 96 × 84 | 445–489 | 660 | none | none |
| 768 × 1024 | 300 × 261 | 412–456 | 888 | none | none |

At every size, the main button, the byline (ends at 426, 429 and 388) and the title are fully visible above the mini player and tab bar without scrolling. The 375 × 812 screenshot was also checked by eye.

### Tokens resolved in the page

The computed `z-index` values are: masthead 20, mini 30, tab bar 31 (on phone; `auto` on tablet, where it is hidden), sheet 50, menu 60, dialog 70, toast 80.

### Regression pass at 375 × 812

| Feature | What was done | Result |
| --- | --- | --- |
| Playback | Played the chart from the home page | audio playing from `audio-ssl.itunes.apple.com`, mini player showed 0:01 / 0:30 |
| Player sheet | Opened it from the mini player | visible, 19 songs in Up next |
| Queue | Moved the first song down | order changed (APT. → Die With A Smile first) |
| Menu over sheet | Opened "More options" inside the sheet and tested the point at its centre | the menu is on top, with 6 items |
| Dialog | Add to playlist → New playlist | modal dialog (`:modal` true), in the top layer |
| Playlists | Created "Stage 1 check" | toast "Created “Stage 1 check” with 1 song." |
| Likes | Liked from the deck | `aria-pressed` false → true, saved in `wavemusic.library.v1` |
| Search | Typed "love" | "2 results for “love”" |
| Persistence | Reloaded the page | playlist (1 song, "4 min full length"), liked song, 2 plays in history and the current track all restored |
| Row actions | Liked songs row | like 44 × 44 and more 44 × 44. The resting more icon `rgb(111,104,94)` is about 3.4:1 on the ink background, which passes 3:1 for UI components |
| Cleanup | Unliked, then Delete → "Delete playlist" | 0 playlists, and back on the library page |
| Console | Read errors after the whole pass | no messages |

Playback was paused afterwards, the test data was removed, the viewport was reset and the dev server was stopped.

### Checked in the earlier redesign pass (same session, before this pass)

These were not repeated here:

- desktop at 1440 × 900: deck Up next, record spin while playing, like pulse
- removing a playlist row with Undo, including focus returning to the restored row
- empty states
- closing the player sheet with Esc and returning focus

## Not tested

- Safari (macOS or iOS), Firefox, and real touch hardware. The safe-area insets were never non-zero.
- The stale-cache banner in a real browser during an Apple outage. It is covered by unit tests only.
- Screen-reader output with real assistive technology. Only the ARIA attributes and live-region text were inspected.
- The GitHub Actions run, because nothing has been pushed.
