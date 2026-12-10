# WaveMusic, Stage 1: foundation and high-impact improvements

Design direction: **Listening Room, Refined**. The warm-black room, paper text, Newsreader display serif, Plex Mono liner-note labels and the amber `#ffab40` signal are all kept. Nothing was rebuilt from scratch, and the app is still vanilla ES modules with no runtime dependencies.

## Where the work landed

Stage 1 was delivered in three passes. Only the first is committed.

| Pass | State | What it covers |
| --- | --- | --- |
| `a821ed4` (roadmap quick wins) | committed and deployed | Tasks 1, 2, 3 (fallback) and 6, plus the first z-index, `--signal-hover` and contrast tokens |
| UI/UX redesign (Direction A) | uncommitted | Tasks 4 and 5: self-hosted fonts, type scale, 44 px touch targets, always-visible row actions, undo toast, empty states, deck layout, record motif |
| This pass | uncommitted | Closes the gaps against this brief: cache hardening and its tests, the z-index scale under the requested names, a 12 px floor for labels, README update |

The baseline before this pass was 54 of 54 tests passing, on a working tree that already held the uncommitted redesign. No unrelated user changes were touched, and the four untracked audit files are left as they were.

## Task 1: mobile homepage

At 375 × 812 the chart number one shows as a 96 px cover beside the kicker instead of a full-width square (`a821ed4`). The title, byline and both buttons now sit above the fold.

- The mini player and tab bar reserve their height through `--mini-h` and `--tabbar-h`. `--tabbar-h` includes `env(safe-area-inset-bottom)`, and the tab bar and player sheet pad by the same inset.
- The cover keeps its square ratio. The record motif peeks out beside it.
- The composition reads like a magazine contents line: a small plate, the rank, a large serif title, then the byline.

Measured results are in the test report: the button ends 142 px above the player at 375 × 812 and 171 px above it at 390 × 844.

## Task 2: honest preview durations

The app uses one set of terms everywhere:

- **Totals** say "N min full length". `fullLength()` in `js/views/parts.js` is the single source, used by album, mix, playlist, liked songs and collection headers.
- **Album and mix headers** add "· 30-second previews".
- **Track rows** keep the real song length, because it is useful metadata. The tooltip reads "Full song length; WaveMusic plays a 30-second preview", and screen readers hear "Full length 3:30".
- **The player** shows a "30s preview" note under the seek bar and counts the preview time (0:01 / 0:30).
- **The footer and meta description** say that previews are 30 seconds and come from Apple Music.

## Task 3: stale cache fallback

`js/data/apple.js` handles the cache in this order:

1. A **fresh** cache (under 24 hours old) is used and the network is not called.
2. Otherwise it **fetches**, keeping the 12 s timeout and the offline, timeout and failure messages. A successful fetch rewrites the cache.
3. If the fetch **fails** and a saved lookup exists, the expired lookup is used. The store gets `savedAt`, and the banner says "Apple Music could not be reached, so WaveMusic is using the previews it saved on 9 Dec. Most should still play." with a **Try again** button.
4. If the fetch fails and **nothing usable** is saved, it shows the existing error state.

New in this pass, `readCache` now rejects damaged entries instead of trusting them:

- non-JSON (already handled by the storage layer)
- a value that is not an object
- `results` that is not an array
- a save time that is missing, not a number, zero or negative
- result rows with no `trackId`, which are filtered out; an entry with none left is rejected

Before this, a cache with a damaged `time` still passed as a fallback, with `savedAt: 0`. The app then ran on it with no "saved on" notice.

## Task 4: design system

- **Fonts.** Newsreader (roman 400–600 and italic 400) and IBM Plex Mono (400, 500 and 600) are self-hosted as latin-subset WOFF2 in `assets/fonts/`, about 127 KB in total. The two most-used files are preloaded. No CDN is used at runtime. Both fonts are under the SIL Open Font License 1.1: the licence texts are next to the files and the README credits them. Interface text stays on the system sans stack (`--font-ui`).
- **Metric-matched fallbacks.** "Newsreader Fallback" and "Plex Mono Fallback" use `size-adjust`, so the font swap doesn't move the layout.
- **Type tokens.**

  | Token | Value |
  | --- | --- |
  | `--text-label` | 12 px |
  | `--text-sm` | 14 px |
  | `--text-md` | 16 px |
  | `--text-lg` | 18 px |
  | `--display-s` | 24 px |
  | `--display-m` | 28–38 px |
  | `--display-l` | 42–76 px |
  | `--display-xl` | 48–104 px |

  Body text is 16 px. Secondary text such as artist names and subtitles is never under 14 px. In this pass, the last three 11 px mono labels (seek note, artist-index genre and one base label) moved to `--text-label`, so no visible text is under 12 px. The browser scan confirmed this.
- **Colour.** The palette is unchanged except where noted:
  - `--paper-3` moved from `#948c80` to `#9a9286`, so tertiary text passes AA on every ink surface.
  - `--paper-4` is for decoration only (rules and resting icons) and passes 3:1 for UI components.
  - `--signal-hover: #ffbe6b` replaces the hard-coded hover amber.
- **Z-index scale**, documented in `css/base.css`:

  | Token | Value | Used by |
  | --- | --- | --- |
  | `--z-base` | 0 | flow; local layers use `base ± 1` inside isolated boxes |
  | `--z-sticky` | 20 | masthead |
  | `--z-player` | 30 | mini player; tab bar is `player + 1` |
  | `--z-overlay` | 50 | player sheet on tablet and phone |
  | `--z-menu` | 60 | context menus |
  | `--z-dialog` | 70 | `<dialog>` fallback (modal dialogs use the top layer) |
  | `--z-toast` | 80 | toast |
  | `--z-skip` | 100 | skip link |

  The order differs from the brief's list in one place: menus sit above the overlay because the track menu opens from inside the player sheet. The browser check confirmed that the menu covers the sheet. No bare numeric `z-index` remains in the CSS.
- **Breakpoints.** These are documented in the token block. Media queries can't read custom properties, so the values are written out:
  - phone up to 719 px
  - tablet 720–1099 px, where the deck becomes a sheet
  - desktop from 1100 px
  - wide grids from 1240 px

  None of these values were changed.

## Task 5: touch targets and row actions

- Coarse pointers get 44 × 44 targets for icon buttons, row like and more buttons, queue tools, segment chips, menu items, text buttons, the seek and volume ranges, and artist-index links.
- Row actions are always visible. At rest they use `--paper-4`, they brighten to `--paper-2` on row hover or focus, and a liked heart stays amber. On phones the like button stays in the row grid. Keyboard focus rings are unchanged.
- The like button gives a short pulse when a song is liked. Reduced motion turns this off.

## Task 6: cleanup (`a821ed4`)

- Removed the unused `changed` helper from `js/core/store.js`. The local variable with the same name inside `subscribe` is a different thing and stays.
- Removed one duplicate import and one unused parameter.
- Left the legacy migration code in place.
- `main.js` was not refactored.

## Files changed in this pass

`js/data/apple.js`, `tests/apple.test.js`, `css/base.css`, `css/layout.css`, `css/player.css`, `css/views.css`, `README.md`, plus these two reports. For the redesign files, see `git status`.

## Remaining issues and limitations

- Checked only in the Chromium-based built-in browser with viewport emulation. Not tested in Safari or Firefox, or on a real phone with a notch, so the `env(safe-area-inset-bottom)` values were not exercised.
- The stale-cache banner was checked by unit tests only. Forcing an Apple outage in the browser was not attempted.
- Track rows still show the real song length. This is on purpose, but some people may still read it as the playable length. The tooltip and screen-reader text help, but there is no visible "preview" cue on each row.
- At the redesign check, two inline text links on phones were still about 40 px high: a byline artist link, and "SZA" on the home page. Text links inside a sentence are allowed by WCAG 2.5.8.
- `main.js` is still large. That refactor is left for a later stage.
- The redesign and this pass are uncommitted.

## Recommended next steps

1. Review the redesign and this pass in the browser, then commit and push them together, including `assets/fonts/`.
2. Check on iOS Safari and Firefox, focusing on safe areas, `:has()` and `backdrop-filter`.
3. Stage 2 candidates from the roadmap:
   - split `main.js` into feature controllers
   - add a lint step to CI
   - a drag handle for queue reordering
   - richer browse and discovery
   - preload the next preview
