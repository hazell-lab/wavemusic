// opening a record from its cover: the cover that was clicked grows into the
// one on the page. browsers without view transitions just change page.

import { prefersReducedMotion } from "../core/dom.js";

export const canMorph = () => typeof document.startViewTransition === "function" && !prefersReducedMotion();

const NAME = "cover";
let source = null;
let latest = 0;
let moving = Promise.resolve();

// resolves once no cover is travelling, so a page is not redrawn under one
export const whenStill = () => moving;

export function watchMorph(view) {
  view.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target.closest('a[href^="#"]');
    const art = link && link.querySelector(".art");
    source = art ? { art, hash: link.getAttribute("href") } : null;
  });
}

// render runs with true when a cover is travelling
export function morphTo(view, render) {
  const from = source;
  source = null;
  const turn = ++latest;
  if (!from || !from.art.isConnected || from.hash !== location.hash || !canMorph()) {
    render(false);
    return;
  }

  // the small copy is already loaded, so it stands in until the large one is
  const small = from.art.querySelector("img.is-loaded");
  const stand = small && !from.art.classList.contains("art-mosaic") ? small.currentSrc : "";
  let to = null;
  from.art.style.viewTransitionName = NAME;
  const transition = document.startViewTransition(() => {
    from.art.style.viewTransitionName = "";
    // a newer page was opened before this one could be drawn
    if (turn !== latest) return;
    render(true);
    to = view.querySelector(".hero-art .art");
    if (!to) return;
    to.style.viewTransitionName = NAME;
    if (stand) {
      to.style.backgroundImage = 'url("' + stand + '")';
      to.style.backgroundSize = "cover";
    }
  });
  transition.ready.catch(() => {});
  moving = transition.finished
    .catch(() => {})
    .then(() => {
      if (to) to.style.viewTransitionName = "";
    });
}
