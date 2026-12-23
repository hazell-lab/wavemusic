// the needle drop page. the record stays in place for the whole visit, so it
// keeps turning; only the panel, the score and the label are drawn again.

import { html, raw } from "../core/dom.js";
import { plural } from "../core/format.js";
import { getSong, artistName, albumHref, albumTitle } from "../data/catalogue.js";
import { coverArt } from "../ui/artwork.js";
import { trackList } from "../ui/track-list.js";
import { STEPS, LONGEST, SONGS_A_GAME, FULL_SCORE, roundOf, scoreOf } from "../game/needle.js";
import { sectionHead, ico } from "./parts.js";

const GAP = 0.18;

const points = (n) => plural(n, "point");

// one arc for each amount that can be heard, in proportion to its length
const arcs = STEPS.map(({ seconds }, i) => {
  const from = i ? STEPS[i - 1].seconds : 0;
  return html`<circle class="needle-arc" cx="100" cy="100" r="97" pathLength="${LONGEST}" stroke-dasharray="${seconds - from - GAP} ${LONGEST}" stroke-dashoffset="${-from}"></circle>`;
});

export const whiteLabel = html`<span class="record needle-record"><span class="needle-label" id="needle-label"></span></span>`;

const arm = html`<svg class="needle-arm" viewBox="0 0 200 200">
  <g><path d="M186 20 L180 84 L150 128"></path><path class="needle-head" d="M156 119 L145 135"></path><circle cx="186" cy="20" r="9"></circle></g>
</svg>`;

export function renderNeedle() {
  return {
    title: "Needle Drop",
    html: html`<header class="page-head">
        <h1 class="page-title" tabindex="-1" data-focus-target>Needle Drop</h1>
      </header>
      <div class="needle" id="needle" data-status="idle">
        <div class="needle-side">
          <div class="needle-deck" aria-hidden="true">
            <svg class="needle-ring" viewBox="0 0 200 200">${arcs}
              <circle class="needle-heard" id="needle-heard" cx="100" cy="100" r="97" pathLength="${LONGEST}" stroke-dasharray="0 ${LONGEST * 2}"></circle>
            </svg>
            ${whiteLabel}${arm}
          </div>
          <div class="needle-score" id="needle-score"></div>
        </div>
        <div class="needle-panel" id="needle-panel"></div>
      </div>
      <div id="needle-after"></div>`
  };
}

// what is printed on the record: the song's number, its cover once named, or the score
export function needleLabel(game) {
  if (!game) return "?";
  if (game.phase === "done") return String(scoreOf(game));
  return game.phase === "answer" ? coverArt(getSong(roundOf(game).id).cover, { size: 300, eager: true }) : String(game.at + 1);
}

// ten bars, as tall as the points each song earned
export function needleScore(game) {
  if (!game) return "";
  const done = game.phase === "guess" ? game.at : game.at + 1;
  return html`<ol class="needle-tally" aria-hidden="true">${game.rounds.map(
      (r, i) => html`<li class="${i >= done ? "" : r.points ? "is-right" : "is-wrong"}${i === game.at && game.phase !== "done" ? " is-now" : ""}" style="--points:${r.points}"></li>`
    )}</ol>
    <p class="needle-total">${points(scoreOf(game))}<span class="sr-only"> after ${plural(done, "song")}</span></p>`;
}

const CRATES = [
  ["all", "Everything", "All the built-in songs"],
  ["chart", "The Chart", "This week's twenty"],
  ["liked", "Songs you like", ""]
];

function startPanel({ counts, best, status, waits }) {
  return html`<h2 class="needle-title" id="needle-title" tabindex="-1">Name the song from two seconds of it</h2>
    <p class="needle-intro">Ten songs, four answers each. You hear two seconds, and can ask for more, but the less you need, the more you score.</p>
    <label class="switch needle-wait"><input type="checkbox" id="needle-wait" aria-describedby="needle-wait-text"${raw(waits ? " checked" : "")}>
      <span>Wait for me to press Play</span></label>
    <p class="needle-wait-text" id="needle-wait-text">Each song stays silent until you do, so a screen reader does not talk over it.</p>
    <ul class="needle-crates" aria-label="Choose what to play with">${CRATES.map(([id, title, text]) => {
      const enough = counts[id] >= SONGS_A_GAME;
      const words = html`<span class="needle-crate-title">${title}</span>
        <span class="needle-crate-text">${id !== "liked" ? text : enough ? plural(counts.liked, "song") : `Like ${SONGS_A_GAME} songs to play with your own. You have ${counts.liked}.`}</span>`;
      if (id === "liked" && !enough) return html`<li class="needle-crate is-locked">${words}</li>`;
      return html`<li><button class="needle-crate" type="button" data-action="needle-start" data-crate="${id}" aria-disabled="${status === "ready" ? "false" : "true"}">
        ${words}${best[id] ? html`<span class="needle-best">Best ${String(best[id])}</span>` : ""}${ico("play")}</button></li>`;
    })}</ul>
    ${status === "ready" ? "" : html`<p class="needle-note">${status === "error" ? "The previews could not load, so there is nothing to play yet. Check your connection and try again." : "Loading previews…"}</p>`}`;
}

function choice(game, id, i) {
  const round = roundOf(game);
  const song = getSong(id);
  const answered = game.phase === "answer";
  const right = answered && id === round.id;
  const wrong = answered && !right && id === round.picked;
  return html`<li><button class="needle-choice${right ? " is-right" : wrong ? " is-wrong" : ""}" type="button" id="needle-choice-${i + 1}"
    data-action="needle-guess" data-id="${id}" aria-disabled="${answered ? "true" : "false"}">
    <span class="needle-key" aria-hidden="true">${right ? ico("check") : wrong ? ico("close") : String(i + 1)}</span>
    <span class="needle-choice-text"><span class="needle-choice-title">${song.title}</span>
      <span class="needle-choice-artist">${artistName(song)}</span></span>
    ${right ? html`<span class="sr-only">, the right answer</span>` : wrong ? html`<span class="sr-only">, your answer</span>` : ""}
  </button></li>`;
}

function guessTools(round, { failed, waits }) {
  const more = STEPS[round.step + 1];
  if (failed) {
    return html`<p class="needle-note">This preview would not play.</p>
      <div class="needle-tools"><button class="btn" type="button" id="needle-swap" data-action="needle-swap">${ico("disc")}<span>Try another song</span></button></div>`;
  }
  return html`<p class="needle-note">A right answer now is worth ${points(STEPS[round.step].points)}.</p>
    <div class="needle-tools">
      <button class="btn" type="button" id="needle-again" data-action="needle-again">${ico("play")}<span>${waits ? "Play " + STEPS[round.step].seconds + " seconds" : "Replay"}</span></button>
      ${more ? html`<button class="btn" type="button" id="needle-more" data-action="needle-more">${ico("plus")}<span>Hear ${String(more.seconds)} seconds for ${points(more.points)}</span></button>` : ""}
    </div>`;
}

function answerTools(game, { isLiked }) {
  const { id } = roundOf(game);
  const song = getSong(id);
  const liked = isLiked(id);
  const album = albumHref(song);
  const record = albumTitle(song);
  return html`<p class="needle-note">${record === "Single" ? "A single" : "From " + record}${song.year ? ", " + song.year : ""}</p>
    <div class="needle-tools">
      <button class="btn btn-primary" type="button" id="needle-next" data-action="needle-next"><span>${game.at === game.rounds.length - 1 ? "See your score" : "Next song"}</span>${ico("chevronRight")}</button>
      <button class="btn" type="button" id="needle-sound" data-action="needle-sound">${soundButton("playing")}</button>
      <button class="icon-btn like-btn${liked ? " is-on" : ""}" type="button" id="needle-like" data-action="like" data-id="${id}" aria-pressed="${liked ? "true" : "false"}" aria-label="Like ${song.title}">${ico("heart")}</button>
      ${album ? html`<a class="icon-btn" href="${album}" aria-label="Open the page of this record" title="Open the record">${ico("album")}</a>` : ""}
    </div>`;
}

export const soundButton = (status) => (status === "playing" || status === "loading" ? html`${ico("pause")}<span>Pause</span>` : html`${ico("play")}<span>Play</span>`);

function verdict(game) {
  const { points: won } = roundOf(game);
  if (game.phase === "guess") return "Which song is this?";
  return won ? "Right, for " + points(won) : "Not this time";
}

function songPanel(game, options) {
  const round = roundOf(game);
  const place = `Song ${game.at + 1} of ${game.rounds.length}`;
  // focus lands on the heading, so it says which song this is as well
  return html`<p class="kicker" aria-hidden="true">${place}</p>
    <h2 class="needle-title" id="needle-title" tabindex="-1"><span class="sr-only">${place}. </span>${verdict(game)}</h2>
    ${options.silent ? html`<p class="needle-silent">The sound is off. <button class="text-btn" type="button" id="needle-unmute" data-action="needle-unmute">Turn it on</button></p>` : ""}
    <ol class="needle-choices">${round.choices.map((id, i) => choice(game, id, i))}</ol>
    ${game.phase === "guess" ? guessTools(round, options) : answerTools(game, options)}`;
}

function endPanel(game, { newBest, best }) {
  const score = scoreOf(game);
  const share = score / FULL_SCORE;
  const words = share >= 0.75 ? "You know these by heart." : share >= 0.5 ? "A good ear." : "Plenty of new songs to get to know.";
  return html`<h2 class="needle-title needle-title-end" id="needle-title" tabindex="-1">${String(score)} out of ${String(FULL_SCORE)}</h2>
    <p class="needle-intro">${words} ${newBest ? "That is your best score with these songs." : "Your best with these songs is " + best[game.crate] + "."}</p>
    <div class="needle-tools">
      <button class="btn btn-primary" type="button" data-action="needle-start" data-crate="${game.crate}">${ico("play")}<span>Play again</span></button>
      <button class="btn" type="button" data-action="needle-quit">${ico("disc")}<span>Change songs</span></button>
      <button class="btn" type="button" data-action="needle-share">${ico("share")}<span>Share score</span></button>
    </div>`;
}

export function needlePanel(game, options) {
  if (!game) return startPanel(options);
  return game.phase === "done" ? endPanel(game, options) : songPanel(game, options);
}

// after a game, its songs: first the ones worth another listen
export function needleAfter(game, ctx) {
  if (!game || game.phase !== "done") return "";
  const list = (title, id, rounds) =>
    rounds.length
      ? html`<section class="section" aria-labelledby="${id}">
          ${sectionHead(title, { id, kicker: plural(rounds.length, "song") })}
          ${trackList({ id, ids: rounds.map((r) => r.id), source: "Needle Drop", label: title, ctx: ctx.track })}
        </section>`
      : "";
  return html`${list("The ones that got away", "needle-missed", game.rounds.filter((r) => !r.points))}
    ${list("The ones you named", "needle-named", game.rounds.filter((r) => r.points))}`;
}
