# WaveMusic

WaveMusic is a music listening web app built with plain HTML, CSS and JavaScript modules. It has no framework and no runtime dependencies. It plays the official 30-second previews of 63 real songs, with album artwork from Apple Music through the public iTunes Search API.

The design is led by artwork and set out like a magazine: large titles, reading text and labels in one warm sans-serif (Bricolage Grotesque), and a soft sea-glass signal colour on near-black. Featured covers are drawn as record sleeves with the record peeking out, and the record turns while one of its songs plays. The player is the centre of the app. On desktop it is a permanent "deck" column beside the content. On tablet and phone it is a mini bar that opens into a full-screen sheet.

[Live demo](https://hazell-lab.github.io/wavemusic/) (serves whatever is on the `main` branch) · [Source](https://github.com/hazell-lab/wavemusic)

![WaveMusic on desktop, playing from The Chart](docs/screenshot-desktop.png)

![The listening room, with the player open across the whole window](docs/screenshot-room.png)

![Needle Drop, seven songs into a game, with a right answer marked](docs/screenshot-game.png)

<p>
  <img src="docs/screenshot-mobile.png" alt="WaveMusic on a phone, the Listen page with the mini player" width="260">
  <img src="docs/screenshot-mobile-player.png" alt="WaveMusic on a phone, the full-screen player" width="260">
</p>

---

## Contents

1. [Features](#features)
2. [Stack](#stack)
3. [Project structure](#project-structure)
4. [Install and run](#install-and-run)
5. [Build and preview](#build-and-preview)
6. [Tests](#tests)
7. [How audio works](#how-audio-works)
8. [Browser APIs used](#browser-apis-used)
9. [Keyboard shortcuts](#keyboard-shortcuts)
10. [Accessibility](#accessibility)
11. [Browser support](#browser-support)
12. [Limitations](#limitations)
13. [Credits and copyright](#credits-and-copyright)

---

## Features

**Player**
- Play and pause, previous and next, a seek bar, elapsed and total time, volume, mute, shuffle and three repeat modes (off, all, one).
- Previous restarts the track if more than 3 seconds have played, as in most players.
- Shows the track, artist, album, artwork and a live status lamp: cued, loading, playing, paused or error. Before anything plays, the deck shows the chart's number one as cued, because that is what play will start.
- Remembers the queue, track, position, volume, shuffle and repeat. After a reload the session comes back paused, at the same position.
- If a preview fails, the player says so, shows a toast and moves on to the next playable track. It stops after one full pass, so it never loops on broken tracks.
- On tablets and phones the thin progress line on the mini player is also a seek bar.
- The seek bar draws the preview's real waveform, measured in the browser once a preview plays. It is skipped on slow connections and when the browser asks to save data, and falls back to a plain bar.
- The listening room (`F`) opens the player across the whole window, lit by the cover, with the light following the music's loudness.
- On touch screens, swipe the cover to change track and pull the player down to close it.

**Queue**
- "Up next" list with play now, move up, move down and remove. Rows can also be dragged by their grip; moved rows slide into place.
- Play next, add to queue and clear up next.
- Shuffle keeps the original order, so turning shuffle off puts the queue back the way it was.

**Library and playlists** (stored in this browser)
- Like songs and follow artists.
- Create, rename and delete your own playlists. You can add songs or whole albums, remove songs (with Undo) and reorder them by dragging the grip or with Move up and Move down.
- Save any curated collection or mix as your own playlist.
- Recently played history, which you can clear.
- Share a playlist as a link. The name and songs are inside the link itself, so nothing is uploaded and no account is needed. Whoever opens it can play it and save a copy.
- Save the library as a file and load it in another browser. Loading only adds, and can be undone.
- Names are checked: they can't be empty, can't repeat and are capped at 60 characters. They are always shown escaped, so a name such as `<b>x</b>` is shown as plain text.

**Browse and search**
- Search across songs, albums, artists and collections. Matching ignores accents and case, so "rose" finds ROSÉ. Every word you type must match, and title matches rank above artist matches.
- Below the built-in results, the same search runs on all of Apple Music. Those songs play as 30-second previews and can be queued, liked and added to playlists like any other. Songs you keep are saved in this browser with their details.
- Filter by result type, by genre and by decade. Ten genre pages.
- The search, its filters and the decade live in the address (`#search?q=love&type=songs`), so a reload, Back and Forward, and a shared link all show the same results.
- Before you search, Browse offers "Because you liked" (songs near your latest like or play), the decades, the genres and every artist.

**Album and artist pages**
- Each header takes its light from the record's own palette.
- Any album or artist found on Apple Music has a page too, with every song that has a preview and the artist's albums, singles and EPs. The built-in ones link to their full versions.
- The year and genre link to that decade and that genre.
- Songs on the chart carry their place ("No. 5") in every track list outside the chart.
- Albums end with short sleeve notes: artist, release year, genre, running time and where its songs sit on the chart.
- Clear states when there is nothing to show yet, no results (with a reset button), the catalogue is still loading, or it failed to load (with a retry button).

**Needle Drop**
- A guessing game: hear two seconds of a song and pick it from four. You can ask for 4, 8 or 15 seconds, for fewer points. A round is ten songs.
- Play with every built-in song, The Chart, or your own likes once you have ten. Your best score with each is saved in this browser.
- It has its own sound, so the queue and your place in a song are left alone. Keys 1 to 4 answer, and Space replays. Songs start by themselves unless you turn on "Wait for me to press Play", which stops a screen reader from talking over them.

**Pages**
- Listen (home): the number 1 song, "pick up where you left off", The Chart (top 20), albums, singles, collections, mixes and an index of artists.
- Album, single, artist, collection, mix, genre, Library, Liked songs, Recently played and your own playlists.
- Share buttons use the system share sheet where one exists. Otherwise they copy the link.

---

## Stack

| | |
|---|---|
| Language | HTML, CSS and JavaScript (ES2022 modules) |
| Framework | None |
| Runtime dependencies | None. No CDN and no npm packages. The two typefaces are self-hosted WOFF2 files (about 127 KB in all). |
| Dev dependencies | None. The scripts, the lint and the browser smoke test use Node's built-in modules only. |
| Tests | Node's built-in test runner (`node --test`) for unit tests, plus an end-to-end smoke test that drives headless Chrome or Edge over the DevTools protocol |
| Tooling | Node 20 or newer for the scripts and unit tests, Node 22 for the smoke test. The app itself is static files. |
| Data | iTunes Lookup API: one request for all 63 track ids, cached for 24 hours. If Apple cannot be reached later, the last saved lookup is used. |

---

## Project structure

```
wavemusic/
├── .github/workflows/
│   └── pages.yml           lints, tests, builds dist/, runs the smoke test and deploys to GitHub Pages
├── .gitattributes          keeps lf line endings on every machine
├── index.html              app shell: masthead, view, player deck, mini player, tab bar, dialogs
├── sw.js                   offline shell: serves the app's own files when the network is gone
├── css/
│   ├── base.css            font faces, design tokens (colour, type scale, spacing, motion, touch size), reset, buttons, ranges, artwork, reduced motion
│   ├── layout.css          page grid, masthead, menus, dialog, toast, breakpoints
│   ├── player.css          deck, transport, queue, mini player, mobile sheet
│   └── views.css           page heads, feature, track lists, tiles, browse, library
├── js/
│   ├── main.js             creates the stores, player and router, renders pages, connects the app modules
│   ├── router.js           hash router (#home, #search?q=..., #album/<id>, ...)
│   ├── app/
│   │   ├── actions.js      every click action, the track menu and drag to reorder
│   │   ├── dialogs.js      playlist name, playlist picker, confirm and shortcuts dialogs
│   │   ├── needle-wiring.js runs Needle Drop: joins its rules, sound and page
│   │   ├── search-wiring.js keeps the search fields, the address and the results in step
│   │   ├── backup-wiring.js saves and loads a backup file
│   │   ├── banner.js       the catalogue loading, error and saved-previews banner
│   │   ├── places.js       returns to the same spot on back, forward and reload
│   │   ├── offline.js      registers the offline shell
│   │   └── shared.js       small helpers the app modules share
│   ├── core/               store, storage, formatting and safe html helpers
│   ├── data/
│   │   ├── catalogue-data.js the static data: songs, albums, artists, chart, collections, genres
│   │   ├── catalogue.js    lookups, decades and "songs like this" over that data
│   │   ├── found.js        songs found on Apple Music, saved once the library or queue holds them
│   │   ├── apple-pages.js  looks up an album or artist on Apple Music when its page is opened
│   │   ├── shared-songs.js looks up the songs of a shared playlist
│   │   └── apple.js        loads previews and artwork from the iTunes API into its own maps, with a cache
│   ├── player/
│   │   ├── audio-engine.js wraps the single <audio> element
│   │   ├── queue.js        pure queue functions (shuffle, step, move, remove)
│   │   ├── waveform.js     measures a preview's waveform and loudness from its audio
│   │   ├── media-session.js lock screen and media key integration
│   │   └── player.js       the player controller and its state
│   ├── game/               the rules of Needle Drop, and its own short-piece player
│   ├── library/            likes, follows, playlists and history (pure functions plus a store), backup files and share links
│   ├── search/             accent-insensitive search of the built-in songs, and the search of Apple Music
│   ├── ui/                 player ui, track lists, drag to reorder, menus and dialogs, icons, artwork, keyboard
│   └── views/              one module per page
├── assets/
│   ├── fonts/              Bricolage Grotesque (latin subset) with its licence
│   ├── images/             idle cover and app icon
│   └── playlists/<id>/     generated covers for collections and mixes
├── scripts/
│   ├── serve.js            static dev server
│   ├── build.js            copies the app to dist/, preloads every module, fills in the offline file list, checks every reference
│   ├── lint.js             dependency-free lint: syntax, unused and duplicate imports, unused helpers, comment style
│   └── build-art.js        regenerates the svg covers and icon
├── tests/                  unit tests and test helpers (fake audio element, memory storage)
│   └── e2e/                browser smoke test and its small DevTools protocol client
└── docs/                   screenshots
```

---

## Install and run

You need [Node.js](https://nodejs.org) 20 or newer. There is nothing to install: the project has no dependencies, so `npm install` is not needed.

```bash
npm run dev
```

Then open http://localhost:5173.

The app uses ES modules, which browsers will not load from a `file://` address, so you can't open `index.html` by double-clicking it. Any static server works, for example VS Code Live Server or `python -m http.server`.

---

## Build and preview

```bash
npm run build
```

This copies `index.html`, `sw.js`, `css/`, `js/`, `assets/` and `LICENSE` into `dist/`. There is no bundling or minifying; the browser loads the modules as they are. Two things are added on the way:

- a `modulepreload` link for every module, so the browser fetches them all at once instead of discovering imports one level at a time;
- the offline shell's file list, and a version made from a hash of every file, so a new deploy replaces the old cache.

The build then checks that every import, preload, stylesheet, script, image and collection cover it references exists. If any do not, it fails and lists them.

File names are not content-hashed. GitHub Pages sets its own short cache lifetime and the offline shell fetches from the network first, so a new deploy is picked up without renaming files.

```bash
npm run preview
```

This serves `dist/` at http://localhost:5173.

```bash
npm run art
```

This regenerates the collection and mix covers, the idle cover and the app icon.

### Deploy

Every push to `main` runs [`.github/workflows/pages.yml`](.github/workflows/pages.yml). It runs the lint and the unit tests, builds `dist/`, runs the browser smoke test against that build in the runner's Chrome, and publishes only `dist/` to GitHub Pages. If any step fails, nothing is published and the live site keeps the last good build. Pull requests run the same checks without deploying.

---

## Tests

```bash
npm test
```

109 unit tests run in Node with no browser and no dependencies. A small fake `<audio>` element and an in-memory storage stand in for the browser.

| File | What it covers |
|---|---|
| `queue.test.js` | shuffle keeps the current track first and can be undone; repeat modes; next and previous at the edges; insert, move and remove |
| `audio-engine.test.js` | status changes; a slow `play()` from an old track can't start a newer one; blocked autoplay; media errors; listener cleanup |
| `player.test.js` | play, pause and toggle; auto-skip of failed tracks with a stop after one pass; repeat one and all; restart versus previous; session save and paused restore; Media Session calls |
| `library.test.js` | likes, follows, playlist name rules, free names for saved collections (also at the 60-character limit), duplicates, reordering, undoing a removal, history limits, cleaning bad stored data, migrating old likes |
| `search.test.js` | accent and case folding, ranking, genre and decade filters, empty queries, decade counts, "songs like this", and checks that every song points at a real album, artist and genre |
| `apple-search.test.js` | reading Apple's search answers, waiting for a pause in typing, trying again after a failure, and saving found songs |
| `apple-pages.test.js` | reading Apple's albums and artists, track order, missing and failed pages, and looking each page up once |
| `backup.test.js` | share links, reading and adding a backup, undoing it, refusing damaged files and links that do not lead to Apple |
| `needle.test.js` | Needle Drop's choices, points and rounds, swapping a song that will not play, and stopping the sound on time |
| `router.test.js` | reading and writing routes with a query, broken escapes |
| `places.test.js` | going back, going forward and reloading return to where a page was left |
| `waveform.test.js` | measuring loudness, silence, fetching a preview once, and failing or slow connections giving a plain bar |
| `reorder.test.js` | where a dragged row lands |
| `lint.test.js` | the lint catches unused and duplicate imports, unused helpers, console calls and capitalised comments, and passes clean code |
| `apple.test.js` | artwork sizing, applying API results without touching the catalogue, caching them, a failed request turning into an error state, falling back to an expired cache when Apple cannot be reached, skipping the request while the cache is fresh, and ignoring damaged cache data |

```bash
npm run lint
npm run e2e
```

`npm run lint` checks every script for syntax errors, unused or duplicate imports, unused private helpers, `console.log` in app code and capitalised comments.

`npm run e2e` builds `dist/`, serves it and drives a headless Chrome or Edge through the DevTools protocol, with no packages to install. Apple is replaced by fixtures (a lookup answer, silent previews and blank artwork), so the run is the same every time and needs no network. It plays the chart and pauses, reorders the queue, likes a song, creates a playlist, drags a row with a real mouse, removes a row and undoes it, reloads to check persistence, deletes the playlist, searches and reloads with the query in the address, filters by decade, checks an album page's decade link, chart marks and sleeve notes, checks the cued deck, draws a waveform, opens and leaves the listening room, opens a page from its cover, goes back to the same spot, checks reduced motion, checks the phone home screen, swipes to the next track and pulls the player closed, turns the phone on its side, checks the console stays clean, and finally stops the server and reloads to prove the offline shell works. It needs Node 22 or newer; set `CHROME_PATH` if your browser is installed somewhere unusual.

Layout and visual details were also checked by hand in the browser at desktop, tablet and phone sizes.

---

## How audio works

- There is one `<audio>` element for the whole app, so two songs can never play at once.
- Every load gets a token. Events and `play()` promises from an older load are ignored, so a slow network response can't start or show the wrong track.
- Blocked autoplay (`NotAllowedError`) leaves the player paused with the track ready, and a toast asks you to press play. This happens, for example, when a restored session tries to resume.
- Media errors (network, decode, unsupported source) set the error state and show a message, and the player skips to the next track that can play.
- The progress bar is updated with `requestAnimationFrame` only while audio is playing and the page is visible. It is drawn straight to the DOM, so playback never re-renders the page.
- The seek bar previews while you drag and seeks when you let go.
- The position is saved when you pause or change track, when the tab is hidden and when the page closes.
- The app waits for the catalogue (preview URLs) before it plays anything. Tracks that Apple doesn't return are marked unavailable and are skipped.

---

## Browser APIs used

| API | Used for |
|---|---|
| `HTMLAudioElement` | playback, seeking, volume and mute |
| Media Session | lock screen and notification metadata with artwork, play/pause/next/previous/seek handlers, playback state and position |
| Page Visibility (`visibilitychange`) | pausing the progress loop when the tab is hidden, saving the position |
| `localStorage` | session, library and API cache, all under the `wavemusic.` prefix. If storage is blocked or full, the app keeps working in memory for that visit. |
| `fetch` + `AbortController` | the catalogue request, with a 12-second timeout |
| `<dialog>` | modal dialogs with native focus trapping |
| `inert` | makes the page behind the mobile player sheet unreachable |
| Web Share / Clipboard | share buttons |
| `matchMedia` | sheet layout and `prefers-reduced-motion` |
| History (`replaceState`) | keeping the search in the address while you type, without adding history entries |
| Pointer Events | dragging rows to reorder them, with mouse, pen or touch |
| Service Worker + Cache Storage | the offline shell |
| Web Animations | the slide when queue rows move |

---

## Keyboard shortcuts

Press `?` in the app to see this list.

| Key | Action |
|---|---|
| Space or K | Play or pause |
| Shift + → / Shift + ← | Next track / previous track or restart |
| → / ← | Seek forward or back 5 seconds |
| M | Mute or unmute |
| S | Shuffle on or off |
| R | Cycle repeat: off, all, one |
| Q | Open the player and queue |
| F | Open or leave the listening room |
| / | Search |
| Ctrl + Z | Undo a removal, for 30 seconds |
| ? | Show the shortcuts |
| Esc | Close menus, dialogs and the player sheet |

The letter and symbol shortcuts can be switched off in the same dialog. Shortcuts are ignored while you type in a field. They also leave keys alone that a focused control already uses, such as arrows on a slider or Space on a button.

---

## Accessibility

- There is a skip link. On every page change, focus moves to the new page's heading, so screen readers read it out. Track changes, shuffle and repeat are announced through a live region.
- All controls are real buttons or links, each with a label. Toggles use `aria-pressed`, the current navigation item uses `aria-current`, and sliders have value text such as "0:12 of 0:30".
- The track menu follows the ARIA menu pattern: arrow keys, Home, End and Esc work, and focus returns to the button that opened it.
- The playing track is marked with an equaliser icon and hidden text, not colour alone.
- Visible focus rings everywhere. Even the dimmest text colour measures at least 5.2:1 against the page backgrounds, above the WCAG AA minimum of 4.5:1.
- The seek bar moves by 1 second with the arrow keys and 5 with Page Up and Page Down.
- Windows high contrast mode keeps the sliders, the waveform and the play button visible, and the player reflows at 400% zoom.
- With `prefers-reduced-motion`, animations and transitions are turned off.

---

## Browser support

WaveMusic is built for current evergreen browsers. Fully supported:

| Browser | Minimum version | Limited by |
|---|---|---|
| Chrome, Edge | 111 | `color-mix()` |
| Safari (macOS and iOS) | 16.4 | `@property` |
| Firefox | 121 | `:has()` |

Other features it relies on, all available at those versions: `<dialog>`, `inert`, `dvh` units and ES2022 modules. `text-wrap: balance` (Chrome 114, Safari 17.5) is a refinement: older browsers simply wrap headings normally. Older browsers may load the app but lose some layout and tinting.

---

## Limitations

- **Previews only.** Apple's API provides 30-second previews. Full tracks are not available.
- **Needs the internet** for audio and artwork. After one visit the app itself opens offline, and the last catalogue lookup is reused, but previews and artwork come from Apple and still need a connection. If the catalogue can't load, the app says so and offers a retry.
- **Fixed catalogue.** The 63 built-in songs are listed in `js/data/catalogue-data.js`. The home page, genres, decades, albums and artist pages cover only these. Albums and artists found on Apple Music are looked up when their page is opened, so those pages need the internet.
- **Limited searches.** Apple allows only a small number of searches a minute. The app waits for a pause in typing and remembers recent answers, and shows a retry button when Apple does not answer.
- **Data stays in one browser.** Likes, playlists and history live in `localStorage`. There are no accounts and no sync, so moving to another browser takes a backup file.
- **No artist photos.** The API does not provide them, so artist pages use album artwork with a caption saying which album it is.
- **Volume on iOS.** iOS ignores `audio.volume`, so the volume slider has no effect there. Mute still works.
- **Media Session** support differs between browsers. Metadata and handlers were checked in Chromium. Physical media keys and lock screens on phones were not tested.
- **Needs a web server.** The page has to be served over HTTP or HTTPS (see [Install and run](#install-and-run)).

---

## Credits and copyright

- Song previews, album artwork and Apple Music links come from Apple through the public iTunes Search API, and are streamed from Apple's servers. No audio or album artwork is stored in this repository.
- Songs, album titles and artist names belong to their artists and labels. This is a non-commercial portfolio project. Each artist page links to the artist on Apple Music. No lyrics are stored or shown; the Lyrics button opens a search on Genius in a new tab.
- The WaveMusic mark, icons, colour palettes and the collection and mix covers are original. They are generated by `scripts/build-art.js` or drawn by hand as SVG in `js/ui/icons.js`.
- Bricolage Grotesque (Mathieu Triay) is used under the SIL Open Font License 1.1. Its licence file is in [`assets/fonts/`](assets/fonts/).

**Licence:** the code is under the MIT licence (see [LICENSE](LICENSE)). The music previews and artwork are not covered by it; they belong to their rights holders.

---

## Author

Built by **Hazim Aqil**, Software Engineering student at the German-Malaysian Institute (GMI).

- Portfolio: [hazell-lab.github.io](https://hazell-lab.github.io/)
- GitHub: [@hazell-lab](https://github.com/hazell-lab)
- LinkedIn: [mdhazimaqil](https://www.linkedin.com/in/mdhazimaqil/)
