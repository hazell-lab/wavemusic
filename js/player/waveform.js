// the shape of a preview, measured from its own audio. the file is fetched and
// decoded on the side, so the <audio> element that plays it is never touched
// and playback works the same when this fails.

export const BARS = 72;
const LEVELS_PER_SECOND = 20;
const KEEP = 24;
const DECODE_RATE = 22050;

const cache = new Map();

// average loudness (rms) of a signal in equal slices
export function loudness(samples, slices) {
  const out = new Array(slices).fill(0);
  const size = samples.length / slices;
  if (!size) return out;
  for (let i = 0; i < slices; i++) {
    const from = Math.floor(i * size);
    const to = Math.max(from + 1, Math.floor((i + 1) * size));
    let sum = 0;
    for (let j = from; j < to; j++) sum += (samples[j] || 0) ** 2;
    out[i] = Math.sqrt(sum / (to - from));
  }
  return out;
}

// spread values over 0 to 1. modern masters are loud all the way through, so
// most of the quiet floor is taken off to let the changes show
export function spread(values) {
  const max = Math.max(...values);
  if (!(max > 0)) return values.map(() => 0);
  const floor = Math.min(...values) * 0.8;
  return values.map((v) => (v - floor) / (max - floor));
}

export function measure(samples, seconds) {
  return {
    bars: spread(loudness(samples, BARS)),
    levels: spread(loudness(samples, Math.max(1, Math.round(seconds * LEVELS_PER_SECOND))))
  };
}

// how loud the preview is at a moment, from 0 to 1
export function levelAt(wave, time) {
  if (!wave) return 0;
  return wave.levels[Math.floor(time * LEVELS_PER_SECOND)] || 0;
}

// a browser that does not share its cache with the player downloads the preview
// a second time for the bars, so slow connections and data saving are spared
export const isFrugal = (connection) => !!connection && (!!connection.saveData || /2g|3g/.test(connection.effectiveType || ""));

async function decode(buffer) {
  const context = new OfflineAudioContext(1, 1, DECODE_RATE);
  const audio = await context.decodeAudioData(buffer);
  return { samples: audio.getChannelData(0), seconds: audio.duration };
}

export const knownWaveform = (url) => cache.get(url) || null;

// null when the preview cannot be read or the connection should be spared
export async function loadWaveform(url, { fetchImpl = globalThis.fetch, decodeImpl = decode, frugal = isFrugal(globalThis.navigator?.connection) } = {}) {
  if (!url) return null;
  if (cache.has(url)) return cache.get(url);
  if (frugal) return null;
  try {
    const response = await fetchImpl(url);
    if (!response.ok) return null;
    const { samples, seconds } = await decodeImpl(await response.arrayBuffer());
    const wave = measure(samples, seconds);
    cache.set(url, wave);
    if (cache.size > KEEP) cache.delete(cache.keys().next().value);
    return wave;
  } catch {
    return null;
  }
}
