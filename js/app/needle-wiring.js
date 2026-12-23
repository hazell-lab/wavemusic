// runs needle drop: joins the rules, the snippet player and the page. the game
// is kept while other pages are visited, so coming back carries on.

import { $, prefersReducedMotion } from "../core/dom.js";
import { catalogueStore, previewFor } from "../data/apple.js";
import { getSong, artistName } from "../data/catalogue.js";
import * as N from "../game/needle.js";
import { createSnippet } from "../game/snippet.js";
import { hydrateArtwork } from "../ui/artwork.js";
import { resetLists } from "../ui/track-list.js";
import { toast, announce } from "../ui/overlays.js";
import { needleLabel, needleScore, needlePanel, needleAfter, soundButton } from "../views/needle.js";

const SAVED = "needle.v1";
const WAITS = "needle.waits.v1";

export function wireNeedle({ player, library, storage, context, markCachedImages, share, audio = new Audio() }) {
  let game = null;
  let newBest = false;
  let failed = false;
  // some people want to start each song themselves, so speech does not cover it
  let waits = storage.read(WAITS, false) === true;

  const snippet = createSnippet({
    audio,
    longest: N.LONGEST,
    onProgress: showHeard,
    onStatus(status) {
      if (status === "error" && !failed) {
        failed = true;
        draw();
        announce("This preview would not play. You can try another song.");
      }
      showStatus();
    }
  });

  const page = () => $("#needle");
  const liked = () => library.store.get().liked.map((x) => x.id);
  const playable = (crate) => N.crateIds(crate, liked()).filter((id) => previewFor(id));

  const bestScores = () => N.readBest(storage.read(SAVED, null));

  function showHeard(seconds) {
    const ring = $("#needle-heard");
    if (ring) ring.setAttribute("stroke-dasharray", Math.min(seconds, N.LONGEST) + " " + N.LONGEST * 2);
  }

  // the record, the arm and the pause button follow the sound without a redraw
  function showStatus() {
    const root = page();
    if (!root) return;
    root.dataset.status = snippet.status;
    const button = $("#needle-sound");
    if (button) button.innerHTML = String(soundButton(snippet.status));
  }

  // focus is an element to move to. without it, focus stays on the same control
  function draw({ focus = "" } = {}) {
    const root = page();
    if (!root) return;
    const active = document.activeElement;
    const held = root.contains(active) && active !== document.body ? "#" + (active.id || "needle-title") : "";
    const { volume, muted } = player.store.get();
    const all = playable("all").length;

    root.dataset.phase = game ? game.phase : "start";
    $("#needle-label").innerHTML = String(needleLabel(game));
    $("#needle-score").innerHTML = String(needleScore(game));
    $("#needle-panel").innerHTML = String(
      needlePanel(game, {
        failed,
        newBest,
        best: bestScores(),
        silent: muted || volume === 0,
        waits,
        isLiked: library.isLiked,
        counts: { all, chart: playable("chart").length, liked: playable("liked").length },
        status: all >= N.SONGS_A_GAME ? "ready" : catalogueStore.get().status
      })
    );
    resetLists();
    $("#needle-after").innerHTML = String(needleAfter(game, context()));
    root.querySelectorAll(".needle-arc").forEach((arc, i) => arc.classList.toggle("is-open", !!game && i <= N.roundOf(game).step));
    [root, $("#needle-after")].forEach((part) => {
      hydrateArtwork(part);
      markCachedImages(part);
    });
    showStatus();

    const target = focus || held;
    if (target) ($(target) || $("#needle-title")).focus({ preventScroll: true });
  }

  function listen() {
    const round = N.roundOf(game);
    failed = false;
    quietPlayer();
    snippet.play(previewFor(round.id), { from: round.start, seconds: N.STEPS[round.step].seconds });
  }

  // a new question plays at once, unless the listener starts each song
  function ask() {
    if (!waits) return listen();
    failed = false;
    quietPlayer();
    snippet.unload();
    showHeard(0);
  }

  function quietPlayer() {
    const { status } = player.store.get();
    if (status === "playing" || status === "loading") player.pause();
  }

  // the panel can be below the record on a phone, so bring its heading into view
  function toHeading() {
    const heading = $("#needle-title");
    const top = heading.getBoundingClientRect().top;
    if (top < 80 || top > innerHeight * 0.7) $(".page-head").scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }

  function start(crate) {
    const next = N.newGame(crate, playable(crate));
    if (!next) return toast("There are not enough songs with a preview here.");
    game = next;
    newBest = false;
    ask();
    draw({ focus: "#needle-title" });
    toHeading();
    const { volume, muted } = player.store.get();
    if (muted || volume === 0) announce("The sound is off.");
  }

  function answer(id) {
    const before = game;
    game = N.guess(game, id);
    if (game === before) return;
    const { id: right, points } = N.roundOf(game);
    const song = getSong(right);
    announce((points ? "Right, for " + points + (points === 1 ? " point. " : " points. ") : "Not this time. It was ") + song.title + " by " + artistName(song) + ".");
    quietPlayer();
    if (snippet.src) snippet.playOn();
    // answered before it was ever played
    else snippet.play(previewFor(right), { from: N.roundOf(game).start, seconds: Infinity });
    draw({ focus: "#needle-next" });
    // on a short phone the button can be behind the player
    $("#needle-next").scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }

  function next() {
    game = N.nextSong(game);
    if (game.phase === "done") finish();
    else ask();
    draw({ focus: "#needle-title" });
    toHeading();
  }

  function finish() {
    snippet.unload();
    showHeard(0);
    const best = bestScores();
    const score = N.scoreOf(game);
    newBest = score > best[game.crate];
    if (newBest) storage.write(SAVED, { ...best, [game.crate]: score });
  }

  function again() {
    const redraw = failed;
    listen();
    // a failed song showed a different button. otherwise the button stays, as
    // drawing it again would make a screen reader speak over the song
    if (redraw) draw();
  }

  function toggleSound() {
    if (snippet.status === "playing" || snippet.status === "loading") return snippet.pause();
    quietPlayer();
    snippet.playOn();
  }

  const actions = {
    "needle-start": (el) => start(el.dataset.crate),
    "needle-guess": (el) => answer(Number(el.dataset.id)),
    "needle-again": again,
    "needle-more": () => {
      game = N.hearMore(game);
      ask();
      draw({ focus: waits || N.roundOf(game).step === N.STEPS.length - 1 ? "#needle-again" : "" });
    },
    "needle-swap": () => {
      game = N.swapSong(game, playable("all"));
      ask();
      draw({ focus: "#needle-title" });
    },
    "needle-sound": toggleSound,
    "needle-next": next,
    "needle-unmute": () => {
      player.toggleMute();
      announce("Sound on");
    },
    "needle-quit": () => {
      game = null;
      draw({ focus: "#needle-title" });
      toHeading();
    },
    "needle-share": () => share("I scored " + N.scoreOf(game) + " out of " + N.FULL_SCORE + " in Needle Drop on WaveMusic. Can you beat it?")
  };

  player.store.subscribe((now, was) => {
    if (now.volume !== was.volume || now.muted !== was.muted) {
      snippet.setVolume(now.volume, now.muted);
      if ((now.muted || now.volume === 0) !== (was.muted || was.volume === 0)) draw();
    }
    // only one thing plays at a time
    if (now.status !== was.status && (now.status === "playing" || now.status === "loading")) snippet.pause();
  });
  const { volume, muted } = player.store.get();
  snippet.setVolume(volume, muted);

  document.addEventListener("change", (event) => {
    if (event.target.id !== "needle-wait") return;
    waits = event.target.checked;
    storage.write(WAITS, waits);
  });

  catalogueStore.subscribe((now, was) => {
    if (now.status !== was.status && !game) draw();
  });

  return {
    actions,
    onRender(route) {
      if (route.name === "needle") draw();
      else snippet.pause();
    },
    // 1 to 4 answer, and space plays the song of the game rather than the queue
    onKey(event) {
      if (!page() || !game || game.phase === "done") return false;
      const number = Number(event.key);
      if (number >= 1 && number <= 4 && event.code !== "Space") {
        if (game.phase === "guess") answer(N.roundOf(game).choices[number - 1]);
        return true;
      }
      if (event.code !== "Space" && event.key.toLowerCase() !== "k") return false;
      if (game.phase === "guess") again();
      else toggleSound();
      return true;
    }
  };
}
