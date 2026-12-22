// draws a measured preview behind the seek bar: a quiet copy of the bars, and
// a lit copy that is clipped at the playhead. the range input stays on top, so
// seeking by keyboard, touch and screen reader is unchanged.

import { BARS } from "../player/waveform.js";

const HEIGHT = 100;
const SHORTEST = 5;

function outline(bars) {
  return bars
    .map((value, i) => {
      const tall = SHORTEST + value * (HEIGHT - SHORTEST);
      return "M" + (i + 0.2).toFixed(1) + " " + ((HEIGHT - tall) / 2).toFixed(1) + "h.6v" + tall.toFixed(1) + "h-.6z";
    })
    .join("");
}

export function createWave(node) {
  const paths = Array.from(node.querySelectorAll("path"));
  node.querySelectorAll("svg").forEach((svg) => svg.setAttribute("viewBox", "0 0 " + BARS + " " + HEIGHT));
  return {
    show(wave) {
      const d = outline(wave.bars);
      paths.forEach((path) => path.setAttribute("d", d));
      node.classList.add("has-wave");
    },
    hide() {
      node.classList.remove("has-wave");
    }
  };
}
