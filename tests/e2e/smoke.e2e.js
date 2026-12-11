// end-to-end smoke test: the built site in a real headless browser.
// apple music is replaced by fixtures (a lookup answer, silent previews and
// plain artwork), so the run is the same every time and needs no network.
// usage: npm run e2e   (builds dist/ first; set CHROME_PATH to pick a browser)

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SONGS, CHART, getAlbum } from "../../js/data/catalogue.js";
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
      trackViewUrl: FAKE + "/track/" + s.id,
      artistViewUrl: FAKE + "/artist/" + s.artist
    }))
  })
);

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
    if (url.includes("itunes.apple.com")) {
      body = LOOKUP;
      type = "application/json";
    } else if (url.includes("/preview/")) {
      body = WAV;
      type = "audio/wav";
    }
    p.send("Fetch.fulfillRequest", {
      requestId,
      responseCode: 200,
      responseHeaders: [
        { name: "Content-Type", value: type },
        { name: "Access-Control-Allow-Origin", value: "*" }
      ],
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
