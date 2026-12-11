// horizontal rows of tiles. the previous and next buttons scroll a row by
// about one screen and switch off at either end. aria-disabled is used instead
// of disabled so a button never drops keyboard focus when it reaches the end.

import { prefersReducedMotion } from "../core/dom.js";

function syncRail(track) {
  const max = track.scrollWidth - track.clientWidth - 2;
  const fits = max <= 0;
  const nav = document.querySelector('.rail-nav[data-for="' + track.id + '"]');
  if (!nav) return;
  nav.hidden = fits;
  nav.querySelectorAll(".rail-btn").forEach((btn) => {
    const off = btn.dataset.dir === "-1" ? track.scrollLeft <= 2 : track.scrollLeft >= max;
    btn.setAttribute("aria-disabled", off ? "true" : "false");
  });
}

export function syncRails(root) {
  root.querySelectorAll(".rail-track[id]").forEach(syncRail);
}

export function scrollRail(btn) {
  const track = document.getElementById(btn.dataset.target);
  if (!track) return;
  track.scrollBy({ left: Number(btn.dataset.dir) * track.clientWidth * 0.85, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

// remember where each row was scrolled, so a refresh of the page keeps it
export function railPositions(root) {
  const out = new Map();
  root.querySelectorAll(".rail-track[id]").forEach((track) => out.set(track.id, track.scrollLeft));
  return out;
}

export function restoreRails(root, positions) {
  positions.forEach((left, id) => {
    const track = root.querySelector("#" + CSS.escape(id));
    if (track) track.scrollLeft = left;
  });
}

export function watchRails(root) {
  let frame = 0;
  root.addEventListener(
    "scroll",
    (event) => {
      const track = event.target;
      if (!(track instanceof Element) || !track.classList.contains("rail-track")) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => syncRail(track));
    },
    { capture: true, passive: true }
  );
  window.addEventListener("resize", () => syncRails(root), { passive: true });
}
