// draws the cover art for curated collections and mixes, the idle player
// cover and the app icon. album artwork comes from apple music instead.
// usage: node scripts/build-art.js

import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COLLECTIONS, PALETTES } from "../js/data/catalogue.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// same text always gives the same number, so covers are stable between runs
function seedOf(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function random(seed) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// an svg used as an image cannot see the page's font, so each cover carries the
// few letters the covers need. a title with a new letter needs a new subset of
// bricolage grotesque (weight 600)
const LETTERS = (await readFile(path.join(ROOT, "scripts/cover-letters.woff2"))).toString("base64");
const COVER_FONT = `<style>@font-face{font-family:"Cover";src:url(data:font/woff2;base64,${LETTERS}) format("woff2")}text{font-family:"Cover","Segoe UI","Helvetica Neue",Arial,sans-serif;font-weight:600}</style>`;

const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// a record seen from above: grooves, a label and a spindle hole
function record(cx, cy, r, primary, highlight, rand) {
  const rings = [];
  const count = 9 + Math.floor(rand() * 5);
  for (let i = 0; i < count; i++) {
    const rr = r * (0.42 + (0.58 * i) / count);
    rings.push(
      `<circle cx="${cx}" cy="${cy}" r="${rr.toFixed(1)}" fill="none" stroke="${primary}" stroke-width="${(0.8 + rand() * 1.6).toFixed(2)}" opacity="${(0.25 + rand() * 0.5).toFixed(2)}"/>`
    );
  }
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#0c0b0a" opacity="0.55"/>
  ${rings.join("\n  ")}
  <circle cx="${cx}" cy="${cy}" r="${(r * 0.34).toFixed(1)}" fill="${primary}"/>
  <circle cx="${cx}" cy="${cy}" r="${(r * 0.26).toFixed(1)}" fill="none" stroke="${highlight}" stroke-width="2" opacity="0.7"/>
  <circle cx="${cx}" cy="${cy}" r="7" fill="#0c0b0a"/>`;
}

// a cassette: shell, paper label, a window with two hubs and the tape between
function cassette(cx, cy, w, primary, highlight, rand) {
  const h = Math.round(w * 0.63);
  const x = cx - w / 2;
  const y = cy - h / 2;
  const hubY = y + h * 0.5;
  const hubR = w * 0.085;
  const left = cx - w * 0.2;
  const right = cx + w * 0.2;
  const pack = (r) => `<circle cx="${left}" cy="${hubY}" r="${r.toFixed(1)}" fill="#0c0b0a" opacity="0.8"/>`;
  const teeth = (hx) =>
    [0, 60, 120, 180, 240, 300]
      .map((a) => {
        const rad = (a * Math.PI) / 180;
        return `<line x1="${(hx + Math.cos(rad) * hubR * 0.45).toFixed(1)}" y1="${(hubY + Math.sin(rad) * hubR * 0.45).toFixed(1)}" x2="${(hx + Math.cos(rad) * hubR * 0.85).toFixed(1)}" y2="${(hubY + Math.sin(rad) * hubR * 0.85).toFixed(1)}" stroke="${highlight}" stroke-width="3"/>`;
      })
      .join("");
  const tilt = (rand() * 8 - 4).toFixed(1);
  return `<g transform="rotate(${tilt} ${cx} ${cy})">
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="#0c0b0a" opacity="0.55"/>
  <rect x="${x + 6}" y="${y + 6}" width="${w - 12}" height="${h - 12}" rx="10" fill="${primary}" opacity="0.9"/>
  <rect x="${x + 22}" y="${y + 20}" width="${w - 44}" height="${h * 0.62}" rx="6" fill="${highlight}" opacity="0.92"/>
  <line x1="${x + 38}" y1="${y + 40}" x2="${x + w - 38}" y2="${y + 40}" stroke="#0c0b0a" stroke-width="1.5" opacity="0.35"/>
  <rect x="${left - hubR * 2.1}" y="${hubY - hubR * 1.5}" width="${right - left + hubR * 4.2}" height="${hubR * 3}" rx="${hubR * 1.5}" fill="#0c0b0a" opacity="0.88"/>
  ${pack(hubR * (1.2 + rand() * 0.3))}
  <circle cx="${left}" cy="${hubY}" r="${hubR}" fill="#1c1a17" stroke="${highlight}" stroke-width="2"/>${teeth(left)}
  <circle cx="${right}" cy="${hubY}" r="${hubR}" fill="#1c1a17" stroke="${highlight}" stroke-width="2"/>${teeth(right)}
  <path d="M${x + w * 0.3} ${y + h - 6} l14 -26 h${w * 0.4 - 28} l14 26z" fill="#0c0b0a" opacity="0.5"/>
</g>`;
}

// an open reel seen face on: a flanged spool with three windows over the tape pack
function reel(cx, cy, r, primary, highlight, rand) {
  const turn = Math.round(rand() * 120);
  const windows = [0, 120, 240]
    .map((a) => {
      const start = ((a + turn) * Math.PI) / 180;
      const end = ((a + turn + 78) * Math.PI) / 180;
      const ri = r * 0.3;
      const ro = r * 0.82;
      const p = (rad, rr) => (cx + Math.cos(rad) * rr).toFixed(1) + " " + (cy + Math.sin(rad) * rr).toFixed(1);
      return `<path d="M${p(start, ri)} L${p(start, ro)} A${ro} ${ro} 0 0 1 ${p(end, ro)} L${p(end, ri)} A${ri} ${ri} 0 0 0 ${p(start, ri)}z" fill="#0c0b0a" opacity="0.72"/>`;
    })
    .join("\n  ");
  const pack = r * (0.55 + rand() * 0.2);
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${primary}" opacity="0.95"/>
  <circle cx="${cx}" cy="${cy}" r="${pack.toFixed(1)}" fill="#2a1d12" opacity="0.9"/>
  ${windows}
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${highlight}" stroke-width="3" opacity="0.6"/>
  <circle cx="${cx}" cy="${cy}" r="${(r * 0.18).toFixed(1)}" fill="${highlight}"/>
  <circle cx="${cx}" cy="${cy}" r="9" fill="#0c0b0a"/>`;
}

// split a title over at most two lines
function titleLines(title) {
  if (title.length <= 12) return [title];
  const words = title.split(" ");
  let best = [title];
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const diff = Math.abs(a.length - b.length);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = [a, b];
    }
  }
  return best;
}

// collections are records; mixes alternate between cassettes and open reels,
// so a grid of mixes does not repeat the same picture
function motif(item, index, primary, highlight, rand) {
  if (item.kind !== "mix") {
    // drawn in this order so existing collection covers stay the same
    const cx = 300 + Math.round(rand() * 120);
    const cy = 150 + Math.round(rand() * 90);
    const r = 190 + Math.round(rand() * 40);
    return record(cx, cy, r, primary, highlight, rand);
  }
  if (index % 2 === 0) return cassette(270 + Math.round(rand() * 40), 170 + Math.round(rand() * 30), 380, primary, highlight, rand);
  return reel(310 + Math.round(rand() * 80), 160 + Math.round(rand() * 50), 175 + Math.round(rand() * 25), primary, highlight, rand);
}

function collectionCover(item, index) {
  const [primary, deep, highlight] = PALETTES[item.id];
  const rand = random(seedOf(item.id));
  const lines = titleLines(item.title);
  const size = lines.some((l) => l.length > 12) ? 50 : 58;
  const baseY = 452 - (lines.length - 1) * (size + 2);
  const text = lines
    .map((line, i) => `<text x="36" y="${baseY + i * (size + 2)}" font-size="${size}" fill="#f3eee6" letter-spacing="-1.5">${escape(line)}</text>`)
    .join("\n  ");
  const label = item.kind === "mix" ? "WaveMusic mix" : "WaveMusic collection";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="${escape(item.title)}">
  ${COVER_FONT}
  <rect width="512" height="512" fill="${deep}"/>
  <rect y="330" width="512" height="182" fill="#0c0b0a" opacity="0.35"/>
  ${motif(item, index, primary, highlight, rand)}
  <rect x="36" y="${baseY - size - 26}" width="34" height="3" fill="${primary}"/>
  <text x="36" y="490" font-size="22" fill="#f3eee6" opacity="0.7">${label}</text>
  ${text}
</svg>
`;
}

function idleCover() {
  const rand = random(seedOf("idle"));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="WaveMusic">
  <rect width="512" height="512" fill="#141311"/>
  ${record(256, 256, 210, "#3a362f", "#ffab40", rand)}
  <circle cx="256" cy="256" r="71" fill="#1c1a17"/>
  <circle cx="256" cy="256" r="7" fill="#ffab40"/>
</svg>
`;
}

function appIcon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <rect width="64" height="64" rx="14" fill="#0c0b0a"/>
  <circle cx="32" cy="32" r="22" fill="none" stroke="#ffab40" stroke-width="3"/>
  <circle cx="32" cy="32" r="14" fill="none" stroke="#ffab40" stroke-width="1.5" opacity="0.55"/>
  <circle cx="32" cy="32" r="5" fill="#ffab40"/>
</svg>
`;
}

async function main() {
  const mixes = COLLECTIONS.filter((c) => c.kind === "mix");
  for (const item of COLLECTIONS) {
    const dir = path.join(ROOT, "assets", "playlists", item.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "cover.svg"), collectionCover(item, mixes.indexOf(item)));
  }
  await writeFile(path.join(ROOT, "assets", "images", "default-cover.svg"), idleCover());
  await writeFile(path.join(ROOT, "assets", "images", "app-icon.svg"), appIcon());
  console.log("Wrote " + COLLECTIONS.length + " collection covers, the idle cover and the app icon.");
}

main();
