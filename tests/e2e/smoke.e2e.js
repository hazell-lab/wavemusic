// end-to-end smoke test: the built site in a real headless browser.
// apple music is replaced by fixtures (a lookup answer, silent previews and
// plain artwork), so the run is the same every time and needs no network.
// usage: npm run e2e   (builds dist/ first; set CHROME_PATH to pick a browser)

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SONGS, CHART, COLLECTIONS, getAlbum } from "../../js/data/catalogue.js";
import { findBrowser, launchBrowser, openPage, sleep } from "./cdp.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const FAKE = "https://e2e.invalid";

// a silent 8 khz mono wav, long enough to stay playing through the test
function silentWav(seconds) {
  const samples = 8000 * seconds;
  const buf = Buffer.alloc(44 + samples, 128);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(8000, 24);
  buf.writeUInt32LE(8000, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples, 40);
  return buf;
}

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const WAV = silentWav(30);
const LOOKUP = Buffer.from(
  JSON.stringify({
    results: SONGS.map((s) => ({
      trackId: s.appleId,
      previewUrl: FAKE + "/preview/" + s.id + ".wav",
      artworkUrl100: FAKE + "/art/" + s.cover + "/100x100bb.png",
      trackViewUrl: FAKE + "/album/" + (800000000 + s.id) + "?i=" + s.appleId,
      artistViewUrl: FAKE + "/artist/" + (810000000 + s.id) + "?uo=4"
    }))
  })
);

// two songs that only a search of apple music finds, one of them on two records
const FOUND_IDS = [900000001, 900000002];
const found = (trackId, trackName, collectionName) => ({
  kind: "song",
  trackId,
  trackName,
  collectionName,
  artistName: "Outside Artist",
  trackTimeMillis: 185000,
  releaseDate: "2022-01-01T00:00:00Z",
  primaryGenreName: "Pop",
  previewUrl: FAKE + "/preview/" + trackId + ".wav",
  artworkUrl100: FAKE + "/art/" + trackId + "/100x100bb.png",
  trackViewUrl: FAKE + "/track/" + trackId
});
const FOUND = Buffer.from(
  JSON.stringify({ results: [found(FOUND_IDS[0], "Zebra Crossing", "Far Away"), found(900000003, "Zebra crossing", "The Hits"), found(FOUND_IDS[1], "Zebra <b>Two</b>", "Zebra Two - Single")] })
);
let appleDown = false;

// a record and an artist that have pages of their own
const RECORD = 900001000;
const MAKER = 900002000;
const ofRecord = (n, name) => ({ ...found(900000010 + n, name, "Open Water"), wrapperType: "track", collectionId: RECORD, artistId: MAKER, artistName: "Page Artist", trackNumber: n, discNumber: 1 });
const RECORD_ROW = {
  wrapperType: "collection",
  collectionId: RECORD,
  artistId: MAKER,
  collectionName: "Open Water",
  artistName: "Page Artist",
  trackCount: 3,
  releaseDate: "2022-01-01T00:00:00Z",
  artworkUrl100: FAKE + "/art/record/100x100bb.png"
};
const MAKER_ROW = { wrapperType: "artist", artistId: MAKER, artistName: "Page Artist", primaryGenreName: "Pop", artistLinkUrl: FAKE + "/maker" };
const TRACKS = [ofRecord(2, "Second Wave"), ofRecord(1, "First Wave")];

function answerFor(url) {
  if (url.includes("/search")) return url.includes("term=wave") ? TRACKS : /term=(zebra|love)/.test(url) ? JSON.parse(FOUND).results : [];
  if (url.includes("id=" + TRACKS[0].trackId)) return [TRACKS[0]];
  if (url.includes("id=" + RECORD)) return [RECORD_ROW, ...TRACKS];
  if (url.includes("id=" + MAKER)) return url.includes("entity=album") ? [MAKER_ROW, RECORD_ROW, { ...RECORD_ROW, collectionId: RECORD + 1, collectionName: "Drop - Single" }] : [MAKER_ROW, ...TRACKS];
  return url.includes("entity=") ? [] : null;
}

let server = null;
let browser = null;
let page = null;
let base = "";
const problems = [];

const executable = findBrowser();
const skip = !executable && !process.env.CI ? "no chrome or edge found; set CHROME_PATH to run the smoke test" : false;

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, ["scripts/serve.js", "dist", "--port", "0"], { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"] });
    let output = "";
    server.stdout.on("data", (chunk) => {
      output += chunk;
      const match = output.match(/http:\/\/localhost:(\d+)/);
      if (match) resolve("http://localhost:" + match[1] + "/");
    });
    server.on("exit", (code) => reject(new Error("The site server exited (" + code + ").")));
  });
}

// answer apple's lookup and every preview and artwork request with fixtures
async function fakeApple(p) {
  await p.send("Fetch.enable", { patterns: [{ urlPattern: "*itunes.apple.com*" }, { urlPattern: FAKE + "/*" }] });
  p.on("Fetch.requestPaused", ({ requestId, request }) => {
    const url = request.url;
    let body = PNG;
    let type = "image/png";
    let responseCode = 200;
    const responseHeaders = [{ name: "Access-Control-Allow-Origin", value: "*" }];
    const results = url.includes("itunes.apple.com") ? answerFor(url) : null;
    if (results) {
      if (appleDown) {
        p.send("Fetch.failRequest", { requestId, errorReason: "Failed" }).catch(() => {});
        return;
      }
      body = Buffer.from(JSON.stringify({ results }));
      type = "application/json";
    } else if (url.includes("itunes.apple.com")) {
      body = LOOKUP;
      type = "application/json";
    } else if (url.includes("/preview/")) {
      body = WAV;
      type = "audio/wav";
      // like apple's servers, answer range requests: without them a browser cannot seek
      const range = /bytes=(\d+)-(\d*)/.exec(request.headers.Range || request.headers.range || "");
      responseHeaders.push({ name: "Accept-Ranges", value: "bytes" });
      if (range) {
        const from = Number(range[1]);
        const to = range[2] ? Number(range[2]) : WAV.length - 1;
        body = WAV.subarray(from, to + 1);
        responseCode = 206;
        responseHeaders.push({ name: "Content-Range", value: "bytes " + from + "-" + to + "/" + WAV.length });
      }
    }
    responseHeaders.push({ name: "Content-Type", value: type });
    p.send("Fetch.fulfillRequest", {
      requestId,
      responseCode,
      responseHeaders,
      body: body.toString("base64")
    }).catch(() => {});
  });
}

const click = (selector) => page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error("no element: " + ${JSON.stringify(selector)}); el.click(); return true; })()`);
const clickText = (selector, text) =>
  page.eval(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.trim().includes(${JSON.stringify(text)}));
    if (!el) throw new Error("no " + ${JSON.stringify(selector)} + " with text " + ${JSON.stringify(text)});
    el.click();
    return true;
  })()`);
// the library is saved a moment after each change, so wait for storage to agree
const LIB = `JSON.parse(localStorage.getItem("wavemusic.library.v1") || '{"liked":[],"playlists":[]}')`;
const library = () => page.eval(LIB);
const savedWhen = (condition, what) => page.waitFor(`((lib) => ${condition})(${LIB})`, { what });

before(async () => {
  if (skip) return;
  base = await startServer();
  browser = await launchBrowser(executable);
  page = await openPage(browser);
  page.on("Runtime.exceptionThrown", (e) => problems.push("exception: " + (e.exceptionDetails.exception ? e.exceptionDetails.exception.description : e.exceptionDetails.text)));
  page.on("Runtime.consoleAPICalled", (e) => {
    if (e.type === "error") problems.push("console.error: " + e.args.map((a) => a.value || a.description).join(" "));
  });
  await fakeApple(page);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.goto(base);
  await page.waitFor(`document.documentElement.dataset.catalogue === "ready"`, { what: "the catalogue to load" });
});

after(async () => {
  if (browser) await browser.close();
  if (server) server.kill();
});

test("the home page renders the chart and the feature", { skip }, async () => {
  assert.equal(await page.eval(`document.title`), "Listen · WaveMusic");
  assert.equal(await page.eval(`document.querySelectorAll('[data-list="chart"] .track').length`), CHART.length);
  assert.ok(await page.eval(`!!document.querySelector(".feature-title")`));
  // before anything plays, the deck shows the song play will start
  assert.equal(await page.eval(`document.getElementById("deck").dataset.cued`), "true");
  assert.equal(await page.eval(`document.querySelector("#deck-status .deck-status-text").textContent`), "Cued");
  assert.equal(await page.eval(`document.getElementById("deck-title").textContent`), SONGS.find((s) => s.id === CHART[0]).title);
});

test("play the chart starts a preview, and pause stops it", { skip }, async () => {
  await clickText(".feature button", "Play the chart");
  await page.waitFor(`!document.getElementById("audio").paused && document.getElementById("audio").currentTime > 0`, { what: "the preview to play" });
  assert.equal(await page.eval(`document.getElementById("audio").currentSrc`), FAKE + "/preview/" + CHART[0] + ".wav");
  await page.waitFor(`document.querySelector('[data-list="chart"] .track.is-current')`, { what: "the playing row to be marked" });
  await click(".deck [data-play-button]");
  await page.waitFor(`document.getElementById("audio").paused`, { what: "pause" });
});

test("the queue can be reordered with the move buttons", { skip }, async () => {
  const before = await page.eval(`[...document.querySelectorAll("#queue-list .queue-item")].slice(0, 2).map((li) => li.dataset.key)`);
  assert.equal(before.length, 2);
  await click(`#queue-list .queue-item [data-action="queue-move"][data-to]:not([disabled])`);
  await page.waitFor(`document.querySelector("#queue-list .queue-item").dataset.key === ${JSON.stringify(before[1])}`, { what: "the queue to change order" });
});

test("liking the current song saves it", { skip }, async () => {
  await click("#deck-like");
  await page.waitFor(`document.getElementById("deck-like").getAttribute("aria-pressed") === "true"`, { what: "the like to show" });
  const current = await page.eval(`Number(document.querySelector('[data-list="chart"] .track.is-current').dataset.trackId)`);
  await savedWhen(`lib.liked.length === 1 && lib.liked[0].id === ${current}`, "the like to be saved");
});

test("lyrics open a genius search in a new tab, from the player and the song menu", { skip }, async () => {
  const link = () => page.eval(`(() => { const a = document.getElementById("deck-lyrics"); return { q: new URL(a.href).searchParams.get("q"), host: new URL(a.href).host, target: a.target, rel: a.rel, name: a.getAttribute("aria-label"), title: document.getElementById("deck-title").textContent, shown: a.offsetHeight >= 40 }; })()`);
  const { q, host, target, rel, name, title, shown } = await link();
  assert.equal(host, "genius.com");
  assert.equal(target, "_blank");
  assert.match(rel, /noopener/);
  assert.ok(shown);
  assert.ok(name.includes(title));
  assert.ok(q.includes(title.split(" (with")[0]));

  await page.eval(`(() => { window.__open = window.open; window.open = (...args) => { window.__opened = args; }; return true; })()`);
  await click('[data-action="deck-menu"]');
  await clickText("#menu [role=menuitem]", "Find lyrics on Genius");
  const opened = await page.eval("window.__opened");
  assert.equal(opened[1], "_blank");
  assert.equal(new URL(opened[0]).searchParams.get("q"), q);
  await page.eval("(() => { window.open = window.__open; return true; })()");
});

test("a playlist can be created, a row removed and the removal undone", { skip }, async () => {
  await click("#deck-like"); // unlike again, so the run leaves no likes behind
  await click('[data-action="deck-add-to-playlist"]');
  await page.waitFor(`document.getElementById("dialog").open`, { what: "the playlist dialog" });
  await click("#dialog [data-new-playlist]");
  await page.waitFor(`document.getElementById("playlist-name")`, { what: "the name field" });
  await page.eval(`(() => { const i = document.getElementById("playlist-name"); i.value = "Smoke test"; document.getElementById("name-form").requestSubmit(); return true; })()`);
  await page.waitFor(`!document.getElementById("dialog").open`, { what: "the dialog to close" });
  await savedWhen(`lib.liked.length === 0 && lib.playlists.some((p) => p.name === "Smoke test")`, "the playlist to be saved");
  let lib = await library();
  const playlist = lib.playlists.find((p) => p.name === "Smoke test");
  assert.ok(playlist, "the playlist was saved");
  assert.equal(playlist.tracks.length, 1);

  // add a second song through a row menu, then open the playlist
  await page.hash("#album/" + SONGS.find((s) => s.album).album);
  await page.waitFor(`document.querySelector(".tracks .track-more")`, { what: "the album tracks" });
  await click(".tracks .track-more");
  await clickText("#menu [role=menuitem]", "Add to playlist");
  await page.waitFor(`document.querySelector('#dialog [data-pick]')`, { what: "the playlist picker" });
  await click(`#dialog [data-pick="${playlist.id}"]`);
  await page.hash("#mine/" + playlist.id);
  await page.waitFor(`document.querySelectorAll('[data-list="mine"] .track').length === 2`, { what: "two rows in the playlist" });
  assert.ok(await page.eval(`!!document.querySelector(".tracks-reorder .drag-handle")`), "rows have drag handles");

  // drag the first row below the second with a real mouse
  const order = () => page.eval(`[...document.querySelectorAll('[data-list="mine"] .track')].map((li) => Number(li.dataset.trackId))`);
  const startOrder = await order();
  const at = await page.eval(`(() => {
    const rows = document.querySelectorAll('[data-list="mine"] .track');
    rows[0].scrollIntoView({ block: "center" });
    const a = rows[0].getBoundingClientRect();
    const b = rows[1].getBoundingClientRect();
    return { x: a.left + 14, y: a.top + a.height / 2, to: b.bottom - 4 };
  })()`);
  const mouse = (type, y, extra = {}) => page.send("Input.dispatchMouseEvent", { type, x: at.x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, ...extra });
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y });
  await mouse("mousePressed", at.y, { clickCount: 1 });
  await mouse("mouseMoved", (at.y + at.to) / 2);
  await mouse("mouseMoved", at.to);
  await mouse("mouseReleased", at.to, { clickCount: 1 });
  await page.waitFor(`(${JSON.stringify(startOrder.slice().reverse())}).join() === [...document.querySelectorAll('[data-list="mine"] .track')].map((li) => li.dataset.trackId).join()`, { what: "the drag to swap the rows" });
  assert.deepEqual(await order(), startOrder.slice().reverse());

  await click('[data-list="mine"] .track[data-pos="0"] .track-more');
  await clickText("#menu [role=menuitem]", "Remove from this playlist");
  await page.waitFor(`document.querySelectorAll('[data-list="mine"] .track').length === 1`, { what: "the row to go" });
  await page.waitFor(`document.querySelector(".toast.is-visible .toast-action")`, { what: "the Undo button" });
  await click(".toast-action");
  await page.waitFor(`document.querySelectorAll('[data-list="mine"] .track').length === 2`, { what: "undo to bring the row back" });
  await savedWhen(`lib.playlists.find((p) => p.id === "${playlist.id}").tracks.length === 2`, "the restored row to be saved");

  // the same with the keyboard, from wherever focus is
  await click('[data-list="mine"] .track[data-pos="0"] .track-more');
  await clickText("#menu [role=menuitem]", "Remove from this playlist");
  await page.waitFor(`document.querySelectorAll('[data-list="mine"] .track').length === 1`, { what: "the row to go again" });
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 2 });
  await page.waitFor(`document.querySelectorAll('[data-list="mine"] .track').length === 2`, { what: "ctrl+z to bring the row back" });
  await page.waitFor(`document.activeElement.closest('.track[data-pos="0"]')`, { what: "focus on the restored row" });
});

test("the library survives a reload, and the playlist can be deleted", { skip }, async () => {
  await page.reload();
  await page.waitFor(`document.querySelectorAll('[data-list="mine"] .track').length === 2`, { what: "the playlist after a reload" });
  await clickText("main .btn", "Delete");
  await page.waitFor(`document.getElementById("dialog").open`, { what: "the confirm dialog" });
  await click("#dialog [data-confirm]");
  await page.waitFor(`location.hash === "#library"`, { what: "the library page" });
  await savedWhen(`lib.playlists.length === 0`, "the deletion to be saved");
});

test("search lives in the address and survives a reload", { skip }, async () => {
  await page.hash("#search");
  await page.waitFor(`document.getElementById("search-input")`, { what: "the browse page" });
  await page.eval(`(() => { const i = document.getElementById("search-input"); i.value = "weeknd"; i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  await page.waitFor(`location.hash === "#search?q=weeknd"`, { what: "the query in the address" });
  await page.waitFor(`/result/.test(document.getElementById("browse-summary").textContent)`, { what: "results" });
  await page.reload();
  await page.waitFor(`document.getElementById("search-input") && document.getElementById("search-input").value === "weeknd"`, { what: "the query after a reload" });
  assert.match(await page.eval(`document.getElementById("browse-summary").textContent`), /for “weeknd”/);
});

const type = (words) =>
  page.eval(`(() => { const i = document.getElementById("search-input"); i.value = ${JSON.stringify(words)}; i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);

test("a search reaches all of apple music, and its songs play, save and survive a reload", { skip }, async () => {
  await type("zebra");
  await page.waitFor(`document.querySelectorAll('[data-list="results-apple"] .track').length === 2`, { what: "the apple music songs" });
  assert.match(await page.eval(`document.getElementById("browse-summary").textContent`), /2 results for “zebra” on Apple Music/);
  assert.equal(await page.eval(`document.querySelectorAll('[data-list="results-apple"] .track-title')[1].textContent`), "Zebra <b>Two</b>");

  await click('[data-list="results-apple"] .track-main');
  await page.waitFor(`!document.getElementById("audio").paused && document.getElementById("audio").currentSrc.endsWith("${FOUND_IDS[0]}.wav")`, { what: "the found song to play" });
  assert.equal(await page.eval(`document.getElementById("deck-title").textContent`), "Zebra Crossing");
  assert.match(await page.eval(`document.getElementById("deck-sub").textContent`), /Outside Artist[\s\S]*Far Away/);
  assert.equal(await page.eval(`document.querySelector("#deck-sub a").getAttribute("href")`), "#search?q=Outside%20Artist");
  await click(".deck [data-play-button]");

  await click('[data-list="results-apple"] .like-btn');
  await savedWhen(`lib.liked.some((x) => x.id === ${FOUND_IDS[0]})`, "the found song to be liked");
  await click('[data-list="results-apple"] .track-more');
  assert.ok(await page.eval(`[...document.querySelectorAll("#menu [role=menuitem]")].some((b) => b.textContent.includes("More by Outside Artist"))`));
  assert.ok(await page.eval(`![...document.querySelectorAll("#menu [role=menuitem]")].some((b) => /Go to (album|single)/.test(b.textContent))`));
  await page.eval(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);

  await page.hash("#liked");
  await page.reload();
  await page.waitFor(`document.querySelector('[data-list="liked"] .track[data-track-id="${FOUND_IDS[0]}"]')`, { what: "the found song after a reload" });
  assert.equal(await page.eval(`document.getElementById("deck-title").textContent`), "Zebra Crossing");
  await click(`[data-list="liked"] .track[data-track-id="${FOUND_IDS[0]}"] .like-btn`);
  await savedWhen("lib.liked.length === 0", "the like to be taken back");
});

test("a search with built-in results offers a way down to the apple music songs", { skip }, async () => {
  await page.hash("#search?q=zebra");
  await page.waitFor(`document.querySelector('[data-list="results-apple"]')`, { what: "the apple music songs" });
  assert.ok(await page.eval(`document.getElementById("apple-jump").hidden`), "no link when they are already on top");
  await page.hash("#search?q=" + "the%20weeknd");
  await page.waitFor(`document.querySelector('[data-list="results-songs"]')`, { what: "the built-in songs" });
  await page.waitFor(`document.getElementById("apple-results").innerHTML === ""`, { what: "apple's empty answer" });
  assert.ok(await page.eval(`document.getElementById("apple-jump").hidden`), "no link when apple has nothing");
  await page.hash("#search?q=love");
  await page.waitFor(`!document.getElementById("apple-jump").hidden`, { what: "the link to the apple music songs" });
  assert.ok(await page.eval(`document.querySelectorAll('[data-list="results-songs"] .track').length > 0`));
  await click("#apple-jump");
  await page.waitFor(`document.activeElement.id === "results-apple" && document.activeElement.getBoundingClientRect().top < innerHeight`, { what: "the apple music heading" });
});

test("a found song leads to its album and artist pages", { skip }, async () => {
  await page.hash("#search?q=wave");
  await page.waitFor(`document.querySelector('[data-list="results-apple"] a.track-album')`, { what: "the found songs" });
  await click('[data-list="results-apple"] a.track-album');
  await page.waitFor(`document.querySelectorAll('[data-list="album"] .track').length === 2`, { what: "the album page" });
  assert.equal(await page.eval(`location.hash`), "#album/apple-" + RECORD);
  assert.equal(await page.eval(`document.title`), "Open Water by Page Artist · WaveMusic");
  assert.deepEqual(await page.eval(`[...document.querySelectorAll('[data-list="album"] .track-title')].map((t) => t.textContent)`), ["First Wave", "Second Wave"]);
  assert.match(await page.eval(`document.querySelector(".hero-meta").textContent`), /2 songs.*1 song without a preview/);
  assert.ok(await page.eval(`document.activeElement.matches(".hero-title")`), "focus stays on the heading when the answer arrives");

  await click(".hero-byline a");
  await page.waitFor(`document.querySelector("#artist-albums")`, { what: "the artist page" });
  assert.equal(await page.eval(`document.querySelector(".hero-title").textContent`), "Page Artist");
  assert.equal(await page.eval(`document.querySelectorAll('[data-list="artist-top"] .track').length`), 2);
  assert.equal(await page.eval(`document.querySelector('[aria-labelledby="artist-singles"] .tile-title').textContent`), "Drop");
  assert.equal(await page.eval(`document.querySelector('[aria-labelledby="artist-albums"] .tile-link').getAttribute("href")`), "#album/apple-" + RECORD);

  // opened from a link, with nothing known beforehand
  await page.hash("#album/apple-" + RECORD);
  await page.reload();
  await page.waitFor(`document.querySelectorAll('[data-list="album"] .track').length === 2`, { what: "the album after a reload" });
  await page.waitFor(`/^Loaded\\. 2 songs/.test(document.getElementById("announcer").textContent)`, { what: "the songs to be announced" });
  await page.hash("#album/apple-12345");
  await page.waitFor(`document.title === "Not found · WaveMusic"`, { what: "the not found page" });

  appleDown = true;
  await page.hash("#artist/apple-900002001");
  await page.waitFor(`document.querySelector('[data-action="retry-page"]')`, { what: "the retry button" });
  await page.waitFor(`/did not answer/.test(document.getElementById("announcer").textContent)`, { what: "the failure to be announced" });
  appleDown = false;
  await click('[data-action="retry-page"]');
  await page.waitFor(`document.title === "Not found · WaveMusic"`, { what: "an answer after trying again" });
});

test("built-in records and artists lead to the full ones", { skip }, async () => {
  await page.hash("#album/after-hours");
  await page.waitFor(`document.querySelector(".hero-title").textContent === "After Hours"`, { what: "the built-in album" });
  assert.match(await page.eval(`[...document.querySelectorAll(".hero-actions a")].find((a) => a.textContent.includes("Full album")).getAttribute("href")`), /^#album\/apple-\d+$/);
  await page.hash("#artist/the-weeknd");
  await page.waitFor(`document.querySelector(".hero-title").textContent === "The Weeknd"`, { what: "the built-in artist" });
  assert.match(await page.eval(`[...document.querySelectorAll(".hero-actions a")].find((a) => a.textContent.includes("All songs and albums")).getAttribute("href")`), /^#artist\/apple-\d+$/);
});

test("a built-in record opened first gets its full album link once apple answers", { skip }, async () => {
  await page.hash("#album/after-hours");
  await page.eval(`localStorage.removeItem("wavemusic.apple.v1"); true`);
  await page.reload();
  await page.waitFor(`[...document.querySelectorAll(".hero-actions a")].some((a) => a.textContent.includes("Full album"))`, { what: "the full album link on a first visit" });
});

test("needle drop plays a short piece, scores ten answers and leaves the player alone", { skip }, async () => {
  const status = (value) => page.waitFor(`document.getElementById("needle").dataset.status === "${value}"`, { what: "the game to be " + value });
  const key = (k, code) => page.eval(`document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "${k}", code: "${code}", bubbles: true, cancelable: true })); true`);
  const deck = `document.getElementById("deck").dataset.status + " " + document.getElementById("deck-title").textContent`;

  await page.hash("#home");
  await click('[data-list="chart"] .track-main');
  await page.waitFor(`document.getElementById("audio").currentTime > 0.2`, { what: "the player to play" });
  await page.hash("#needle");
  await click('[data-crate="chart"]');
  await status("playing");
  const kept = await page.eval(deck);
  assert.match(kept, /^paused /, "the player pauses for the game");
  await status("paused");
  assert.equal(await page.eval(`document.querySelectorAll(".needle-choice").length`), 4);
  assert.equal(await page.eval(`document.activeElement.id`), "needle-title");
  assert.equal(await page.eval(`document.activeElement.textContent`), "Song 1 of 10. Which song is this?", "the focused heading says which song it is");
  await click("#needle-more");
  assert.match(await page.eval(`document.querySelector(".needle-note").textContent`), /worth 3 points/);

  // the first answer by keyboard, the rest by clicking
  await key("1", "Digit1");
  let score = 0;
  for (let song = 1; song <= 10; song++) {
    if (song > 1) await click("#needle-choice-" + (1 + (song % 4)));
    const wrong = await page.eval(`document.querySelectorAll(".needle-choice.is-wrong").length`);
    assert.equal(await page.eval(`document.querySelectorAll(".needle-choice.is-right").length`), 1);
    score += wrong ? 0 : song === 1 ? 3 : 4;
    assert.equal(await page.eval(`parseInt(document.querySelector(".needle-total").textContent, 10)`), score);
    assert.equal(await page.eval(`document.activeElement.id`), "needle-next");
    if (song === 1) await status("playing");
    await click("#needle-next");
  }
  assert.equal(await page.eval(`document.getElementById("needle-title").textContent`), score + " out of 40");
  assert.equal(await page.eval(`document.querySelectorAll("#needle-after .track").length`), 10);
  assert.equal(await page.eval(`(JSON.parse(localStorage.getItem("wavemusic.needle.v1")) || { chart: 0 }).chart`), score);
  assert.equal(await page.eval(deck), kept, "the queue is where it was left");

  // starting the player stops the game, and a page left mid-game is kept
  await click('[data-action="needle-start"]');
  await status("playing");
  await click(".deck [data-play-button]");
  await status("paused");
  await page.waitFor(`document.getElementById("deck").dataset.status === "playing"`, { what: "the player to play again" });
  await click(".deck [data-play-button]");
  await page.hash("#library");
  await page.hash("#needle");
  assert.equal(await page.eval(`document.querySelector(".needle-panel .kicker").textContent`), "Song 1 of 10");

  // a listener can start each song, so speech never covers it
  for (let song = 1; song <= 10; song++) {
    await click("#needle-choice-1");
    await click("#needle-next");
  }
  await click('[data-action="needle-quit"]');
  await click("#needle-wait");
  await click('[data-crate="chart"]');
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.notEqual(await page.eval(`document.getElementById("needle").dataset.status`), "playing", "nothing plays until asked");
  await page.eval(`document.getElementById("needle-again").focus(); window.playButton = document.activeElement; true`);
  await click("#needle-again");
  await status("playing");
  assert.ok(await page.eval(`document.activeElement === window.playButton`), "the button is not drawn again, so it is not read out over the song");
  await click("#needle-more");
  assert.equal(await page.eval(`document.activeElement.textContent.trim()`), "Play 4 seconds");
  assert.notEqual(await page.eval(`document.getElementById("needle").dataset.status`), "playing");
  await click("#needle-choice-1");
  await status("playing");
  await key("m", "KeyM");
  await page.waitFor(`document.getElementById("announcer").textContent === "Sound off"`, { what: "muting to be announced" });
  await key("m", "KeyM");
  await page.waitFor(`document.getElementById("announcer").textContent === "Sound on"`, { what: "the sound to be announced" });
  await click("#needle-next");
});

test("on a short phone the next song button is clear of the player", { skip }, async () => {
  await page.send("Emulation.setDeviceMetricsOverride", { width: 360, height: 640, deviceScaleFactor: 1, mobile: true });
  await page.hash("#needle");
  await click("#needle-choice-1");
  await page.waitFor(`document.getElementById("needle-next").getBoundingClientRect().bottom <= document.querySelector(".mini-play").getBoundingClientRect().top`, { what: "the button above the player" });
  await click("#needle-next");
  await page.waitFor(`document.getElementById("needle-title").getBoundingClientRect().top > 60`, { what: "the next question in view" });
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
});

test("a playlist is shared as a link, and opened and saved from one", { skip }, async () => {
  await page.eval(`(() => {
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text) => { window.copied = text; } }, configurable: true });
    return true;
  })()`);
  // save a curated collection, so there is a playlist to share
  await page.hash("#playlist/" + COLLECTIONS[0].id);
  await click('[data-action="copy-collection"]');
  await page.hash("#library");
  await clickText(".collection-link", COLLECTIONS[0].title);
  await page.waitFor(`document.querySelector('[data-action="share-playlist"]')`, { what: "the share button" });
  const mine = await page.eval(`location.hash`);
  await click('[data-action="share-playlist"]');
  await page.waitFor(`!!window.copied`, { what: "the link to be copied" });
  const link = new URL(await page.eval(`window.copied`));
  assert.equal(link.search, "", "nothing about the playlist is sent to a server");

  // the same link with a song only apple knows and one that has gone
  await page.hash(link.hash + "." + TRACKS[0].trackId.toString(36) + "." + (990000009).toString(36));
  await page.waitFor(`document.querySelectorAll('[data-list="shared"] .track').length === ${COLLECTIONS[0].tracks.length + 1}`, { what: "the shared songs" });
  assert.match(await page.eval(`document.querySelector(".hero-meta").textContent`), /1 song no longer on Apple Music/);
  await click('[data-action="save-shared"]');
  await page.waitFor(`location.hash.startsWith("#mine/") && location.hash !== "${mine}"`, { what: "the saved copy" });
  assert.equal(await page.eval(`document.querySelector(".hero-title").textContent`), COLLECTIONS[0].title + " 2");
  await savedWhen(`lib.playlists.some((p) => p.tracks.some((t) => t.id === ${TRACKS[0].trackId}))`, "the saved copy to be stored");
  await page.hash("#shared");
  await page.waitFor(`document.title === "Not found · WaveMusic"`, { what: "an empty link to say so" });
});

test("a backup is saved, loaded and undone, and other files are refused", { skip }, async () => {
  const toastSays = (text) => page.waitFor(`document.getElementById("toast").textContent.includes(${JSON.stringify(text)})`, { what: "the message " + text });
  const load = async (text) => {
    await click("#load-backup");
    await page.eval(`(() => {
      const input = document.getElementById("backup-file");
      const files = new DataTransfer();
      files.items.add(new File([${JSON.stringify(text)}], "backup.json", { type: "application/json" }));
      input.files = files.files;
      input.dispatchEvent(new Event("change"));
      return true;
    })()`);
  };
  await page.hash("#library");
  await page.eval(`(() => { const make = URL.createObjectURL; URL.createObjectURL = (blob) => { window.backup = blob; return make.call(URL, blob); }; return true; })()`);
  await click("#save-backup");
  await page.waitFor(`!!window.backup`, { what: "the backup file" });
  const text = await page.eval(`window.backup.text()`);
  const backup = JSON.parse(text);
  const before = await library();
  assert.deepEqual(backup.library, before);
  assert.ok(backup.songs.some((s) => s.id === TRACKS[0].trackId), "found songs are in the file");

  await load(text);
  await toastSays("already here");
  await load("not a backup");
  await toastSays("not a WaveMusic backup");
  assert.deepEqual(await library(), before);

  backup.library.playlists.push({ id: "x", name: "From a <i>file</i>", tracks: [{ id: 1, at: 1 }], createdAt: 1, updatedAt: 1 });
  await load(JSON.stringify(backup));
  await toastSays("Added 1 playlist.");
  assert.ok(await page.eval(`[...document.querySelectorAll(".collection-title")].some((t) => t.textContent === "From a <i>file</i>")`), "the library shows it at once");
  await click("#toast .toast-action");
  await toastSays("back as it was");
  await savedWhen(`!lib.playlists.some((p) => p.name.startsWith("From a"))`, "the undo to be stored");
  assert.deepEqual(await library(), before);
});

test("when apple music does not answer, the built-in results stay and it can be tried again", { skip }, async () => {
  appleDown = true;
  await page.hash("#search?q=weekn");
  await page.waitFor(`document.querySelector('[data-action="retry-apple"]')`, { what: "the retry button" });
  assert.ok(await page.eval(`document.querySelectorAll('[data-list="results-songs"] .track').length > 0`));
  await type("zebra c");
  await page.waitFor(`/zebra c/.test(document.getElementById("browse-summary").textContent) && document.querySelector('[data-action="retry-apple"]')`, { what: "a failed search with no other results" });
  appleDown = false;
  await page.eval(`document.querySelector('[data-action="retry-apple"]').focus()`);
  await click('[data-action="retry-apple"]');
  await page.waitFor(`document.querySelectorAll('[data-list="results-apple"] .track').length === 2`, { what: "the songs after trying again" });
  assert.equal(await page.eval(`document.activeElement.id`), "results-apple", "focus is not lost with the button");

  await type("nothing has this name");
  await page.waitFor(`document.querySelector("#apple-results .empty")`, { what: "the empty state once apple has nothing either" });
});

test("browse offers decades, and a decade filters the catalogue", { skip }, async () => {
  await page.hash("#search");
  await page.waitFor(`document.querySelector(".decade")`, { what: "the decade shelf" });
  await click(".decade");
  await page.waitFor(`/era=/.test(location.hash) && /from the/.test(document.getElementById("browse-summary").textContent)`, { what: "a decade filter" });
  assert.ok(await page.eval(`!!document.querySelector(".filter-chip")`), "the active decade can be removed");
});

test("an album page links its decade, marks chart songs and has sleeve notes", { skip }, async () => {
  const charted = SONGS.find((s) => s.album && CHART.includes(s.id));
  const rank = CHART.indexOf(charted.id) + 1;
  await page.hash("#album/" + charted.album);
  await page.waitFor(`document.querySelector(".liner")`, { what: "the sleeve notes" });
  assert.equal(await page.eval(`document.querySelector('.hero .kicker a[href^="#search?era="]').getAttribute("href")`), "#search?era=" + Math.floor(getAlbum(charted.album).year / 10) * 10 + "s");
  assert.equal(await page.eval(`document.querySelector('.track[data-track-id="${charted.id}"] .track-rank [aria-hidden]').textContent`), "No. " + rank);
  assert.ok((await page.eval(`document.querySelector(".liner").textContent`)).includes("at number " + rank));
  assert.equal(await page.eval(`document.getElementById("deck").dataset.cued`), "false");
});

test("rails step with their buttons, and the library leads with your music", { skip }, async () => {
  await page.hash("#home");
  await page.waitFor(`document.getElementById("rail-albums")`, { what: "the albums rail" });
  const back = `document.querySelector('[data-target="rail-albums"][data-dir="-1"]')`;
  assert.equal(await page.eval(`${back}.getAttribute("aria-disabled")`), "true");
  await click('[data-target="rail-albums"][data-dir="1"]');
  await page.waitFor(`document.getElementById("rail-albums").scrollLeft > 0 && ${back}.getAttribute("aria-disabled") === "false"`, { what: "the rail to move on" });

  // songs were played earlier in this run, so their records are ready to jump back into
  await page.hash("#library");
  await page.waitFor(`document.getElementById("rail-lib-recent")`, { what: "the jump back in rail" });
  assert.equal(await page.eval(`document.querySelector("#view .shelf-link").getAttribute("href")`), "#liked");
  assert.ok(await page.eval(`document.querySelectorAll("#rail-lib-recent .tile").length >= 1`));
});

test("the seek bar shows the preview's waveform once it has played", { skip }, async () => {
  await click(".deck [data-play-button]");
  await page.waitFor(`document.getElementById("wave").classList.contains("has-wave")`, { what: "the waveform" });
  assert.equal(await page.eval(`document.querySelector(".wave-played path").getAttribute("d").split("M").length - 1`), 72);
  assert.ok(await page.eval(`!document.querySelector(".wave-played path").getAttribute("d").includes("NaN")`));

  // a slow connection is spared, and the bars come once it is quick again
  await page.eval(`Object.defineProperty(navigator, "connection", { value: { effectiveType: "3g" }, configurable: true }); true`);
  await page.hash("#home");
  await click('[data-list="chart"] .track[data-track-id="' + CHART[CHART.length - 1] + '"] .track-main');
  await page.waitFor(`(() => { const a = document.getElementById("audio"); return a.currentTime > 0.5 && a.buffered.length === 1 && a.buffered.end(0) >= a.duration - 0.25; })()`, { what: "the whole preview" });
  assert.equal(await page.eval(`document.getElementById("wave").classList.contains("has-wave")`), false);
  await page.eval(`navigator.connection.effectiveType = "4g"; true`);
  await page.waitFor(`document.getElementById("wave").classList.contains("has-wave")`, { what: "the waveform once the connection is quick" });
  await page.eval(`delete navigator.connection; true`);
  await click(".deck [data-play-button]");
});

const TAB = { type: "rawKeyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 };
const KEY_CODES = { ArrowRight: 39, ArrowLeft: 37, PageUp: 33, Escape: 27, f: 70 };
const key = async (name, code) => {
  const event = { key: name, code, windowsVirtualKeyCode: KEY_CODES[name] };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...event, text: name.length === 1 ? name : undefined });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
};

test("the seek bar moves by whole seconds with the keyboard and says so", { skip }, async () => {
  await page.eval(`(() => { const a = document.getElementById("audio"); a.currentTime = 10; document.getElementById("seek-range").focus(); return true; })()`);
  await sleep(200);
  const time = () => page.eval(`document.getElementById("audio").currentTime`);
  const from = await time();
  await key("ArrowRight", "ArrowRight");
  await key("ArrowRight", "ArrowRight");
  assert.ok(Math.abs((await time()) - from - 2) < 0.1, "two presses move two seconds");
  assert.match(await page.eval(`document.getElementById("seek-range").getAttribute("aria-valuetext")`), /^0:12 of/);
  await key("PageUp", "PageUp");
  assert.ok(Math.abs((await time()) - from - 7) < 0.1, "page up moves five");
});

test("letter shortcuts can be switched off, and stay off after a reload", { skip }, async () => {
  const room = `document.getElementById("deck").classList.contains("is-room")`;
  await click('[data-action="shortcuts"]');
  await click("#shortcuts-on");
  await page.eval(`document.getElementById("dialog").close()`);
  await page.reload();
  await page.waitFor(`document.documentElement.dataset.catalogue === "ready"`, { what: "the catalogue" });
  await key("f", "KeyF");
  await sleep(100);
  assert.equal(await page.eval(room), false);
  await click('[data-action="shortcuts"]');
  await click("#shortcuts-on");
  await page.eval(`document.getElementById("dialog").close()`);
  assert.equal(await page.eval(`document.documentElement.dataset.shortcuts`), "on");
});

test("the listening room opens, holds focus and closes with escape", { skip }, async () => {
  const room = `document.getElementById("deck").classList.contains("is-room")`;
  await page.eval(`document.querySelector("#view a").focus()`);
  await key("f", "KeyF");
  await page.waitFor(`document.getElementById("deck").classList.contains("is-room") && document.activeElement.id === "room-btn"`, { what: "the room" });
  assert.equal(await page.eval(`document.getElementById("deck").getAttribute("role")`), "dialog");
  assert.equal(await page.eval(`document.querySelector(".skip-link").inert`), true);
  // aria-modal would hide the live regions, which sit outside the player
  assert.equal(await page.eval(`document.getElementById("deck").hasAttribute("aria-modal")`), false);
  assert.equal(await page.eval(`document.getElementById("shell").inert`), true);
  assert.ok(await page.eval(`(() => { const r = document.getElementById("deck").getBoundingClientRect(); return r.left === 0 && r.width >= innerWidth - 20; })()`), "it fills the window");
  await sleep(600);
  await key("Escape", "Escape");
  await page.waitFor(`!document.getElementById("deck").classList.contains("is-room")`, { what: "the room to close" });
  assert.equal(await page.eval(`document.getElementById("shell").inert`), false);
  await page.waitFor(`document.activeElement === document.querySelector("#view a")`, { what: "focus to go back" });
  await sleep(600);

  // safari's engine crashes if the page is held or let go while the cover travels
  await page.eval(`(() => {
    window.held = [];
    new MutationObserver(() => window.held.push(document.documentElement.classList.contains("is-changing-room") && window.travels)).observe(document.body, { attributeFilter: ["class"] });
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (change) => {
      const t = start(() => { window.travels = true; change(); });
      t.finished.finally(() => { window.travels = false; });
      return t;
    };
  })()`);
  const scrolls = `!document.body.classList.contains("sheet-open")`;
  await key("f", "KeyF");
  await sleep(700);
  assert.equal(await page.eval(scrolls), false, "the page behind stays still");
  await key("Escape", "Escape");
  await sleep(700);
  assert.equal(await page.eval(scrolls), true);
  for (let i = 0; i < 3; i++) await key("f", "KeyF");
  await sleep(900);
  assert.equal(await page.eval(room), true);
  assert.equal(await page.eval(scrolls), false, "three quick presses end open, with the page still");
  for (let i = 0; i < 4; i++) await key("f", "KeyF");
  await sleep(900);
  assert.equal(await page.eval(room), true, "four more end where they began");
  await key("Escape", "Escape");
  await sleep(700);
  assert.equal(await page.eval(scrolls), true);
  assert.equal(await page.eval(`window.held.includes(true)`), false, "never changed on the way");
});

test("a cover opens its page, and a newer page wins if two are opened at once", { skip }, async () => {
  await page.hash("#home");
  await page.waitFor(`document.querySelector("#rail-albums .tile-link")`, { what: "the albums rail" });
  const href = await page.eval(`document.querySelector("#rail-albums .tile-link").getAttribute("href")`);
  await click("#rail-albums .tile-link");
  await page.waitFor(`location.hash === ${JSON.stringify(href)} && document.querySelector(".hero-title")`, { what: "the album page" });
  assert.ok(await page.eval(`document.activeElement.classList.contains("hero-title")`), "focus lands on the heading");

  await page.hash("#home");
  await page.waitFor(`document.querySelector("#rail-albums .tile-link")`, { what: "the albums rail again" });
  await click("#rail-albums .tile-link");
  await page.hash("#library");
  await sleep(700);
  assert.equal(await page.eval(`document.title`), "Library · WaveMusic");
});

test("back and a reload return to the same spot on the page", { skip }, async () => {
  await page.hash("#home");
  await page.waitFor(`document.getElementById("rail-singles")`, { what: "the singles rail" });
  const y = await page.eval(`(() => { document.getElementById("rail-singles").scrollIntoView({ block: "center" }); document.querySelector("#rail-singles .tile-link").focus({ preventScroll: true }); return Math.round(scrollY); })()`);
  assert.ok(y > 500);
  const near = `Math.abs(scrollY - ${y}) < 3`;
  await click("#rail-singles .tile-link");
  await page.waitFor(`document.querySelector(".hero-title") && scrollY === 0`, { what: "the single's page, at the top" });
  await sleep(600);
  await page.eval("history.back()");
  await page.waitFor(`document.getElementById("rail-singles") && ${near}`, { what: "the old spot" });
  assert.ok(await page.eval(`document.activeElement.matches("#rail-singles .tile-link")`), "focus is on the link that was followed");
  await page.reload();
  await page.waitFor(`document.getElementById("rail-singles") && ${near}`, { what: "the spot after a reload" });
  await page.waitFor(`document.documentElement.dataset.catalogue === "ready"`, { what: "the catalogue" });
});

test("unliking a song keeps focus in the list, and a single links to its own page", { skip }, async () => {
  const likes = `#view ol[data-list="liked"] [data-action="like"]`;
  await page.hash("#home");
  await page.waitFor(`document.querySelector('ol[data-list="chart"]')`, { what: "the chart" });
  await page.eval(`[...document.querySelectorAll('ol[data-list="chart"] [data-action="like"]')].slice(0, 3).forEach((b) => b.click())`);
  await page.hash("#liked");
  await page.waitFor(`document.querySelectorAll('${likes}').length === 3`, { what: "three liked songs" });
  const single = await page.eval(`document.querySelector('#view .track-album[href] .sr-only')?.closest("a").getAttribute("href")`);
  assert.match(single, /^#album\//);
  for (const left of [2, 1]) {
    await page.eval(`(() => { const b = document.querySelectorAll('${likes}'); const last = b[b.length - 1]; last.focus(); last.click(); return true; })()`);
    await page.waitFor(`document.querySelectorAll('${likes}').length === ${left}`, { what: "the row to go" });
    assert.ok(await page.eval(`document.activeElement.matches('${likes}')`), "focus is on the nearest row");
  }
  await page.eval(`document.querySelector('${likes}').click()`);
  await page.waitFor(`!document.querySelector('ol[data-list="liked"]')`, { what: "the empty page" });
});

test("in high contrast the chosen filter looks different from the rest", { skip }, async () => {
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
  await page.hash("#search");
  await page.waitFor(`document.querySelector(".segmented-genre")`, { what: "the filters" });
  const same = await page.eval(`["type", "genre"].filter((name) => {
    const look = (on) => getComputedStyle(document.querySelector('input[name="' + name + '"]' + (on ? ":checked" : ":not(:checked)") + " + span")).backgroundColor;
    return look(true) === look(false);
  })`);
  assert.deepEqual(same, []);
  await page.send("Emulation.setEmulatedMedia", { features: [] });
  await page.hash("#home");
});

test("zoomed in or on a phone, the bars never cover what has keyboard focus", { skip }, async () => {
  for (const [width, height, least] of [[375, 812, 600], [320, 256, 190], [640, 450, 380]]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
    await page.hash("#home");
    await page.eval(`(() => { window.scrollTo(0, 0); document.querySelector('ol[data-list="chart"] .track-main').focus(); return true; })()`);
    const seen = `(() => {
      const shown = (s) => { const e = document.querySelector(s); return e && getComputedStyle(e).position !== "static" && getComputedStyle(e).display !== "none" ? e.getBoundingClientRect() : null; };
      const top = Math.max(0, shown(".masthead")?.bottom || 0);
      const bottom = shown(".mini").top;
      const box = document.activeElement.getBoundingClientRect();
      return { room: bottom - top, clear: box.bottom <= bottom + 1 && box.bottom > top };
    })()`;
    for (let i = 0; i < 24; i++) {
      await page.send("Input.dispatchKeyEvent", TAB);
      await sleep(20);
      const { room, clear } = await page.eval(seen);
      assert.ok(room >= least, `${width}x${height} leaves ${room}px for the page`);
      assert.ok(clear, `stop ${i} is in view at ${width}x${height}`);
    }
  }
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
});

test("messages replace each other, the search hint fits and words in a row never fade", { skip }, async () => {
  await page.hash("#home");
  await page.waitFor(`document.querySelector("#rail-albums .tile-link")`, { what: "the albums row" });
  // two messages in the same instant
  await page.eval(`(() => { const b = [...document.querySelectorAll('ol[data-list="chart"] [data-action="like"]')].slice(0, 2); b.forEach((x) => x.click()); return true; })()`);
  await sleep(200);
  assert.equal(await page.eval(`document.querySelectorAll("#toast .toast-text").length`), 1);
  await page.eval(`(() => { const b = [...document.querySelectorAll('ol[data-list="chart"] [data-action="like"]')].slice(0, 2); b.forEach((x) => x.click()); return true; })()`);

  await page.eval(`(() => { document.getElementById("rail-albums").scrollIntoView({ block: "center" }); return true; })()`);
  await sleep(200);
  const faded = await page.eval(`[...document.querySelectorAll("#rail-albums .tile-title, #rail-albums .tile-sub")].filter((e) => {
    for (let x = e; x && x.id !== "rail-albums"; x = x.parentElement) if (Number(getComputedStyle(x).opacity) < 1) return true;
    return false;
  }).length`);
  assert.equal(faded, 0);

  for (const [width, height] of [[720, 900], [780, 900], [820, 900], [844, 390], [900, 900], [1100, 800], [1140, 800], [1170, 800], [1200, 800], [1260, 800], [1850, 980], [2560, 1300], [1440, 900]]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(100);
    const spare = await page.eval(`(() => {
      const input = document.getElementById("top-search");
      const css = getComputedStyle(input);
      const pen = document.createElement("canvas").getContext("2d");
      pen.font = css.fontWeight + " " + css.fontSize + " " + css.fontFamily;
      return input.offsetWidth - 2 - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - pen.measureText(input.placeholder).width;
    })()`);
    assert.ok(spare >= 0, "the hint fits at " + width + " wide, with " + Math.round(spare) + "px to spare");
    assert.ok(await page.eval(`document.querySelector(".masthead-help").offsetWidth >= 40`), "the shortcuts button keeps its size at " + width);
    // the page is as wide as the masthead, with no empty strip beside the player
    const apart = await page.eval(`Math.abs(document.querySelector(".masthead-help").getBoundingClientRect().right - document.querySelector('ol[data-list="chart"]').getBoundingClientRect().right)`);
    if (width >= 1100) assert.ok(apart <= 2, "the page and masthead line up at " + width + ", " + apart + "px apart");
  }
});

test("covers in the queue scroll behind the pinned up next heading", { skip }, async () => {
  await click('[data-list="chart"] .track-main');
  await page.waitFor(`document.querySelectorAll("#queue-list .queue-art").length > 5`, { what: "a long queue" });
  const covered = await page.eval(`(() => {
    const list = document.querySelector(".up-next");
    const head = document.querySelector(".up-next-head");
    const seen = [];
    for (let y = 0; y <= 240; y += 8) {
      list.scrollTop = y;
      const box = head.getBoundingClientRect();
      for (let x = box.left + 4; x < box.right; x += 16) {
        const top = document.elementFromPoint(x, box.top + box.height / 2);
        if (top && !head.contains(top)) seen.push(y + ": " + (top.className || top.tagName));
      }
    }
    const moved = list.scrollTop;
    list.scrollTop = 0;
    return { moved, seen: seen.slice(0, 5) };
  })()`);
  assert.ok(covered.moved > 100, "the queue scrolled");
  assert.deepEqual(covered.seen, []);
});

test("with reduced motion the player changes at once", { skip }, async () => {
  // hold a cover on its way out, so it is still there when the setting changes
  const held = await page.eval(`new Promise((resolve) => {
    document.querySelector('.deck [data-action="next"]').click();
    const end = performance.now() + 5000;
    const look = () => {
      const moving = document.querySelector(".deck-art-out")?.getAnimations() || [];
      moving.forEach((animation) => animation.pause());
      if (moving.length || performance.now() > end) resolve(moving.length);
      else requestAnimationFrame(look);
    };
    look();
  })`);
  assert.ok(held, "the old cover started to leave");
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await click("#room-btn");
  assert.ok(await page.eval(`document.getElementById("deck").classList.contains("is-room")`), "no transition to wait for");
  await click('.deck [data-action="next"]');
  assert.equal(await page.eval(`document.querySelectorAll("#deck-art-frame img").length`), 1);
  assert.equal(await page.eval(`getComputedStyle(document.getElementById("deck-record")).animationName`), "none");
  await click("#room-btn");
  await page.send("Emulation.setEmulatedMedia", { features: [] });
});

test("on a phone the main button clears the player bars", { skip }, async () => {
  await page.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await page.hash("#home");
  await page.waitFor(`document.querySelector(".feature .btn-primary")`, { what: "the home page" });
  await sleep(300);
  const box = await page.eval(`(() => {
    const cta = document.querySelector(".feature .btn-primary").getBoundingClientRect();
    const mini = document.getElementById("mini").getBoundingClientRect();
    return { cta: cta.bottom, mini: mini.top, scroll: document.documentElement.scrollWidth, width: innerWidth };
  })()`);
  assert.ok(box.cta < box.mini, "the button ends at " + box.cta + ", above the mini player at " + box.mini);
  assert.ok(box.scroll <= box.width, "no sideways scrolling");
});

test("on a phone the cover swipes to the next track and the sheet pulls down to close", { skip }, async () => {
  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const swipe = async (selector, dx, dy) => {
    const at = await page.eval(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
    for (let i = 1; i <= 5; i++) {
      await page.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: at.x + (dx * i) / 5, y: at.y + (dy * i) / 5 }] });
      await sleep(16);
    }
    await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await click("#mini-open");
  await page.waitFor(`document.getElementById("deck").classList.contains("is-open")`, { what: "the sheet" });
  await sleep(600);
  const before = await page.eval(`document.getElementById("deck-title").textContent`);
  await swipe("#deck-art-frame", -140, 0);
  await page.waitFor(`document.getElementById("deck-title").textContent !== ${JSON.stringify(before)}`, { what: "the next track" });
  // 400% zoom on a 1280 pixel screen
  await page.send("Emulation.setDeviceMetricsOverride", { width: 320, height: 256, deviceScaleFactor: 2, mobile: true });
  await sleep(300);
  assert.ok(await page.eval(`document.getElementById("deck-title").getBoundingClientRect().width > 200`), "the title keeps its width");
  // on its side, the main controls still fit without scrolling
  await page.send("Emulation.setDeviceMetricsOverride", { width: 667, height: 375, deviceScaleFactor: 2, mobile: true });
  await sleep(300);
  assert.ok(await page.eval(`document.querySelector(".deck .ctl-play").getBoundingClientRect().bottom <= innerHeight`), "play is on screen");
  assert.ok(await page.eval(`document.querySelector(".deck-body").scrollWidth <= innerWidth`), "no sideways scrolling");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await sleep(300);
  // a small pull springs back, a long one closes
  await swipe("#deck-head", 0, 15);
  assert.ok(await page.eval(`document.getElementById("deck").classList.contains("is-open")`));
  await swipe("#deck-head", 0, 260);
  await page.waitFor(`!document.getElementById("deck").classList.contains("is-open")`, { what: "the sheet to close" });
  assert.equal(await page.eval(`document.getElementById("deck").style.transform`), "");
});

test("no errors reached the console", { skip }, () => {
  assert.deepEqual(problems, []);
});

// last, because it stops the site server
test("after one visit the app shell loads with the server gone", { skip }, async () => {
  await page.waitFor(`navigator.serviceWorker.getRegistration().then((r) => !!(r && r.active))`, { what: "the offline shell to install" });
  await page.reload();
  await page.waitFor(`!!navigator.serviceWorker.controller`, { what: "the offline shell to control the page" });
  server.kill();
  await new Promise((resolve) => server.once("exit", resolve));
  server = null;
  await page.reload();
  await page.waitFor(`document.querySelector(".feature-title") && document.title === "Listen · WaveMusic"`, { what: "the home page offline" });
  assert.ok(await page.eval(`getComputedStyle(document.body).fontFamily.length > 0 && document.querySelectorAll('[data-list="chart"] .track').length > 0`));
});
