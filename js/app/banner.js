// the catalogue banner: loading, failed, or running on saved previews

import { html, raw } from "../core/dom.js";
import { icon } from "../ui/icons.js";

export function createBanner(banner) {
  let timer = null;

  function show(markup, tone) {
    banner.innerHTML = String(markup);
    banner.dataset.tone = tone;
    banner.hidden = false;
  }

  return function render(state) {
    clearTimeout(timer);
    if (state.status === "loading") {
      // only mention loading if it takes a moment
      timer = setTimeout(() => {
        show(html`<span class="banner-dot" aria-hidden="true"></span><span>Loading previews and artwork from Apple Music…</span>`, "info");
      }, 700);
      return;
    }
    if (state.status === "error") {
      show(
        html`${raw(icon("alert"))}<span>${state.error} Track listings still work, but nothing can play.</span>
          <button class="btn" type="button" data-action="retry-catalogue">Try again</button>`,
        "error"
      );
      return;
    }
    if (state.status === "ready" && state.savedAt) {
      // apple was unreachable, so the app runs on the last lookup it saved
      const day = new Date(state.savedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
      show(
        html`${raw(icon("alert"))}<span>Apple Music could not be reached, so WaveMusic is using the previews it saved on ${day}. Most should still play.</span>
          <button class="btn" type="button" data-action="retry-catalogue">Try again</button>`,
        "info"
      );
      return;
    }
    banner.hidden = true;
  };
}
