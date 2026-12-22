// plays a short piece of a preview on an audio element of its own, so a game
// never touches the queue or the place in the song of the main player.

import { createAudioEngine } from "../player/audio-engine.js";

const CHECK_MS = 40;

export function createSnippet({ audio, longest, onStatus = () => {}, onProgress = () => {} }) {
  let start = 0;
  let length = 0;
  let timer = null;

  const heard = () => Math.max(0, engine.currentTime - start);

  const engine = createAudioEngine(audio, {
    status(status) {
      clearInterval(timer);
      if (status === "playing") timer = setInterval(check, CHECK_MS);
      onStatus(status);
    },
    // a preview shorter than usual is started earlier, so all of it fits
    duration(seconds) {
      if (!seconds || seconds >= start + longest) return;
      start = Math.max(0, seconds - longest);
      engine.seek(start);
    }
  });

  function check() {
    onProgress(Math.min(heard(), length));
    if (heard() >= length) engine.pause();
  }

  return {
    // play from the start of the piece
    play(url, { from, seconds }) {
      length = seconds;
      onProgress(0);
      if (engine.src === url && engine.status !== "error") {
        engine.seek(start);
        return engine.play();
      }
      start = from;
      return engine.load(url, { autoplay: true, startAt: from });
    },
    // let the rest of the song play from where it is
    playOn() {
      length = Infinity;
      if (engine.status === "ended") engine.seek(start);
      return engine.play();
    },
    pause: () => engine.pause(),
    unload: () => engine.unload(),
    setVolume(volume, muted) {
      engine.setVolume(volume);
      engine.setMuted(muted || volume === 0);
    },
    get status() {
      return engine.status;
    },
    get src() {
      return engine.src;
    }
  };
}
