import { test } from "node:test";
import assert from "node:assert/strict";
import { BARS, loudness, spread, measure, levelAt, loadWaveform, knownWaveform, isFrugal } from "../js/player/waveform.js";

const reply = { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };

test("loudness averages each slice of the signal", () => {
  assert.deepEqual(loudness([0, 0, 1, -1], 2), [0, 1]);
  assert.deepEqual(loudness([], 3), [0, 0, 0]);
});

test("spread fills 0 to 1 and copes with silence", () => {
  const out = spread([0.5, 0.75, 1]);
  assert.equal(out[2], 1);
  assert.ok(out[0] > 0 && out[0] < out[1]);
  assert.deepEqual(spread([0, 0]), [0, 0]);
});

test("a quiet half and a loud half show up in the bars and the levels", () => {
  const samples = Array.from({ length: 4000 }, (_, i) => (i < 2000 ? 0.05 : 0.9) * (i % 2 ? 1 : -1));
  const wave = measure(samples, 10);
  assert.equal(wave.bars.length, BARS);
  assert.ok(wave.bars[5] < 0.1 && wave.bars[BARS - 5] > 0.9);
  assert.ok(levelAt(wave, 1) < 0.1 && levelAt(wave, 9) > 0.9);
  assert.equal(levelAt(wave, 99), 0);
  assert.equal(levelAt(null, 1), 0);
});

test("a preview is fetched once, then remembered", async () => {
  let calls = 0;
  const options = { fetchImpl: async () => (calls++, reply), decodeImpl: async () => ({ samples: [0.1, 0.9], seconds: 1 }), frugal: false };
  const first = await loadWaveform("https://x.test/a", options);
  assert.equal(await loadWaveform("https://x.test/a", options), first);
  assert.equal(knownWaveform("https://x.test/a"), first);
  assert.equal(calls, 1);
});

test("failures and spared connections give no waveform instead of an error", async () => {
  const decodeImpl = async () => ({ samples: [1], seconds: 1 });
  assert.equal(await loadWaveform("https://x.test/b", { fetchImpl: async () => { throw new Error("offline"); }, decodeImpl, frugal: false }), null);
  assert.equal(await loadWaveform("https://x.test/c", { fetchImpl: async () => ({ ok: false }), decodeImpl, frugal: false }), null);
  assert.equal(await loadWaveform("https://x.test/d", { fetchImpl: async () => reply, decodeImpl, frugal: true }), null);
  assert.equal(await loadWaveform(""), null);
});

test("slow connections and data saving are spared, unknown ones are not", () => {
  assert.equal(isFrugal(undefined), false);
  assert.equal(isFrugal({ effectiveType: "4g", saveData: false }), false);
  assert.equal(isFrugal({ effectiveType: "3g" }), true);
  assert.equal(isFrugal({ effectiveType: "slow-2g" }), true);
  assert.equal(isFrugal({ effectiveType: "4g", saveData: true }), true);
});
