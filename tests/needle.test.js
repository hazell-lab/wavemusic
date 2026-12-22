import { test } from "node:test";
import assert from "node:assert/strict";
import * as N from "../js/game/needle.js";
import { createSnippet } from "../js/game/snippet.js";
import { CHART, SONGS, getSong } from "../js/data/catalogue.js";
import { songFromApple, remember } from "../js/data/found.js";
import { FakeAudio, flush, seeded } from "./helpers.js";

const wrongId = (round) => round.choices.find((id) => id !== round.id);

test("every song gets four different answers, one of them right", () => {
  const random = seeded(7);
  for (const song of SONGS) {
    const choices = N.choicesFor(song.id, random);
    assert.equal(choices.length, 4);
    assert.ok(choices.includes(song.id));
    assert.equal(new Set(choices.map((id) => getSong(id).title.toLowerCase())).size, 4, song.title);
  }
});

test("a song found on apple music can be guessed too, and never against its own title", () => {
  const twin = SONGS[0];
  remember(songFromApple({ kind: "song", trackId: 990001, trackName: twin.title.toUpperCase(), artistName: "Cover Band", previewUrl: "https://x.test/a.m4a" }));
  for (let seed = 1; seed < 40; seed++) {
    const choices = N.choicesFor(990001, seeded(seed));
    assert.equal(choices.length, 4);
    assert.ok(!choices.includes(twin.id));
  }
});

test("a game is ten different songs, and needs ten", () => {
  const game = N.newGame("chart", CHART, seeded(3));
  assert.equal(new Set(game.rounds.map((r) => r.id)).size, 10);
  assert.ok(game.rounds.every((r) => r.start >= 2 && r.start + N.LONGEST < 30));
  assert.equal(N.newGame("liked", CHART.slice(0, 9)), null);
  assert.equal(N.newGame("liked", CHART.slice(0, 5).concat(CHART.slice(0, 5))), null, "repeats do not count");
});

test("hearing more is worth less, down to one point", () => {
  let game = N.newGame("all", CHART, seeded(4));
  for (const expected of [4, 3, 2, 1, 1]) {
    const { id } = N.roundOf(game);
    assert.equal(N.roundOf(N.guess(game, id)).points, expected);
    game = N.hearMore(game);
  }
});

test("one answer counts for each song, and a full game ends at the full score", () => {
  let game = N.newGame("all", CHART, seeded(5));
  assert.equal(N.nextSong(game), game, "a song cannot be skipped");
  assert.equal(N.guess(game, -1), game, "only the four answers count");
  const missed = N.guess(game, wrongId(N.roundOf(game)));
  assert.equal(N.scoreOf(missed), 0);
  assert.equal(N.guess(missed, N.roundOf(missed).id), missed, "no second try");
  assert.equal(N.hearMore(missed), missed);
  while (game.phase !== "done") game = N.nextSong(N.guess(game, N.roundOf(game).id));
  assert.equal(N.scoreOf(game), N.FULL_SCORE);
  assert.equal(N.nextSong(game), game);
});

test("a song that will not play is swapped for one not in the game", () => {
  const game = N.newGame("chart", CHART, seeded(6));
  const swapped = N.swapSong(N.hearMore(game), CHART, seeded(8));
  assert.ok(!game.rounds.some((r) => r.id === N.roundOf(swapped).id));
  assert.equal(N.roundOf(swapped).step, 0);
  const all = game.rounds.map((r) => r.id);
  assert.equal(N.swapSong(game, all), game, "nothing left to swap in");
});

test("a snippet stops on time, replays from the same place, then plays on", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const audio = new FakeAudio();
  let heard = 0;
  const snippet = createSnippet({ audio, longest: 15, onProgress: (s) => (heard = s) });
  snippet.play("https://x.test/a.m4a", { from: 6, seconds: 2 });
  audio.metadata(30);
  assert.equal(audio.currentTime, 6);
  audio.currentTime = 7.5;
  t.mock.timers.tick(50);
  assert.equal(heard, 1.5);
  assert.equal(audio.paused, false);
  audio.currentTime = 8.02;
  t.mock.timers.tick(50);
  assert.equal(audio.paused, true);
  assert.equal(heard, 2);

  snippet.play("https://x.test/a.m4a", { from: 9, seconds: 4 });
  assert.equal(audio.currentTime, 6);
  assert.equal(audio.loads, 1, "the preview is not loaded twice");
  audio.currentTime = 10.1;
  t.mock.timers.tick(50);
  assert.equal(audio.paused, true);
  snippet.playOn();
  audio.currentTime = 25;
  t.mock.timers.tick(50);
  assert.equal(audio.paused, false);
});

test("a short preview starts early enough for all of it to be heard", async () => {
  const audio = new FakeAudio();
  const snippet = createSnippet({ audio, longest: 15 });
  snippet.play("https://x.test/b.m4a", { from: 10, seconds: 2 });
  audio.metadata(18);
  await flush();
  assert.equal(audio.currentTime, 3);
  snippet.pause();
});
