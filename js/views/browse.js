// browse and search. the form stays in place while typing; only the results
// region re-renders, so focus and the caret are never lost.

import { html, raw } from "../core/dom.js";
import { plural } from "../core/format.js";
import * as C from "../data/catalogue.js";
import { search } from "../search/search.js";
import { formatHash } from "../router.js";
import { trackList } from "../ui/track-list.js";
import { mosaicArt } from "../ui/artwork.js";
import { sectionHead, albumTile, singleTile, collectionTile, artistTile, emptyState, artistIndex, playButton, ico } from "./parts.js";

const TYPES = [
  ["all", "Everything"],
  ["songs", "Songs"],
  ["albums", "Albums"],
  ["artists", "Artists"],
  ["collections", "Collections"]
];

// the search lives in the address (#search?q=love&type=songs), so a reload,
// back and forward, and a shared link all show the same results
export function browseQuery(query = {}) {
  const q = typeof query.q === "string" ? query.q : "";
  const type = TYPES.some(([value]) => value === query.type) ? query.type : "all";
  const era = C.decades().some((d) => d.id === query.era) ? query.era : "";
  return { q, type, era };
}

// the address for a browse state, on the plain search page or inside a genre
export const browseHash = (genreId, state) =>
  formatHash(genreId ? "category" : "search", genreId || "", { q: state.q, type: state.type === "all" ? "" : state.type, era: state.era });

// apple music is searched by words, so not inside a genre or a decade
export const wantsApple = (genreId, { q, type, era }) => !!q.trim() && !genreId && !era && (type === "all" || type === "songs");

// the apple music part of the results. ids leaves out songs already listed above
function appleSection(ctx, query, { status, ids }) {
  if (status === "idle") return "";
  const count = ids.length;
  if (status === "ready" && !count) return "";
  return html`<section class="section" aria-labelledby="results-apple">
    ${sectionHead("On Apple Music", {
      id: "results-apple",
      kicker: count ? plural(count, "track") : "",
      action: playButton(ids, "Apple Music: " + query, { label: "Play these", primary: false })
    })}
    ${status === "loading"
      ? html`<p class="apple-note"><span class="apple-disc" aria-hidden="true"></span>Searching Apple Music…</p>`
      : status === "error"
        ? html`<p class="apple-note">Apple Music did not answer. It allows only so many searches a minute, so wait a moment and try again.</p>
            <button class="btn" type="button" data-action="retry-apple">${ico("search")}<span>Try again</span></button>`
        : trackList({ id: "results-apple", ids, source: "Apple Music: " + query, ctx: ctx.track })}
  </section>`;
}

// a shelf built from what this person liked or played last
function becauseShelf(ctx) {
  const seedId = (ctx.lib.liked[0] || ctx.lib.history[0] || {}).id;
  const seed = C.getSong(seedId);
  if (!seed) return "";
  const songs = C.songsLike(seed.id, { exclude: ctx.lib.liked.map((x) => x.id) });
  if (!songs.length) return "";
  const ids = songs.map((s) => s.id);
  const why = ctx.lib.liked[0] && ctx.lib.liked[0].id === seed.id ? "Because you liked" : "Because you played";
  return html`<section class="section" aria-labelledby="browse-because">
    ${sectionHead("“" + seed.title + "”", {
      id: "browse-because",
      kicker: why,
      action: playButton(ids, why + " " + seed.title, { label: "Play these", primary: false })
    })}
    ${trackList({ id: "browse-because", ids, source: why + " " + seed.title, ctx: ctx.track })}
  </section>`;
}

function decadeShelf() {
  return html`<ul class="decades">${C.decades().map(
    (d) => html`<li><a class="decade" href="${formatHash("search", "", { era: d.id })}">
      <span class="decade-name">${d.id.slice(0, 3)}<span class="decade-zero">${d.id.slice(3)}</span></span>
      <span class="decade-count">${plural(d.count, "song")}</span>
    </a></li>`
  )}</ul>`;
}

const catalogue = {
  songs: C.SONGS,
  albums: C.ALBUMS.concat(C.SINGLES.map((s) => ({ ...s, genre: C.getSong(s.song).genre, isSingle: true }))),
  artists: C.ARTISTS,
  collections: C.COLLECTIONS,
  artistName: C.artistName,
  albumTitle: C.albumTitle,
  artistNameById: (id) => (C.getArtist(id) || {}).name || ""
};

function radios(name, options, current, label) {
  return html`<fieldset class="segmented segmented-${name}">
    <legend class="sr-only">${label}</legend>
    ${options.map(
      ([value, text]) => html`<label class="segment">
        <input type="radio" name="${name}" value="${value}"${value === current ? raw(" checked") : ""}>
        <span>${text}</span>
      </label>`
    )}
  </fieldset>`;
}

// each genre is shown by the covers of its own records, most charted first
function genreGrid() {
  return html`<ul class="genres">${C.GENRES.map((g) => {
    const songs = C.songsOfGenre(g.genre);
    const ids = songs
      .map((s) => s.id)
      .sort((a, b) => (C.chartRank(a) || 99) - (C.chartRank(b) || 99));
    return html`<li><a class="genre" href="#category/${g.id}" style="--genre:${C.PALETTES[g.id][0]}">
      ${mosaicArt(ids, { size: 300, className: "genre-art" })}
      <span class="genre-text">
        <span class="genre-name">${g.title}</span>
        <span class="genre-count">${plural(songs.length, "song")}</span>
      </span>
    </a></li>`;
  })}</ul>`;
}

export function renderResults(ctx, genreId, state) {
  const genre = C.getGenre(genreId);
  const { q: query, type, era } = browseQuery(state);
  const result = search(catalogue, query, { type, genre: genre ? genre.genre : "", era });

  if (!query.trim() && !genre && !era) {
    return {
      summary: "",
      html: html`${becauseShelf(ctx)}
        <section class="section" aria-labelledby="browse-decades">
          ${sectionHead("By decade", { id: "browse-decades", kicker: "Go back in time" })}
          ${decadeShelf()}
        </section>
        <section class="section" aria-labelledby="browse-genres">
          ${sectionHead("Genres", { id: "browse-genres", kicker: "Start somewhere" })}
          ${genreGrid()}
        </section>
        <section class="section" aria-labelledby="browse-artists">
          ${sectionHead("Every artist", { id: "browse-artists", kicker: "A to Z" })}
          ${artistIndex(C.ARTISTS.slice().sort((a, b) => a.name.localeCompare(b.name)))}
        </section>`
    };
  }

  const words = query.trim();
  const found = wantsApple(genre && genre.id, { q: query, type, era }) ? ctx.apple(words) : { status: "idle", ids: [] };
  const listed = new Set(result.songs.map((s) => s.id));
  const extra = { status: found.status, ids: found.ids.filter((id) => !listed.has(id)) };
  const apple = appleSection(ctx, words, extra);

  const scope = (genre ? " in " + genre.title : "") + (era ? " from the " + era : "");
  if (!result.total && String(apple)) {
    return {
      summary:
        extra.status === "loading"
          ? "Searching Apple Music for “" + words + "”"
          : extra.status === "error"
            ? "No results for “" + words + "” yet, because Apple Music did not answer"
            : plural(extra.ids.length, "result") + " for “" + words + "” on Apple Music",
      apple,
      html: html`<div id="apple-results">${apple}</div>`
    };
  }
  if (!result.total) {
    const empty = {
      summary: query.trim() ? "No results for " + query.trim() + scope : "Nothing" + scope + " for this filter",
      html: emptyState({
        title: query.trim() ? "No matches for “" + query.trim() + "”" + scope + "." : "Nothing" + scope + " matches this filter.",
        text: "Check the spelling, try fewer words, or widen the filters. Search covers song titles, artists, albums, genres and collections.",
        action: html`<button class="btn" type="button" data-action="reset-browse">${ico("close")}<span>Clear search and filters</span></button>`
      })
    };
    return { summary: empty.summary, apple: empty.html, html: html`<div id="apple-results">${empty.html}</div>` };
  }

  const summary = plural(result.total, "result") + (query.trim() ? " for “" + query.trim() + "”" : "") + scope + (extra.ids.length ? ", and " + plural(extra.ids.length, "more song") + " on Apple Music" : "");
  const songIds = result.songs.map((s) => s.id);
  const parts = [];

  if (result.songs.length) {
    parts.push(html`<section class="section" aria-labelledby="results-songs">
      ${sectionHead("Songs", {
        id: "results-songs",
        kicker: plural(result.songs.length, "track"),
        action: playButton(songIds, !query.trim() ? (genre ? genre.title : "The " + era) : "Search results", { label: "Play these", primary: false })
      })}
      ${trackList({ id: "results-songs", ids: songIds, source: !query.trim() ? (genre ? genre.title : "The " + era) : "Search: " + query.trim(), ctx: ctx.track })}
    </section>`);
  }
  if (result.artists.length) {
    parts.push(html`<section class="section" aria-labelledby="results-artists">
      ${sectionHead("Artists", { id: "results-artists" })}
      <div class="wall wall-small">${result.artists.map(artistTile)}</div>
    </section>`);
  }
  if (result.albums.length) {
    parts.push(html`<section class="section" aria-labelledby="results-albums">
      ${sectionHead("Albums and singles", { id: "results-albums" })}
      <div class="wall wall-small">${result.albums.map((a) => (a.isSingle ? singleTile(C.getSingle(a.id)) : albumTile(a)))}</div>
    </section>`);
  }
  if (result.collections.length) {
    parts.push(html`<section class="section" aria-labelledby="results-collections">
      ${sectionHead("Collections", { id: "results-collections" })}
      <div class="wall wall-small">${result.collections.map(collectionTile)}</div>
    </section>`);
  }
  return { summary, apple, jump: extra.ids.length > 0, html: html`${parts}<div id="apple-results">${apple}</div>` };
}

export function render(ctx, genreId = "", query = {}) {
  const genre = C.getGenre(genreId);
  const state = browseQuery(query);
  const genreOptions = [["", "All genres"], ...C.GENRES.map((g) => [g.id, g.title])];
  const results = renderResults(ctx, genre ? genre.id : "", state);

  return {
    title: genre ? genre.title : "Browse",
    html: html`<header class="page-head">
        <p class="kicker">${genre ? "Genre" : state.era ? "Decade" : "Search"}</p>
        <h1 class="page-title" tabindex="-1" data-focus-target>${genre ? genre.title : state.era ? "The " + state.era : "Browse"}</h1>
        ${genre ? html`<p class="page-sub">${plural(C.songsOfGenre(genre.genre).length, "song")}, ${plural(C.ARTISTS.filter((a) => a.genre === genre.genre).length, "artist")}</p>` : ""}
      </header>

      <form class="browse-form" role="search" aria-label="Browse the catalogue" data-action="submit-search" id="browse-form">
        <label class="sr-only" for="search-input">Search songs, artists, albums and collections</label>
        <div class="browse-input">
          ${ico("search")}
          <input id="search-input" type="search" value="${state.q}" placeholder="Search by song, artist, album or mood"
            autocomplete="off" spellcheck="false" aria-describedby="browse-summary">
          <button class="icon-btn browse-clear" type="button" data-action="clear-search" aria-label="Clear search"${
            state.q ? "" : raw(" hidden")
          }>${ico("close")}</button>
        </div>
        <div class="browse-filters">
          ${radios("type", TYPES, state.type, "Result type")}
          ${radios("genre", genreOptions, genre ? genre.id : "", "Genre")}
          ${state.era
            ? html`<a class="filter-chip" href="${browseHash(genre ? genre.id : "", { ...state, era: "" })}" aria-label="Remove the ${state.era} filter">
                <span>${state.era}</span>${ico("close")}</a>`
            : ""}
        </div>
      </form>

      <div class="browse-status">
        <p class="browse-summary" id="browse-summary" role="status" aria-live="polite">${results.summary}</p>
        <button class="text-btn apple-jump" id="apple-jump" type="button" data-action="jump-apple"${results.jump ? "" : raw(" hidden")}>Go to the Apple Music songs</button>
      </div>
      <div class="browse-results" id="browse-results">${results.html}</div>`
  };
}
