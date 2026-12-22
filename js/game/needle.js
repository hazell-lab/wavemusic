// the rules of needle drop: hear a little of a song and name it. pure
// functions over a plain game object, so they can be tested without sound.
//
// game: { crate, rounds, at, phase }   phase: guess | answer | done
// round: { id, choices, start, step, picked, points }

import { CHART, SONGS, getSong, songsLike } from "../data/catalogue.js";

export const SONGS_A_GAME = 10;
const CHOICES = 4;

// how much is heard, and what a right answer is then worth
export const STEPS = [
  { seconds: 2, points: 4 },
  { seconds: 4, points: 3 },
  { seconds: 8, points: 2 },
  { seconds: 15, points: 1 }
];
export const LONGEST = STEPS[STEPS.length - 1].seconds;
export const FULL_SCORE = SONGS_A_GAME * STEPS[0].points;

// previews often fade in, so the needle lands a little way into them
const FIRST_START = 2;
const LAST_START = 12;

export function shuffled(list, random = Math.random) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const sameTitle = (a, b) => a.title.toLowerCase() === b.title.toLowerCase();

// wrong answers close to the right one, filled up from the whole catalogue
export function choicesFor(id, random = Math.random) {
  const song = getSong(id);
  const wrong = [];
  const near = shuffled(songsLike(id, { limit: 8 }), random);
  for (const other of near.concat(shuffled(SONGS, random))) {
    if (wrong.length === CHOICES - 1) break;
    if (other.id !== id && ![song, ...wrong].some((s) => sameTitle(s, other))) wrong.push(other);
  }
  return shuffled([id, ...wrong.map((s) => s.id)], random);
}

const newRound = (id, random) => ({
  id,
  choices: choicesFor(id, random),
  start: FIRST_START + random() * (LAST_START - FIRST_START),
  step: 0,
  picked: null,
  points: 0
});

// the song ids a game can be played with
export function crateIds(crate, liked = []) {
  if (crate === "chart") return CHART;
  if (crate === "liked") return liked;
  return SONGS.map((s) => s.id);
}

// null when there are not enough songs
export function newGame(crate, ids, random = Math.random) {
  const picked = shuffled([...new Set(ids)], random).slice(0, SONGS_A_GAME);
  if (picked.length < SONGS_A_GAME) return null;
  return { crate, rounds: picked.map((id) => newRound(id, random)), at: 0, phase: "guess" };
}

// best scores from storage or a backup, keeping only possible ones
export function readBest(saved) {
  const score = (crate) => Number(saved && saved[crate]);
  return Object.fromEntries(["all", "chart", "liked"].map((c) => [c, Number.isInteger(score(c)) && score(c) > 0 && score(c) <= FULL_SCORE ? score(c) : 0]));
}

export const roundOf = (game) => game.rounds[game.at];
export const scoreOf = (game) => game.rounds.reduce((sum, r) => sum + r.points, 0);

const withRound = (game, changes, phase = game.phase) => ({
  ...game,
  phase,
  rounds: game.rounds.map((r, i) => (i === game.at ? { ...r, ...changes } : r))
});

export function hearMore(game) {
  const { step } = roundOf(game);
  if (game.phase !== "guess" || step >= STEPS.length - 1) return game;
  return withRound(game, { step: step + 1 });
}

export function guess(game, id) {
  const round = roundOf(game);
  if (game.phase !== "guess" || !round.choices.includes(id)) return game;
  return withRound(game, { picked: id, points: id === round.id ? STEPS[round.step].points : 0 }, "answer");
}

export function nextSong(game) {
  if (game.phase !== "answer") return game;
  const last = game.at === game.rounds.length - 1;
  return { ...game, at: last ? game.at : game.at + 1, phase: last ? "done" : "guess" };
}

// put another song in place of one that will not play
export function swapSong(game, ids, random = Math.random) {
  if (game.phase !== "guess") return game;
  const used = new Set(game.rounds.map((r) => r.id));
  const spare = shuffled(ids.filter((id) => !used.has(id)), random)[0];
  return spare === undefined ? game : withRound(game, newRound(spare, random));
}
