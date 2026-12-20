// Generates 40 original kids coloring pages as SVG region data.
// Output: lib/coloring-game/pages.json
// Every fillable area is a closed shape with class="region", fill #ffffff,
// stroke #333. Non-fillable details (eyes, mouths) are plain dark shapes.
// All artwork is original, code-authored vector shapes (no tracing).
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const R = (inner) => inner; // region markup already carries class="region"
const reg = (attrs) => `class="region" ${attrs} fill="#ffffff" stroke="#333" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;
const dark = (attrs) => `${attrs} fill="#333"`;

// ---------- shared scenery ----------
const sky = () => `<rect ${reg('x="0" y="0" width="800" height="600" stroke-width="0"')}/>`;
const sun = (x, y, r = 46) => {
  let rays = '';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    rays += `<line x1="${x + Math.cos(a) * (r + 8)}" y1="${y + Math.sin(a) * (r + 8)}" x2="${x + Math.cos(a) * (r + 26)}" y2="${y + Math.sin(a) * (r + 26)}" stroke="#333" stroke-width="5" stroke-linecap="round"/>`;
  }
  return `${rays}<circle ${reg(`cx="${x}" cy="${y}" r="${r}"`)}/>`;
};
const cloud = (x, y, s = 1) =>
  `<path ${reg(`d="M${x} ${y} a${34 * s} ${26 * s} 0 0 1 ${32 * s}-${26 * s} a${40 * s} ${30 * s} 0 0 1 ${38 * s}-${16 * s} a${36 * s} ${28 * s} 0 0 1 ${34 * s} ${22 * s} a${30 * s} ${24 * s} 0 0 1 ${26 * s} ${20 * s} z"`)}/>`;
const ground = (y = 470) =>
  `<path ${reg(`d="M0 ${y} Q200 ${y - 38} 400 ${y - 4} T800 ${y - 8} L800 600 L0 600 Z"`)}/>`;
const pond = (x, y, rx = 130, ry = 38) => `<ellipse ${reg(`cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"`)}/>`;
const tree = (x, y, s = 1, apples = 0) => {
  let a = '';
  const spots = [[-18, -52], [22, -30], [0, -78], [-30, -20], [30, -60]];
  for (let i = 0; i < apples; i++) a += `<circle ${reg(`cx="${x + spots[i][0] * s}" cy="${y + spots[i][1] * s}" r="${11 * s}" stroke-width="4"`)}/>`;
  return `<path ${reg(`d="M${x - 14 * s} ${y} L${x - 6 * s} ${y - 90 * s} L${x + 8 * s} ${y - 90 * s} L${x + 16 * s} ${y} Z"`)}/>` +
    `<circle ${reg(`cx="${x}" cy="${y - 128 * s}" r="${52 * s}"`)}/>` +
    `<circle ${reg(`cx="${x - 42 * s}" cy="${y - 98 * s}" r="${34 * s}"`)}/>` +
    `<circle ${reg(`cx="${x + 42 * s}" cy="${y - 98 * s}" r="${34 * s}"`)}/>` + a;
};
const flower = (x, y, s = 1, petals = 5) => {
  let p = '';
  for (let i = 0; i < petals; i++) {
    const a = (i * 2 * Math.PI) / petals - Math.PI / 2;
    p += `<circle ${reg(`cx="${x + Math.cos(a) * 15 * s}" cy="${y + Math.sin(a) * 15 * s}" r="${11 * s}" stroke-width="4"`)}/>`;
  }
  return `<path d="M${x} ${y + 10 * s} L${x} ${y + 52 * s}" stroke="#333" stroke-width="5" stroke-linecap="round"/>` +
    `<path ${reg(`d="M${x} ${y + 36 * s} q${-20 * s} ${-4 * s} ${-24 * s} ${-18 * s} q${18 * s} ${-2 * s} ${24 * s} ${10 * s} Z" stroke-width="4"`)}/>` +
    p + `<circle ${reg(`cx="${x}" cy="${y}" r="${9 * s}" stroke-width="4"`)}/>`;
};
const grass = (x, y, s = 1) =>
  `<path ${reg(`d="M${x} ${y} q${5 * s} ${-24 * s} ${12 * s} 0 q${5 * s} ${-18 * s} ${11 * s} 0 Z" stroke-width="4"`)}/>`;
const star = (x, y, s = 1) =>
  `<path ${reg(`d="M${x} ${y - 16 * s} L${x + 5 * s} ${y - 5 * s} L${x + 16 * s} ${y - 4 * s} L${x + 7 * s} ${y + 3 * s} L${x + 10 * s} ${y + 14 * s} L${x} ${y + 7 * s} L${x - 10 * s} ${y + 14 * s} L${x - 7 * s} ${y + 3 * s} L${x - 16 * s} ${y - 4 * s} L${x - 5 * s} ${y - 5 * s} Z" stroke-width="4"`)}/>`;
const heart = (x, y, s = 1) =>
  `<path ${reg(`d="M${x} ${y + 14 * s} C${x - 26 * s} ${y - 4 * s} ${x - 14 * s} ${y - 24 * s} ${x} ${y - 10 * s} C${x + 14 * s} ${y - 24 * s} ${x + 26 * s} ${y - 4 * s} ${x} ${y + 14 * s} Z" stroke-width="4"`)}/>`;
const butterfly = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 6 * s} ${y} Q${x - 38 * s} ${y - 30 * s} ${x - 58 * s} ${y - 14 * s} Q${x - 70 * s} ${y + 6 * s} ${x - 40 * s} ${y + 14 * s} Q${x - 16 * s} ${y + 20 * s} ${x - 6 * s} ${y + 8 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x + 6 * s} ${y} Q${x + 38 * s} ${y - 30 * s} ${x + 58 * s} ${y - 14 * s} Q${x + 70 * s} ${y + 6 * s} ${x + 40 * s} ${y + 14 * s} Q${x + 16 * s} ${y + 20 * s} ${x + 6 * s} ${y + 8 * s} Z" stroke-width="4"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y + 4 * s}" rx="${8 * s}" ry="${20 * s}" stroke-width="4"`)}/>` +
  `<path d="M${x - 4 * s} ${y - 14 * s} q${-12 * s} ${-14 * s} ${-22 * s} ${-16 * s} M${x + 4 * s} ${y - 14 * s} q${12 * s} ${-14 * s} ${22 * s} ${-16 * s}" fill="none" stroke="#333" stroke-width="4" stroke-linecap="round"/>`;
const bird = (x, y, s = 1) =>
  `<path ${reg(`d="M${x} ${y} q${16 * s} ${-16 * s} ${34 * s} ${-10 * s} q${-4 * s} ${12 * s} ${6 * s} ${18 * s} q${-16 * s} ${16 * s} ${-34 * s} ${10 * s} q${-14 * s} ${-4 * s} ${-6 * s} ${-18 * s} Z" stroke-width="4"`)}/>` +
  `<circle ${dark(`cx="${x + 24 * s}" cy="${y - 2 * s}" r="${3.5 * s}"`)}/>`;
const snowflake = (x, y, s = 1) => {
  let lines = '';
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    lines += `<line x1="${x - Math.cos(a) * 14 * s}" y1="${y - Math.sin(a) * 14 * s}" x2="${x + Math.cos(a) * 14 * s}" y2="${y + Math.sin(a) * 14 * s}" stroke="#333" stroke-width="4" stroke-linecap="round"/>`;
  }
  return lines + `<circle ${reg(`cx="${x}" cy="${y}" r="${5 * s}" stroke-width="3"`)}/>`;
};
const gift = (x, y, w = 70, h = 56) =>
  `<rect ${reg(`x="${x}" y="${y}" width="${w}" height="${h}" rx="6"`)}/>` +
  `<rect ${reg(`x="${x - 6}" y="${y - 16}" width="${w + 12}" height="18" rx="6"`)}/>` +
  `<rect ${reg(`x="${x + w / 2 - 8}" y="${y - 16}" width="16" height="${h + 16}" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x + w / 2 - 12}" cy="${y - 24}" r="10" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x + w / 2 + 12}" cy="${y - 24}" r="10" stroke-width="4"`)}/>`;
const balloon = (x, y, s = 1) =>
  `<ellipse ${reg(`cx="${x}" cy="${y}" rx="${30 * s}" ry="${38 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 7 * s} ${y + 38 * s} L${x + 7 * s} ${y + 38 * s} L${x} ${y + 50 * s} Z" stroke-width="4"`)}/>` +
  `<path d="M${x} ${y + 50 * s} q${10 * s} ${22 * s} 0 ${44 * s}" fill="none" stroke="#333" stroke-width="3"/>`;
const moon = (x, y, s = 1) =>
  `<path ${reg(`d="M${x + 20 * s} ${y - 34 * s} A${40 * s} ${40 * s} 0 1 0 ${x + 20 * s} ${y + 34 * s} A${30 * s} ${30 * s} 0 1 1 ${x + 20 * s} ${y - 34 * s} Z"`)}/>`;
const rainbow = (x, y, s = 1) => {
  let arcs = '';
  [150, 122, 94, 66].forEach((r) => {
    arcs += `<path ${reg(`d="M${x - r * s} ${y} A${r * s} ${r * s} 0 0 1 ${x + r * s} ${y} L${x + (r - 26) * s} ${y} A${(r - 26) * s} ${(r - 26) * s} 0 0 0 ${x - (r - 26) * s} ${y} Z" stroke-width="4"`)}/>`;
  });
  return arcs;
};

// ---------- capybara (our mascot, from the verified prototype paths) ----------
const capybara = (x, y, s = 1, flip = false) => {
  const t = flip ? `translate(${x + 470 * s} ${y}) scale(${-s} ${s})` : `translate(${x} ${y}) scale(${s})`;
  return `<g transform="${t}">` +
    `<path ${reg('d="M10 180 Q0 70 90 40 Q190 8 280 42 Q350 68 345 145 Q340 205 260 212 L90 212 Q22 212 10 180 Z" stroke-width="6"')}/>` +
    `<path ${reg('d="M80 190 Q90 135 175 128 Q265 122 305 155 Q315 190 260 198 L110 198 Q85 198 80 190 Z"')}/>` +
    `<path ${reg('d="M265 70 Q260 -5 325 -22 Q400 -40 432 12 Q460 58 438 102 Q415 142 350 140 Q280 138 265 70 Z" stroke-width="6"')}/>` +
    `<path ${reg('d="M380 50 Q428 42 438 72 Q444 102 415 112 Q382 120 372 95 Q364 68 380 50 Z"')}/>` +
    `<circle ${reg('cx="308" cy="-12" r="20"')}/>` +
    `<circle ${reg('cx="335" cy="80" r="17" stroke-width="4"')}/>` +
    `<circle ${dark('cx="360" cy="32" r="9"')}/>` +
    `<ellipse ${dark('cx="420" cy="80" rx="8" ry="6"')}/>` +
    `<path d="M400 102 Q412 110 424 102" fill="none" stroke="#333" stroke-width="4" stroke-linecap="round"/>` +
    `<path ${reg('d="M60 208 L60 242 Q60 254 74 254 L96 254 Q108 254 108 242 L108 208 Z"')}/>` +
    `<path ${reg('d="M250 208 L250 242 Q250 254 264 254 L286 254 Q298 254 298 242 L298 208 Z"')}/>` +
    `</g>`;
};
const orangeOnHead = (x, y, s = 1) =>
  `<circle ${reg(`cx="${x}" cy="${y}" r="${23 * s}"`)}/><path ${reg(`d="M${x} ${y - 22 * s} Q${x + 14 * s} ${y - 42 * s} ${x + 34 * s} ${y - 38 * s} Q${x + 28 * s} ${y - 18 * s} ${x + 8 * s} ${y - 16 * s} Z" stroke-width="4"`)}/>`;

// ---------- animals ----------
const cat = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 60 * s} ${y + 90 * s} Q${x - 95 * s} ${y + 20 * s} ${x - 40 * s} ${y - 30 * s} L${x + 40 * s} ${y - 30 * s} Q${x + 95 * s} ${y + 20 * s} ${x + 60 * s} ${y + 90 * s} Z"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y - 62 * s}" r="${52 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 48 * s} ${y - 92 * s} L${x - 40 * s} ${y - 128 * s} L${x - 12 * s} ${y - 102 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 48 * s} ${y - 92 * s} L${x + 40 * s} ${y - 128 * s} L${x + 12 * s} ${y - 102 * s} Z"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y + 42 * s}" rx="${34 * s}" ry="${42 * s}"`)}/>` +
  `<path ${reg(`d="M${x + 58 * s} ${y + 80 * s} Q${x + 120 * s} ${y + 70 * s} ${x + 112 * s} ${y + 6 * s} Q${x + 108 * s} ${y - 22 * s} ${x + 88 * s} ${y - 16 * s} Q${x + 96 * s} ${y + 40 * s} ${x + 54 * s} ${y + 56 * s} Z"`)}/>` +
  `<circle ${dark(`cx="${x - 20 * s}" cy="${y - 68 * s}" r="${6 * s}"`)}/><circle ${dark(`cx="${x + 20 * s}" cy="${y - 68 * s}" r="${6 * s}"`)}/>` +
  `<path d="M${x - 6 * s} ${y - 48 * s} Q${x} ${y - 40 * s} ${x + 6 * s} ${y - 48 * s}" fill="none" stroke="#333" stroke-width="4" stroke-linecap="round"/>` +
  `<path d="M${x - 52 * s} ${y - 52 * s} L${x - 30 * s} ${y - 48 * s} M${x + 52 * s} ${y - 52 * s} L${x + 30 * s} ${y - 48 * s}" stroke="#333" stroke-width="3" stroke-linecap="round"/>`;
const dog = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 80 * s} ${y + 60 * s} Q${x - 90 * s} ${y - 30 * s} ${x - 20 * s} ${y - 44 * s} Q${x + 60 * s} ${y - 52 * s} ${x + 84 * s} ${y + 4 * s} Q${x + 96 * s} ${y + 56 * s} ${x + 40 * s} ${y + 64 * s} L${x - 40 * s} ${y + 64 * s} Z"`)}/>` +
  `<circle ${reg(`cx="${x + 62 * s}" cy="${y - 56 * s}" r="${44 * s}"`)}/>` +
  `<path ${reg(`d="M${x + 28 * s} ${y - 84 * s} Q${x + 6 * s} ${y - 40 * s} ${x + 22 * s} ${y - 8 * s} Q${x + 44 * s} ${y - 16 * s} ${x + 46 * s} ${y - 52 * s} Q${x + 44 * s} ${y - 80 * s} ${x + 28 * s} ${y - 84 * s} Z"`)}/>` +
  `<ellipse ${reg(`cx="${x + 92 * s}" cy="${y - 38 * s}" rx="${20 * s}" ry="${14 * s}"`)}/>` +
  `<circle ${reg(`cx="${x - 30 * s}" cy="${y - 6 * s}" r="${20 * s}" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 84 * s} ${y - 20 * s} Q${x - 128 * s} ${y - 52 * s} ${x - 118 * s} ${y - 84 * s} Q${x - 94 * s} ${y - 88 * s} ${x - 78 * s} ${y - 44 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 56 * s} ${y + 62 * s} L${x - 56 * s} ${y + 94 * s} Q${x - 56 * s} ${y + 104 * s} ${x - 44 * s} ${y + 104 * s} L${x - 28 * s} ${y + 104 * s} Q${x - 18 * s} ${y + 104 * s} ${x - 18 * s} ${y + 94 * s} L${x - 18 * s} ${y + 62 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 40 * s} ${y + 62 * s} L${x + 40 * s} ${y + 94 * s} Q${x + 40 * s} ${y + 104 * s} ${x + 52 * s} ${y + 104 * s} L${x + 68 * s} ${y + 104 * s} Q${x + 78 * s} ${y + 104 * s} ${x + 78 * s} ${y + 94 * s} L${x + 78 * s} ${y + 62 * s} Z"`)}/>` +
  `<circle ${dark(`cx="${x + 66 * s}" cy="${y - 62 * s}" r="${6 * s}"`)}/><ellipse ${dark(`cx="${x + 106 * s}" cy="${y - 42 * s}" rx="${7 * s}" ry="${5 * s}"`)}/>`;
const owl = (x, y, s = 1) =>
  `<ellipse ${reg(`cx="${x}" cy="${y}" rx="${66 * s}" ry="${82 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 56 * s} ${y - 56 * s} L${x - 44 * s} ${y - 88 * s} L${x - 22 * s} ${y - 66 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 56 * s} ${y - 56 * s} L${x + 44 * s} ${y - 88 * s} L${x + 22 * s} ${y - 66 * s} Z"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y + 34 * s}" rx="${40 * s}" ry="${46 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 64 * s} ${y - 16 * s} Q${x - 92 * s} ${y + 26 * s} ${x - 62 * s} ${y + 52 * s} Q${x - 48 * s} ${y + 14 * s} ${x - 52 * s} ${y - 20 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 64 * s} ${y - 16 * s} Q${x + 92 * s} ${y + 26 * s} ${x + 62 * s} ${y + 52 * s} Q${x + 48 * s} ${y + 14 * s} ${x + 52 * s} ${y - 20 * s} Z"`)}/>` +
  `<circle ${reg(`cx="${x - 24 * s}" cy="${y - 34 * s}" r="${17 * s}" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x + 24 * s}" cy="${y - 34 * s}" r="${17 * s}" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 8 * s} ${y - 16 * s} L${x + 8 * s} ${y - 16 * s} L${x} ${y - 2 * s} Z" stroke-width="4"`)}/>` +
  `<circle ${dark(`cx="${x - 24 * s}" cy="${y - 34 * s}" r="${6 * s}"`)}/><circle ${dark(`cx="${x + 24 * s}" cy="${y - 34 * s}" r="${6 * s}"`)}/>`;
const fish = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 110 * s} ${y} Q${x - 40 * s} ${y - 62 * s} ${x + 50 * s} ${y - 44 * s} Q${x + 110 * s} ${y - 26 * s} ${x + 110 * s} ${y} Q${x + 110 * s} ${y + 26 * s} ${x + 50 * s} ${y + 44 * s} Q${x - 40 * s} ${y + 62 * s} ${x - 110 * s} ${y} Z"`)}/>` +
  `<path ${reg(`d="M${x - 104 * s} ${y} L${x - 156 * s} ${y - 44 * s} Q${x - 142 * s} ${y} ${x - 156 * s} ${y + 44 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 10 * s} ${y - 50 * s} Q${x + 16 * s} ${y - 84 * s} ${x + 44 * s} ${y - 78 * s} Q${x + 40 * s} ${y - 54 * s} ${x + 16 * s} ${y - 44 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 6 * s} ${y + 16 * s} Q${x + 36 * s} ${y + 44 * s} ${x + 62 * s} ${y + 34 * s} Q${x + 48 * s} ${y + 8 * s} ${x + 20 * s} ${y + 4 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 52 * s} ${y - 34 * s} Q${x - 36 * s} ${y} ${x - 52 * s} ${y + 34 * s} Q${x - 66 * s} ${y} ${x - 52 * s} ${y - 34 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 14 * s} ${y - 40 * s} Q${x} ${y} ${x - 14 * s} ${y + 40 * s} Q${x - 28 * s} ${y} ${x - 14 * s} ${y - 40 * s} Z" stroke-width="4"`)}/>` +
  `<circle ${dark(`cx="${x + 72 * s}" cy="${y - 10 * s}" r="${7 * s}"`)}/>`;
const turtle = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 120 * s} ${y + 40 * s} Q${x - 110 * s} ${y - 60 * s} ${x} ${y - 66 * s} Q${x + 110 * s} ${y - 60 * s} ${x + 120 * s} ${y + 40 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 44 * s} ${y - 58 * s} L${x + 44 * s} ${y - 58 * s} L${x + 62 * s} ${y - 8 * s} L${x + 30 * s} ${y + 34 * s} L${x - 30 * s} ${y + 34 * s} L${x - 62 * s} ${y - 8 * s} Z" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x + 138 * s}" cy="${y + 6 * s}" r="${30 * s}"`)}/>` +
  `<ellipse ${reg(`cx="${x - 96 * s}" cy="${y + 52 * s}" rx="${30 * s}" ry="${13 * s}"`)}/>` +
  `<ellipse ${reg(`cx="${x + 96 * s}" cy="${y + 52 * s}" rx="${30 * s}" ry="${13 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 118 * s} ${y + 16 * s} L${x - 148 * s} ${y + 34 * s} L${x - 114 * s} ${y + 40 * s} Z"`)}/>` +
  `<circle ${dark(`cx="${x + 148 * s}" cy="${y - 2 * s}" r="${6 * s}"`)}/>` +
  `<path d="M${x + 150 * s} ${y + 16 * s} Q${x + 158 * s} ${y + 22 * s} ${x + 164 * s} ${y + 14 * s}" fill="none" stroke="#333" stroke-width="4" stroke-linecap="round"/>`;
const elephant = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 110 * s} ${y + 40 * s} Q${x - 120 * s} ${y - 70 * s} ${x - 20 * s} ${y - 84 * s} Q${x + 80 * s} ${y - 92 * s} ${x + 104 * s} ${y - 20 * s} Q${x + 118 * s} ${y + 40 * s} ${x + 60 * s} ${y + 48 * s} L${x - 60 * s} ${y + 48 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 58 * s} ${y - 74 * s} Q${x + 6 * s} ${y - 78 * s} ${x + 2 * s} ${y - 24 * s} Q${x} ${y + 26 * s} ${x + 44 * s} ${y + 34 * s} Q${x + 78 * s} ${y + 8 * s} ${x + 76 * s} ${y - 34 * s} Q${x + 74 * s} ${y - 66 * s} ${x + 58 * s} ${y - 74 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 100 * s} ${y - 30 * s} Q${x + 142 * s} ${y - 8 * s} ${x + 138 * s} ${y + 44 * s} Q${x + 134 * s} ${y + 82 * s} ${x + 112 * s} ${y + 78 * s} Q${x + 96 * s} ${y + 40 * s} ${x + 92 * s} ${y - 6 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 84 * s} ${y + 46 * s} L${x - 84 * s} ${y + 92 * s} Q${x - 84 * s} ${y + 102 * s} ${x - 72 * s} ${y + 102 * s} L${x - 52 * s} ${y + 102 * s} Q${x - 42 * s} ${y + 102 * s} ${x - 42 * s} ${y + 92 * s} L${x - 42 * s} ${y + 46 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 40 * s} ${y + 46 * s} L${x + 40 * s} ${y + 92 * s} Q${x + 40 * s} ${y + 102 * s} ${x + 52 * s} ${y + 102 * s} L${x + 72 * s} ${y + 102 * s} Q${x + 82 * s} ${y + 102 * s} ${x + 82 * s} ${y + 92 * s} L${x + 82 * s} ${y + 46 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 112 * s} ${y - 40 * s} Q${x - 136 * s} ${y} ${x - 124 * s} ${y + 36 * s} Q${x - 106 * s} ${y + 20 * s} ${x - 104 * s} ${y - 14 * s} Z"`)}/>` +
  `<circle ${dark(`cx="${x + 86 * s}" cy="${y - 44 * s}" r="${6 * s}"`)}/>`;
const lion = (x, y, s = 1) => {
  let mane = '';
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    mane += `<path ${reg(`d="M${x + Math.cos(a) * 62 * s} ${y + Math.sin(a) * 62 * s} L${x + Math.cos(a + 0.26) * 104 * s} ${y + Math.sin(a + 0.26) * 104 * s} L${x + Math.cos(a + 0.52) * 62 * s} ${y + Math.sin(a + 0.52) * 62 * s} Z" stroke-width="4"`)}/>`;
  }
  return mane +
    `<circle ${reg(`cx="${x}" cy="${y}" r="${62 * s}"`)}/>` +
    `<circle ${reg(`cx="${x - 44 * s}" cy="${y - 48 * s}" r="${15 * s}" stroke-width="4"`)}/>` +
    `<circle ${reg(`cx="${x + 44 * s}" cy="${y - 48 * s}" r="${15 * s}" stroke-width="4"`)}/>` +
    `<ellipse ${reg(`cx="${x}" cy="${y + 26 * s}" rx="${30 * s}" ry="${22 * s}" stroke-width="4"`)}/>` +
    `<circle ${dark(`cx="${x - 22 * s}" cy="${y - 12 * s}" r="${6 * s}"`)}/><circle ${dark(`cx="${x + 22 * s}" cy="${y - 12 * s}" r="${6 * s}"`)}/>` +
    `<path d="M${x - 8 * s} ${y + 14 * s} L${x + 8 * s} ${y + 14 * s} L${x} ${y + 24 * s} Z" fill="#333"/>`;
};
const rabbit = (x, y, s = 1) =>
  `<ellipse ${reg(`cx="${x - 26 * s}" cy="${y - 118 * s}" rx="${17 * s}" ry="${58 * s}" transform="rotate(-10 ${x - 26 * s} ${y - 118 * s})"`)}/>` +
  `<ellipse ${reg(`cx="${x + 26 * s}" cy="${y - 118 * s}" rx="${17 * s}" ry="${58 * s}" transform="rotate(10 ${x + 26 * s} ${y - 118 * s})"`)}/>` +
  `<ellipse ${reg(`cx="${x - 26 * s}" cy="${y - 118 * s}" rx="${8 * s}" ry="${38 * s}" transform="rotate(-10 ${x - 26 * s} ${y - 118 * s})" stroke-width="4"`)}/>` +
  `<ellipse ${reg(`cx="${x + 26 * s}" cy="${y - 118 * s}" rx="${8 * s}" ry="${38 * s}" transform="rotate(10 ${x + 26 * s} ${y - 118 * s})" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y - 44 * s}" r="${50 * s}"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y + 48 * s}" rx="${58 * s}" ry="${52 * s}"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y + 58 * s}" rx="${32 * s}" ry="${36 * s}"`)}/>` +
  `<ellipse ${reg(`cx="${x - 44 * s}" cy="${y + 98 * s}" rx="${26 * s}" ry="${12 * s}"`)}/>` +
  `<ellipse ${reg(`cx="${x + 44 * s}" cy="${y + 98 * s}" rx="${26 * s}" ry="${12 * s}"`)}/>` +
  `<circle ${dark(`cx="${x - 18 * s}" cy="${y - 52 * s}" r="${6 * s}"`)}/><circle ${dark(`cx="${x + 18 * s}" cy="${y - 52 * s}" r="${6 * s}"`)}/>` +
  `<path d="M${x - 5 * s} ${y - 34 * s} Q${x} ${y - 28 * s} ${x + 5 * s} ${y - 34 * s}" fill="none" stroke="#333" stroke-width="4" stroke-linecap="round"/>`;
const penguin = (x, y, s = 1) =>
  `<ellipse ${reg(`cx="${x}" cy="${y}" rx="${62 * s}" ry="${88 * s}"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y + 22 * s}" rx="${40 * s}" ry="${58 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 58 * s} ${y - 30 * s} Q${x - 88 * s} ${y + 16 * s} ${x - 62 * s} ${y + 48 * s} Q${x - 48 * s} ${y + 8 * s} ${x - 50 * s} ${y - 28 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 58 * s} ${y - 30 * s} Q${x + 88 * s} ${y + 16 * s} ${x + 62 * s} ${y + 48 * s} Q${x + 48 * s} ${y + 8 * s} ${x + 50 * s} ${y - 28 * s} Z"`)}/>` +
  `<ellipse ${reg(`cx="${x - 30 * s}" cy="${y + 92 * s}" rx="${22 * s}" ry="${10 * s}"`)}/>` +
  `<ellipse ${reg(`cx="${x + 30 * s}" cy="${y + 92 * s}" rx="${22 * s}" ry="${10 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 12 * s} ${y - 40 * s} L${x + 12 * s} ${y - 40 * s} L${x} ${y - 26 * s} Z" stroke-width="4"`)}/>` +
  `<circle ${dark(`cx="${x - 20 * s}" cy="${y - 52 * s}" r="${6 * s}"`)}/><circle ${dark(`cx="${x + 20 * s}" cy="${y - 52 * s}" r="${6 * s}"`)}/>`;
const carrot = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 16 * s} ${y} Q${x} ${y - 10 * s} ${x + 16 * s} ${y} Q${x + 10 * s} ${y + 40 * s} ${x} ${y + 66 * s} Q${x - 10 * s} ${y + 40 * s} ${x - 16 * s} ${y} Z"`)}/>` +
  `<path ${reg(`d="M${x - 4 * s} ${y - 4 * s} Q${x - 22 * s} ${y - 30 * s} ${x - 30 * s} ${y - 34 * s} Q${x - 12 * s} ${y - 36 * s} ${x - 2 * s} ${y - 14 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x + 4 * s} ${y - 4 * s} Q${x + 22 * s} ${y - 30 * s} ${x + 30 * s} ${y - 34 * s} Q${x + 12 * s} ${y - 36 * s} ${x + 2 * s} ${y - 14 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x} ${y - 6 * s} Q${x - 2 * s} ${y - 34 * s} ${x + 2 * s} ${y - 42 * s} Q${x + 8 * s} ${y - 26 * s} ${x + 6 * s} ${y - 8 * s} Z" stroke-width="4"`)}/>`;
const bone = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 34 * s} ${y - 8 * s} a${13 * s} ${13 * s} 0 1 1 ${10 * s} ${18 * s} a${13 * s} ${13 * s} 0 1 1 ${-10 * s} ${18 * s} L${x + 34 * s} ${y + 10 * s} a${13 * s} ${13 * s} 0 1 1 ${-10 * s} ${-18 * s} a${13 * s} ${13 * s} 0 1 1 ${10 * s} ${-18 * s} Z" stroke-width="4"`)}/>`;
const bee = (x, y, s = 1) =>
  `<ellipse ${reg(`cx="${x}" cy="${y}" rx="${34 * s}" ry="${26 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 12 * s} ${y - 24 * s} Q${x - 6 * s} ${y} ${x - 12 * s} ${y + 24 * s} Q${x - 22 * s} ${y} ${x - 12 * s} ${y - 24 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x + 12 * s} ${y - 24 * s} Q${x + 18 * s} ${y} ${x + 12 * s} ${y + 24 * s} Q${x + 2 * s} ${y} ${x + 12 * s} ${y - 24 * s} Z" stroke-width="4"`)}/>` +
  `<ellipse ${reg(`cx="${x - 6 * s}" cy="${y - 34 * s}" rx="${18 * s}" ry="${11 * s}" transform="rotate(-24 ${x - 6 * s} ${y - 34 * s})" stroke-width="4"`)}/>` +
  `<ellipse ${reg(`cx="${x + 18 * s}" cy="${y - 32 * s}" rx="${16 * s}" ry="${10 * s}" transform="rotate(20 ${x + 18 * s} ${y - 32 * s})" stroke-width="4"`)}/>` +
  `<circle ${dark(`cx="${x + 26 * s}" cy="${y - 4 * s}" r="${4 * s}"`)}/>`;

// ---------- christmas ----------
const pineTree = (x, y, s = 1, ornaments = 6) => {
  let o = '';
  const spots = [[-30, -70], [26, -96], [-8, -130], [34, -44], [-40, -34], [6, -168], [-20, -104], [18, -140]];
  for (let i = 0; i < ornaments; i++) o += `<circle ${reg(`cx="${x + spots[i][0] * s}" cy="${y + spots[i][1] * s}" r="${10 * s}" stroke-width="4"`)}/>`;
  return `<rect ${reg(`x="${x - 13 * s}" y="${y - 24 * s}" width="${26 * s}" height="${26 * s}"`)}/>` +
    `<path ${reg(`d="M${x - 78 * s} ${y - 20 * s} L${x} ${y - 96 * s} L${x + 78 * s} ${y - 20 * s} Z"`)}/>` +
    `<path ${reg(`d="M${x - 62 * s} ${y - 78 * s} L${x} ${y - 146 * s} L${x + 62 * s} ${y - 78 * s} Z"`)}/>` +
    `<path ${reg(`d="M${x - 44 * s} ${y - 128 * s} L${x} ${y - 188 * s} L${x + 44 * s} ${y - 128 * s} Z"`)}/>` + o +
    star(x, y - 204 * s, 1.1 * s);
};
const snowman = (x, y, s = 1) =>
  `<circle ${reg(`cx="${x}" cy="${y + 58 * s}" r="${58 * s}"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y - 26 * s}" r="${42 * s}"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y - 92 * s}" r="${30 * s}"`)}/>` +
  `<rect ${reg(`x="${x - 34 * s}" y="${y - 126 * s}" width="${68 * s}" height="${12 * s}" rx="5"`)}/>` +
  `<rect ${reg(`x="${x - 22 * s}" y="${y - 156 * s}" width="${44 * s}" height="${32 * s}" rx="5"`)}/>` +
  `<path ${reg(`d="M${x - 30 * s} ${y - 66 * s} Q${x} ${y - 52 * s} ${x + 30 * s} ${y - 66 * s} L${x + 30 * s} ${y - 50 * s} Q${x} ${y - 38 * s} ${x - 30 * s} ${y - 50 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x + 16 * s} ${y - 54 * s} L${x + 34 * s} ${y - 54 * s} L${x + 38 * s} ${y - 8 * s} L${x + 20 * s} ${y - 8 * s} Z" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y - 26 * s}" r="${7 * s}" stroke-width="3"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y + 2 * s}" r="${7 * s}" stroke-width="3"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y + 52 * s}" r="${7 * s}" stroke-width="3"`)}/>` +
  `<path d="M${x - 40 * s} ${y - 20 * s} L${x - 86 * s} ${y - 52 * s} M${x + 40 * s} ${y - 20 * s} L${x + 86 * s} ${y - 52 * s}" stroke="#333" stroke-width="5" stroke-linecap="round"/>` +
  `<path ${reg(`d="M${x - 2 * s} ${y - 94 * s} L${x + 26 * s} ${y - 88 * s} L${x - 2 * s} ${y - 82 * s} Z" stroke-width="4"`)}/>` +
  `<circle ${dark(`cx="${x - 11 * s}" cy="${y - 100 * s}" r="${4 * s}"`)}/><circle ${dark(`cx="${x + 11 * s}" cy="${y - 100 * s}" r="${4 * s}"`)}/>`;
const reindeer = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 30 * s} ${y - 70 * s} Q${x - 78 * s} ${y - 120 * s} ${x - 96 * s} ${y - 168 * s} Q${x - 70 * s} ${y - 160 * s} ${x - 58 * s} ${y - 128 * s} Q${x - 74 * s} ${y - 146 * s} ${x - 88 * s} ${y - 142 * s} Q${x - 62 * s} ${y - 112 * s} ${x - 22 * s} ${y - 84 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x + 30 * s} ${y - 70 * s} Q${x + 78 * s} ${y - 120 * s} ${x + 96 * s} ${y - 168 * s} Q${x + 70 * s} ${y - 160 * s} ${x + 58 * s} ${y - 128 * s} Q${x + 74 * s} ${y - 146 * s} ${x + 88 * s} ${y - 142 * s} Q${x + 62 * s} ${y - 112 * s} ${x + 22 * s} ${y - 84 * s} Z" stroke-width="4"`)}/>` +
  `<ellipse ${reg(`cx="${x - 66 * s}" cy="${y - 52 * s}" rx="${26 * s}" ry="${15 * s}" transform="rotate(-28 ${x - 66 * s} ${y - 52 * s})"`)}/>` +
  `<ellipse ${reg(`cx="${x + 66 * s}" cy="${y - 52 * s}" rx="${26 * s}" ry="${15 * s}" transform="rotate(28 ${x + 66 * s} ${y - 52 * s})"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y}" rx="${58 * s}" ry="${72 * s}"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y + 34 * s}" rx="${34 * s}" ry="${28 * s}"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y + 22 * s}" r="${13 * s}" stroke-width="4"`)}/>` +
  `<circle ${dark(`cx="${x - 22 * s}" cy="${y - 16 * s}" r="${6 * s}"`)}/><circle ${dark(`cx="${x + 22 * s}" cy="${y - 16 * s}" r="${6 * s}"`)}/>`;
const stocking = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 42 * s} ${y - 90 * s} L${x + 42 * s} ${y - 90 * s} L${x + 42 * s} ${y + 10 * s} Q${x + 92 * s} ${y + 26 * s} ${x + 88 * s} ${y + 62 * s} Q${x + 84 * s} ${y + 96 * s} ${x + 40 * s} ${y + 94 * s} L${x - 14 * s} ${y + 94 * s} Q${x - 42 * s} ${y + 92 * s} ${x - 42 * s} ${y + 62 * s} Z"`)}/>` +
  `<rect ${reg(`x="${x - 50 * s}" y="${y - 112 * s}" width="${100 * s}" height="${26 * s}" rx="10"`)}/>` +
  `<path ${reg(`d="M${x - 42 * s} ${y + 8 * s} Q${x} ${y + 26 * s} ${x + 42 * s} ${y + 8 * s} L${x + 42 * s} ${y + 30 * s} Q${x} ${y + 46 * s} ${x - 42 * s} ${y + 30 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 42 * s} ${y + 62 * s} Q${x - 10 * s} ${y + 92 * s} ${x + 30 * s} ${y + 94 * s} L${x - 14 * s} ${y + 94 * s} Q${x - 42 * s} ${y + 92 * s} ${x - 42 * s} ${y + 62 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x + 20 * s} ${y - 112 * s} q${22 * s} ${-26 * s} ${36 * s} ${-8 * s} q${12 * s} ${16 * s} ${-8 * s} ${26 * s} l${-14 * s} ${6 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 30 * s} ${y - 112 * s} q${-8 * s} ${-30 * s} ${8 * s} ${-36 * s} q${14 * s} ${-4 * s} ${16 * s} ${12 * s} l${-2 * s} ${24 * s} Z" stroke-width="4"`)}/>`;
const wreath = (x, y, s = 1) => {
  let leaves = '';
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    leaves += `<ellipse ${reg(`cx="${x + Math.cos(a) * 92 * s}" cy="${y + Math.sin(a) * 92 * s}" rx="${30 * s}" ry="${17 * s}" transform="rotate(${(a * 180) / Math.PI} ${x + Math.cos(a) * 92 * s} ${y + Math.sin(a) * 92 * s})" stroke-width="4"`)}/>`;
  }
  let berries = '';
  [[-64, -64], [70, -52], [-80, 40], [56, 72], [0, -96]].forEach(([dx, dy]) => {
    berries += `<circle ${reg(`cx="${x + dx * s}" cy="${y + dy * s}" r="${10 * s}" stroke-width="4"`)}/>`;
  });
  return `<circle ${reg(`cx="${x}" cy="${y}" r="${92 * s}" stroke-width="4"`)}/>` + leaves + berries +
    `<path ${reg(`d="M${x} ${y + 96 * s} L${x - 34 * s} ${y + 76 * s} Q${x - 48 * s} ${y + 104 * s} ${x - 30 * s} ${y + 116 * s} L${x} ${y + 108 * s} Z" stroke-width="4"`)}/>` +
    `<path ${reg(`d="M${x} ${y + 96 * s} L${x + 34 * s} ${y + 76 * s} Q${x + 48 * s} ${y + 104 * s} ${x + 30 * s} ${y + 116 * s} L${x} ${y + 108 * s} Z" stroke-width="4"`)}/>` +
    `<circle ${reg(`cx="${x}" cy="${y + 100 * s}" r="${11 * s}" stroke-width="4"`)}/>`;
};
const santaHat = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 70 * s} ${y + 30 * s} Q${x - 60 * s} ${y - 60 * s} ${x + 6 * s} ${y - 84 * s} Q${x + 66 * s} ${y - 100 * s} ${x + 84 * s} ${y - 56 * s} Q${x + 92 * s} ${y - 28 * s} ${x + 70 * s} ${y - 16 * s} Q${x + 84 * s} ${y + 8 * s} ${x + 70 * s} ${y + 30 * s} Z"`)}/>` +
  `<rect ${reg(`x="${x - 80 * s}" y="${y + 26 * s}" width="${160 * s}" height="${30 * s}" rx="14"`)}/>` +
  `<circle ${reg(`cx="${x + 76 * s}" cy="${y - 20 * s}" r="${18 * s}"`)}/>`;
const candyCane = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 14 * s} ${y + 70 * s} L${x - 14 * s} ${y - 30 * s} Q${x - 14 * s} ${y - 62 * s} ${x + 14 * s} ${y - 62 * s} Q${x + 42 * s} ${y - 62 * s} ${x + 42 * s} ${y - 34 * s} Q${x + 42 * s} ${y - 12 * s} ${x + 22 * s} ${y - 8 * s} L${x + 14 * s} ${y - 20 * s} Q${x + 22 * s} ${y - 28 * s} ${x + 18 * s} ${y - 40 * s} Q${x + 12 * s} ${y - 46 * s} ${x + 8 * s} ${y - 34 * s} L${x + 14 * s} ${y + 70 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 14 * s} ${y + 30 * s} L${x + 14 * s} ${y + 14 * s} L${x + 14 * s} ${y + 32 * s} L${x - 14 * s} ${y + 48 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 14 * s} ${y - 6 * s} L${x + 14 * s} ${y - 22 * s} L${x + 14 * s} ${y - 4 * s} L${x - 14 * s} ${y + 12 * s} Z" stroke-width="4"`)}/> `;

// ---------- letters & numbers ----------
const bigGlyph = (ch, x, y, size = 300) =>
  `<text ${reg(`x="${x}" y="${y}" font-size="${size}" font-family="Arial, Helvetica, sans-serif" font-weight="900" text-anchor="middle" stroke-width="6" style="paint-order:stroke"`)}>${ch}</text>`;
const apple = (x, y, s = 1) =>
  `<path ${reg(`d="M${x} ${y - 26 * s} Q${x - 40 * s} ${y - 44 * s} ${x - 48 * s} ${y - 2 * s} Q${x - 54 * s} ${y + 44 * s} ${x - 18 * s} ${y + 58 * s} Q${x - 6 * s} ${y + 62 * s} ${x} ${y + 56 * s} Q${x + 6 * s} ${y + 62 * s} ${x + 18 * s} ${y + 58 * s} Q${x + 54 * s} ${y + 44 * s} ${x + 48 * s} ${y - 2 * s} Q${x + 40 * s} ${y - 44 * s} ${x} ${y - 26 * s} Z"`)}/>` +
  `<path d="M${x} ${y - 26 * s} Q${x + 2 * s} ${y - 44 * s} ${x + 10 * s} ${y - 52 * s}" fill="none" stroke="#333" stroke-width="5" stroke-linecap="round"/>` +
  `<path ${reg(`d="M${x + 8 * s} ${y - 48 * s} Q${x + 34 * s} ${y - 62 * s} ${x + 46 * s} ${y - 48 * s} Q${x + 30 * s} ${y - 32 * s} ${x + 12 * s} ${y - 38 * s} Z" stroke-width="4"`)}/>`;
const catFace = (x, y, s = 1) =>
  `<circle ${reg(`cx="${x}" cy="${y}" r="${56 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 50 * s} ${y - 34 * s} L${x - 44 * s} ${y - 76 * s} L${x - 14 * s} ${y - 50 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 50 * s} ${y - 34 * s} L${x + 44 * s} ${y - 76 * s} L${x + 14 * s} ${y - 50 * s} Z"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y + 22 * s}" rx="${24 * s}" ry="${17 * s}" stroke-width="4"`)}/>` +
  `<circle ${dark(`cx="${x - 20 * s}" cy="${y - 8 * s}" r="${6 * s}"`)}/><circle ${dark(`cx="${x + 20 * s}" cy="${y - 8 * s}" r="${6 * s}"`)}/>`;
const dogFace = (x, y, s = 1) =>
  `<circle ${reg(`cx="${x}" cy="${y}" r="${56 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 52 * s} ${y - 30 * s} Q${x - 78 * s} ${y + 6 * s} ${x - 60 * s} ${y + 38 * s} Q${x - 38 * s} ${y + 28 * s} ${x - 38 * s} ${y - 12 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x + 52 * s} ${y - 30 * s} Q${x + 78 * s} ${y + 6 * s} ${x + 60 * s} ${y + 38 * s} Q${x + 38 * s} ${y + 28 * s} ${x + 38 * s} ${y - 12 * s} Z"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y + 24 * s}" rx="${26 * s}" ry="${19 * s}" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x - 26 * s}" cy="${y - 26 * s}" r="${15 * s}" stroke-width="4"`)}/>` +
  `<circle ${dark(`cx="${x - 20 * s}" cy="${y - 10 * s}" r="${6 * s}"`)}/><circle ${dark(`cx="${x + 20 * s}" cy="${y - 10 * s}" r="${6 * s}"`)}/><ellipse ${dark(`cx="${x}" cy="${y + 16 * s}" rx="${8 * s}" ry="${6 * s}"`)}/>`;
const tulip = (x, y, s = 1) =>
  `<path d="M${x} ${y + 6 * s} L${x} ${y + 74 * s}" stroke="#333" stroke-width="5" stroke-linecap="round"/>` +
  `<path ${reg(`d="M${x} ${y + 52 * s} Q${x - 30 * s} ${y + 34 * s} ${x - 34 * s} ${y + 10 * s} Q${x - 12 * s} ${y + 16 * s} ${x} ${y + 34 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 22 * s} ${y - 34 * s} Q${x - 24 * s} ${y + 8 * s} ${x} ${y + 10 * s} Q${x + 24 * s} ${y + 8 * s} ${x + 22 * s} ${y - 34 * s} L${x + 11 * s} ${y - 18 * s} L${x} ${y - 34 * s} L${x - 11 * s} ${y - 18 * s} Z"`)}/>`;
const sunflower = (x, y, s = 1) => {
  let p = '';
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    p += `<ellipse ${reg(`cx="${x + Math.cos(a) * 52 * s}" cy="${y + Math.sin(a) * 52 * s}" rx="${26 * s}" ry="${14 * s}" transform="rotate(${(a * 180) / Math.PI} ${x + Math.cos(a) * 52 * s} ${y + Math.sin(a) * 52 * s})" stroke-width="4"`)}/>`;
  }
  return `<path d="M${x} ${y + 40 * s} L${x} ${y + 190 * s}" stroke="#333" stroke-width="6" stroke-linecap="round"/>` +
    `<path ${reg(`d="M${x} ${y + 120 * s} Q${x - 44 * s} ${y + 104 * s} ${x - 52 * s} ${y + 76 * s} Q${x - 20 * s} ${y + 78 * s} ${x} ${y + 100 * s} Z" stroke-width="4"`)}/>` +
    `<path ${reg(`d="M${x} ${y + 150 * s} Q${x + 44 * s} ${y + 134 * s} ${x + 52 * s} ${y + 106 * s} Q${x + 20 * s} ${y + 108 * s} ${x} ${y + 130 * s} Z" stroke-width="4"`)}/>` +
    p + `<circle ${reg(`cx="${x}" cy="${y}" r="${38 * s}"`)}/>` +
    `<circle ${dark(`cx="${x - 13 * s}" cy="${y - 6 * s}" r="${5 * s}"`)}/><circle ${dark(`cx="${x + 13 * s}" cy="${y - 6 * s}" r="${5 * s}"`)}/>` +
    `<path d="M${x - 14 * s} ${y + 10 * s} Q${x} ${y + 20 * s} ${x + 14 * s} ${y + 10 * s}" fill="none" stroke="#333" stroke-width="4" stroke-linecap="round"/>`;
};
const rose = (x, y, s = 1) =>
  `<path d="M${x} ${y + 16 * s} L${x} ${y + 84 * s}" stroke="#333" stroke-width="5" stroke-linecap="round"/>` +
  `<path ${reg(`d="M${x} ${y + 56 * s} Q${x - 28 * s} ${y + 44 * s} ${x - 32 * s} ${y + 24 * s} Q${x - 12 * s} ${y + 28 * s} ${x} ${y + 42 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 26 * s} ${y - 8 * s} Q${x - 28 * s} ${y - 34 * s} ${x - 6 * s} ${y - 40 * s} Q${x + 4 * s} ${y - 26 * s} ${x + 10 * s} ${y - 40 * s} Q${x + 28 * s} ${y - 32 * s} ${x + 26 * s} ${y - 6 * s} Q${x + 22 * s} ${y + 18 * s} ${x} ${y + 18 * s} Q${x - 22 * s} ${y + 18 * s} ${x - 26 * s} ${y - 8 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 12 * s} ${y - 16 * s} Q${x} ${y - 26 * s} ${x + 12 * s} ${y - 16 * s} Q${x + 12 * s} ${y - 2 * s} ${x} ${y} Q${x - 12 * s} ${y - 2 * s} ${x - 12 * s} ${y - 16 * s} Z" stroke-width="4"`)}/>`;
const vase = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 34 * s} ${y} L${x + 34 * s} ${y} L${x + 44 * s} ${y + 60 * s} Q${x + 46 * s} ${y + 104 * s} ${x} ${y + 106 * s} Q${x - 46 * s} ${y + 104 * s} ${x - 44 * s} ${y + 60 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 40 * s} ${y + 34 * s} Q${x} ${y + 48 * s} ${x + 40 * s} ${y + 34 * s} L${x + 42 * s} ${y + 52 * s} Q${x} ${y + 66 * s} ${x - 42 * s} ${y + 52 * s} Z" stroke-width="4"`)}/>`;
const wateringCan = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 56 * s} ${y - 10 * s} L${x + 40 * s} ${y - 10 * s} L${x + 48 * s} ${y + 66 * s} Q${x + 48 * s} ${y + 82 * s} ${x + 32 * s} ${y + 82 * s} L${x - 40 * s} ${y + 82 * s} Q${x - 56 * s} ${y + 82 * s} ${x - 56 * s} ${y + 66 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 56 * s} ${y + 16 * s} L${x - 104 * s} ${y - 26 * s} L${x - 88 * s} ${y - 40 * s} L${x - 40 * s} ${y - 4 * s} Z"`)}/>` +
  `<ellipse ${reg(`cx="${x - 98 * s}" cy="${y - 34 * s}" rx="${16 * s}" ry="${10 * s}" transform="rotate(-38 ${x - 98 * s} ${y - 34 * s})" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x + 42 * s} ${y - 2 * s} Q${x + 92 * s} ${y + 8 * s} ${x + 84 * s} ${y + 44 * s} Q${x + 76 * s} ${y + 66 * s} ${x + 48 * s} ${y + 58 * s} L${x + 46 * s} ${y + 40 * s} Q${x + 66 * s} ${y + 44 * s} ${x + 66 * s} ${y + 26 * s} Q${x + 66 * s} ${y + 12 * s} ${x + 42 * s} ${y + 12 * s} Z"`)}/>` +
  `<circle ${reg(`cx="${x - 6 * s}" cy="${y + 30 * s}" r="${16 * s}" stroke-width="4"`)}/>`;
const droplet = (x, y, s = 1) =>
  `<path ${reg(`d="M${x} ${y - 16 * s} Q${x + 12 * s} ${y + 2 * s} ${x + 12 * s} ${y + 10 * s} Q${x + 12 * s} ${y + 24 * s} ${x} ${y + 24 * s} Q${x - 12 * s} ${y + 24 * s} ${x - 12 * s} ${y + 10 * s} Q${x - 12 * s} ${y + 2 * s} ${x} ${y - 16 * s} Z" stroke-width="4"`)}/>`;
const fence = (x, y, n = 5, s = 1) => {
  let f = '';
  for (let i = 0; i < n; i++) {
    f += `<path ${reg(`d="M${x + i * 56 * s} ${y} L${x + i * 56 * s} ${y - 64 * s} L${x + (i * 56 + 13) * s} ${y - 80 * s} L${x + (i * 56 + 26) * s} ${y - 64 * s} L${x + (i * 56 + 26) * s} ${y} Z" stroke-width="4"`)}/>`;
  }
  return f + `<rect ${reg(`x="${x - 8 * s}" y="${y - 52 * s}" width="${n * 56 * s}" height="${13 * s}" stroke-width="4"`)}/>` +
    `<rect ${reg(`x="${x - 8 * s}" y="${y - 22 * s}" width="${n * 56 * s}" height="${13 * s}" stroke-width="4"`)}/>`;
};
const cake = (x, y, s = 1) =>
  `<rect ${reg(`x="${x - 80 * s}" y="${y}" width="${160 * s}" height="${56 * s}" rx="8"`)}/>` +
  `<rect ${reg(`x="${x - 58 * s}" y="${y - 44 * s}" width="${116 * s}" height="${46 * s}" rx="8"`)}/>` +
  `<path ${reg(`d="M${x - 58 * s} ${y - 44 * s} Q${x - 30 * s} ${y - 24 * s} ${x - 8 * s} ${y - 40 * s} Q${x + 16 * s} ${y - 22 * s} ${x + 34 * s} ${y - 40 * s} Q${x + 48 * s} ${y - 28 * s} ${x + 58 * s} ${y - 44 * s} L${x + 58 * s} ${y - 56 * s} L${x - 58 * s} ${y - 56 * s} Z" stroke-width="4"`)}/>` +
  `<rect ${reg(`x="${x - 30 * s}" y="${y - 92 * s}" width="${12 * s}" height="${36 * s}" stroke-width="4"`)}/>` +
  `<rect ${reg(`x="${x + 18 * s}" y="${y - 92 * s}" width="${12 * s}" height="${36 * s}" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 24 * s} ${y - 110 * s} Q${x - 16 * s} ${y - 96 * s} ${x - 24 * s} ${y - 92 * s} Q${x - 32 * s} ${y - 96 * s} ${x - 24 * s} ${y - 110 * s} Z" stroke-width="3"`)}/>` +
  `<path ${reg(`d="M${x + 24 * s} ${y - 110 * s} Q${x + 32 * s} ${y - 96 * s} ${x + 24 * s} ${y - 92 * s} Q${x + 16 * s} ${y - 96 * s} ${x + 24 * s} ${y - 110 * s} Z" stroke-width="3"`)}/>` +
  `<circle ${reg(`cx="${x - 48 * s}" cy="${y + 26 * s}" r="${9 * s}" stroke-width="3"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y + 26 * s}" r="${9 * s}" stroke-width="3"`)}/>` +
  `<circle ${reg(`cx="${x + 48 * s}" cy="${y + 26 * s}" r="${9 * s}" stroke-width="3"`)}/>`;
const partyHat = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 34 * s} ${y + 34 * s} L${x} ${y - 44 * s} L${x + 34 * s} ${y + 34 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 22 * s} ${y + 10 * s} L${x + 22 * s} ${y + 10 * s} L${x + 27 * s} ${y + 24 * s} L${x - 27 * s} ${y + 24 * s} Z" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y - 48 * s}" r="${11 * s}" stroke-width="4"`)}/>`;
const umbrella = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 110 * s} ${y} A${110 * s} ${84 * s} 0 0 1 ${x + 110 * s} ${y} Q${x + 82 * s} ${y - 16 * s} ${x + 55 * s} ${y} Q${x + 28 * s} ${y - 16 * s} ${x} ${y} Q${x - 28 * s} ${y - 16 * s} ${x - 55 * s} ${y} Q${x - 82 * s} ${y - 16 * s} ${x - 110 * s} ${y} Z"`)}/>` +
  `<path ${reg(`d="M${x} ${y - 84 * s} L${x + 55 * s} ${y} Q${x + 28 * s} ${y - 16 * s} ${x} ${y} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x} ${y - 84 * s} L${x - 55 * s} ${y} Q${x - 28 * s} ${y - 16 * s} ${x} ${y} Z" stroke-width="4"`)}/>` +
  `<path d="M${x} ${y} L${x} ${y + 110 * s} Q${x} ${y + 128 * s} ${x + 16 * s} ${y + 126 * s}" fill="none" stroke="#333" stroke-width="6" stroke-linecap="round"/>`;
const duck = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 40 * s} ${y} Q${x - 34 * s} ${y - 30 * s} ${x} ${y - 32 * s} Q${x + 34 * s} ${y - 30 * s} ${x + 42 * s} ${y - 6 * s} Q${x + 44 * s} ${y + 16 * s} ${x + 12 * s} ${y + 20 * s} L${x - 24 * s} ${y + 20 * s} Q${x - 42 * s} ${y + 16 * s} ${x - 40 * s} ${y} Z"`)}/>` +
  `<circle ${reg(`cx="${x + 30 * s}" cy="${y - 40 * s}" r="${20 * s}"`)}/>` +
  `<path ${reg(`d="M${x + 46 * s} ${y - 42 * s} L${x + 68 * s} ${y - 34 * s} L${x + 46 * s} ${y - 26 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 18 * s} ${y - 16 * s} Q${x + 8 * s} ${y - 24 * s} ${x + 16 * s} ${y - 6 * s} Q${x} ${y + 4 * s} ${x - 18 * s} ${y - 16 * s} Z" stroke-width="4"`)}/>` +
  `<circle ${dark(`cx="${x + 34 * s}" cy="${y - 44 * s}" r="${4 * s}"`)}/>`;
const hive = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 46 * s} ${y + 56 * s} Q${x - 58 * s} ${y - 10 * s} ${x} ${y - 56 * s} Q${x + 58 * s} ${y - 10 * s} ${x + 46 * s} ${y + 56 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 52 * s} ${y + 8 * s} Q${x} ${y + 24 * s} ${x + 52 * s} ${y + 8 * s} L${x + 50 * s} ${y + 26 * s} Q${x} ${y + 42 * s} ${x - 50 * s} ${y + 26 * s} Z" stroke-width="4"`)}/>` +
  `<ellipse ${reg(`cx="${x}" cy="${y + 44 * s}" rx="${14 * s}" ry="${10 * s}" stroke-width="4"`)}/>` +
  `<path d="M${x} ${y - 56 * s} L${x} ${y - 84 * s}" stroke="#333" stroke-width="5" stroke-linecap="round"/>`;
const pot = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 52 * s} ${y} L${x + 52 * s} ${y} L${x + 40 * s} ${y + 78 * s} Q${x + 38 * s} ${y + 92 * s} ${x + 24 * s} ${y + 92 * s} L${x - 24 * s} ${y + 92 * s} Q${x - 38 * s} ${y + 92 * s} ${x - 40 * s} ${y + 78 * s} Z"`)}/>` +
  `<rect ${reg(`x="${x - 58 * s}" y="${y - 16 * s}" width="${116 * s}" height="${18 * s}" rx="6"`)}/>` +
  `<circle ${reg(`cx="${x}" cy="${y + 42 * s}" r="${14 * s}" stroke-width="4"`)}/>`;
const seaweed = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 10 * s} ${y} Q${x - 26 * s} ${y - 40 * s} ${x - 8 * s} ${y - 76 * s} Q${x + 8 * s} ${y - 104 * s} ${x - 2 * s} ${y - 132 * s} Q${x + 22 * s} ${y - 96 * s} ${x + 10 * s} ${y - 60 * s} Q${x + 24 * s} ${y - 28 * s} ${x + 12 * s} ${y} Z" stroke-width="4"`)}/>`;
const bubble = (x, y, r = 12) => `<circle ${reg(`cx="${x}" cy="${y}" r="${r}" stroke-width="4"`)}/>`;
const shell = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 34 * s} ${y + 18 * s} Q${x - 36 * s} ${y - 22 * s} ${x} ${y - 30 * s} Q${x + 36 * s} ${y - 22 * s} ${x + 34 * s} ${y + 18 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 18 * s} ${y + 18 * s} Q${x - 18 * s} ${y - 12 * s} ${x - 8 * s} ${y - 24 * s} L${x - 2 * s} ${y + 18 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x + 18 * s} ${y + 18 * s} Q${x + 18 * s} ${y - 12 * s} ${x + 8 * s} ${y - 24 * s} L${x + 2 * s} ${y + 18 * s} Z" stroke-width="4"`)}/>`;
const starfish = (x, y, s = 1) => star(x, y, 1.6 * s);
const doghouse = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 70 * s} ${y + 90 * s} L${x - 70 * s} ${y - 10 * s} L${x + 70 * s} ${y - 10 * s} L${x + 70 * s} ${y + 90 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 88 * s} ${y - 8 * s} L${x} ${y - 74 * s} L${x + 88 * s} ${y - 8 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 28 * s} ${y + 90 * s} L${x - 28 * s} ${y + 30 * s} Q${x - 28 * s} ${y + 2 * s} ${x} ${y + 2 * s} Q${x + 28 * s} ${y + 2 * s} ${x + 28 * s} ${y + 30 * s} L${x + 28 * s} ${y + 90 * s} Z"`)}/>`;
const yarn = (x, y, s = 1) =>
  `<circle ${reg(`cx="${x}" cy="${y}" r="${30 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 28 * s} ${y - 12 * s} Q${x} ${y + 2 * s} ${x + 28 * s} ${y - 12 * s} L${x + 24 * s} ${y + 2 * s} Q${x} ${y + 14 * s} ${x - 24 * s} ${y + 2 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 20 * s} ${y + 16 * s} Q${x} ${y + 26 * s} ${x + 20 * s} ${y + 16 * s} L${x + 14 * s} ${y + 26 * s} Q${x} ${y + 34 * s} ${x - 14 * s} ${y + 26 * s} Z" stroke-width="4"`)}/>` +
  `<path d="M${x + 26 * s} ${y + 16 * s} Q${x + 66 * s} ${y + 30 * s} ${x + 84 * s} ${y + 10 * s}" fill="none" stroke="#333" stroke-width="4" stroke-linecap="round"/>`;
const blanket = (x, y, w = 300, h = 90) =>
  `<rect ${reg(`x="${x}" y="${y}" width="${w}" height="${h}" rx="10"`)}/>` +
  `<rect ${reg(`x="${x}" y="${y + h / 3}" width="${w}" height="${h / 3}" stroke-width="4"`)}/>` +
  `<rect ${reg(`x="${x + w / 3}" y="${y}" width="${w / 3}" height="${h}" stroke-width="4"`)}/>`;
const basket = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 52 * s} ${y} L${x + 52 * s} ${y} L${x + 40 * s} ${y + 56 * s} Q${x + 38 * s} ${y + 68 * s} ${x + 24 * s} ${y + 68 * s} L${x - 24 * s} ${y + 68 * s} Q${x - 38 * s} ${y + 68 * s} ${x - 40 * s} ${y + 56 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 52 * s} ${y} Q${x} ${y - 44 * s} ${x + 52 * s} ${y} L${x + 40 * s} ${y} Q${x} ${y - 28 * s} ${x - 40 * s} ${y} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x - 44 * s} ${y + 24 * s} L${x + 44 * s} ${y + 24 * s} L${x + 42 * s} ${y + 38 * s} L${x - 42 * s} ${y + 38 * s} Z" stroke-width="4"`)}/>`;
const pillow = (x, y, s = 1) =>
  `<rect ${reg(`x="${x - 56 * s}" y="${y - 26 * s}" width="${112 * s}" height="${52 * s}" rx="${22 * s}"`)}/>` +
  `<circle ${reg(`cx="${x - 56 * s}" cy="${y - 26 * s}" r="${9 * s}" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x + 56 * s}" cy="${y - 26 * s}" r="${9 * s}" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x - 56 * s}" cy="${y + 26 * s}" r="${9 * s}" stroke-width="4"`)}/>` +
  `<circle ${reg(`cx="${x + 56 * s}" cy="${y + 26 * s}" r="${9 * s}" stroke-width="4"`)}/>`;
const boot = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 16 * s} ${y - 44 * s} L${x + 16 * s} ${y - 44 * s} L${x + 16 * s} ${y + 18 * s} Q${x + 40 * s} ${y + 22 * s} ${x + 40 * s} ${y + 36 * s} Q${x + 40 * s} ${y + 46 * s} ${x + 28 * s} ${y + 46 * s} L${x - 16 * s} ${y + 46 * s} Z"`)}/>` +
  `<rect ${reg(`x="${x - 16 * s}" y="${y - 44 * s}" width="${32 * s}" height="${14 * s}" stroke-width="4"`)}/>`;
const scarf = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 44 * s} ${y} Q${x} ${y + 16 * s} ${x + 44 * s} ${y} L${x + 44 * s} ${y + 22 * s} Q${x} ${y + 36 * s} ${x - 44 * s} ${y + 22 * s} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x + 18 * s} ${y + 18 * s} L${x + 40 * s} ${y + 18 * s} L${x + 44 * s} ${y + 66 * s} L${x + 22 * s} ${y + 66 * s} Z" stroke-width="4"`)}/>`;
const iceBlock = (x, y, s = 1) =>
  `<path ${reg(`d="M${x - 70 * s} ${y + 30 * s} L${x - 46 * s} ${y - 26 * s} L${x + 20 * s} ${y - 40 * s} L${x + 70 * s} ${y - 6 * s} L${x + 58 * s} ${y + 30 * s} Z"`)}/>` +
  `<path ${reg(`d="M${x - 46 * s} ${y - 26 * s} L${x - 10 * s} ${y + 30 * s} L${x - 70 * s} ${y + 30 * s} Z" stroke-width="4"`)}/>`;
const swimRing = (x, y, s = 1) =>
  `<ellipse ${reg(`cx="${x}" cy="${y}" rx="${120 * s}" ry="${34 * s}"`)}/>` +
  `<path ${reg(`d="M${x - 120 * s} ${y} Q${x - 60 * s} ${y - 26 * s} ${x - 30 * s} ${y - 30 * s} L${x - 24 * s} ${y + 30 * s} Q${x - 80 * s} ${y + 28 * s} ${x - 120 * s} ${y} Z" stroke-width="4"`)}/>` +
  `<path ${reg(`d="M${x + 120 * s} ${y} Q${x + 60 * s} ${y - 26 * s} ${x + 30 * s} ${y - 30 * s} L${x + 24 * s} ${y + 30 * s} Q${x + 80 * s} ${y + 28 * s} ${x + 120 * s} ${y} Z" stroke-width="4"`)}/>`;
const bunting = (x, y, w = 560) => {
  let f = `<path d="M${x} ${y} Q${x + w / 2} ${y + 56} ${x + w} ${y}" fill="none" stroke="#333" stroke-width="4"/>`;
  for (let i = 0; i < 7; i++) {
    const fx = x + 30 + i * ((w - 60) / 6);
    const fy = y + 8 + Math.sin((i / 6) * Math.PI) * 30;
    f += `<path ${reg(`d="M${fx - 20} ${fy} L${fx + 20} ${fy} L${fx} ${fy + 34} Z" stroke-width="4"`)}/>`;
  }
  return f;
};
const wave = (x, y, s = 1) =>
  `<path ${reg(`d="M${x} ${y} q${16 * s} ${-14 * s} ${32 * s} 0 q${16 * s} ${14 * s} ${32 * s} 0 q${16 * s} ${-14 * s} ${32 * s} 0 l0 ${10 * s} q${-16 * s} ${12 * s} ${-32 * s} 0 q${-16 * s} ${-12 * s} ${-32 * s} 0 q${-16 * s} ${12 * s} ${-32 * s} 0 Z" stroke-width="4"`)}/>`;

const countRegions = (svg) => (svg.match(/class="region"/g) || []).length;
const ageFor = (n) => (n <= 18 ? '3-5' : n <= 32 ? '6-8' : '9-12');
const page = (slug, title, category, svg) => ({ slug, title, category, age: ageFor(countRegions(svg)), regions: countRegions(svg), svg });

const pages = [
// ---------------- Capybara (8) ----------------
page('capybara-pond', 'Capybara by the Pond', 'Capybara',
  sky() + sun(680, 95, 52) + cloud(70, 110) + cloud(470, 70, 0.8) + ground(470) + pond(620, 520, 140, 42) +
  tree(125, 470, 1.15, 2) + capybara(240, 250, 0.92) + orangeOnHead(592, 205) +
  flower(250, 520, 1.1) + butterfly(364, 150, 0.8) + grass(420, 545) + grass(150, 550)),
page('capybara-orange-tree', 'Capybara Orange Tree', 'Capybara',
  sky() + sun(110, 90) + cloud(430, 80) + ground(480) + tree(620, 480, 1.5, 5) +
  capybara(150, 260, 0.9) + orangeOnHead(492, 218, 0.9) + orangeOnHead(240, 470, 0.8) +
  flower(120, 530) + flower(700, 540, 0.9) + butterfly(300, 140, 0.8) + grass(420, 550)),
page('capybara-swim', 'Capybara Swim Day', 'Capybara',
  sky() + sun(690, 90) + cloud(90, 90) + cloud(380, 130, 0.8) +
  `<path ${reg('d="M0 330 Q200 300 400 328 T800 322 L800 600 L0 600 Z"')}/>` +
  wave(80, 420) + wave(560, 470) + wave(240, 530) +
  capybara(190, 150, 0.95) + swimRing(400, 392, 1.05) + duck(645, 345, 1.15) +
  bubble(150, 300, 14) + bubble(120, 340, 10) + bubble(680, 440, 12)),
page('capybara-picnic', 'Capybara Picnic', 'Capybara',
  sky() + sun(120, 90) + cloud(470, 90) + ground(480) + tree(690, 480, 1.1, 2) +
  blanket(210, 470, 380, 96) + capybara(230, 240, 0.85) + basket(560, 470, 0.9) +
  apple(300, 500, 0.7) + apple(640, 530, 0.6) + flower(110, 540) + flower(720, 545, 0.9) + butterfly(420, 150, 0.8)),
page('capybara-birthday', 'Capybara Birthday', 'Capybara',
  sky() + bunting(120, 40, 560) + ground(500) + balloon(110, 200) + balloon(690, 190, 0.9) +
  capybara(170, 250, 0.9) + partyHat(512, 196, 0.95) + cake(620, 470, 0.95) +
  gift(120, 490, 64, 50) + star(300, 120) + star(560, 100, 0.8) + heart(400, 150, 0.9)),
page('capybara-sleep', 'Capybara Sleepy Night', 'Capybara',
  sky() + moon(660, 100, 1.1) + star(120, 90) + star(280, 140, 0.8) + star(450, 80, 0.9) + star(560, 170, 0.7) +
  ground(500) + pillow(250, 470, 1.1) + capybara(210, 260, 0.88) +
  `<path ${reg('d="M210 430 Q360 400 540 428 L540 500 Q370 478 210 498 Z"')}/>` +
  heart(620, 320, 0.9) + cloud(90, 200, 0.8)),
page('capybara-garden', 'Capybara Garden Helper', 'Capybara',
  sky() + sun(680, 90) + cloud(100, 90) + ground(490) + capybara(140, 270, 0.88) +
  wateringCan(560, 440, 1) + droplet(430, 420) + droplet(400, 460, 0.8) + droplet(460, 470, 0.9) +
  flower(120, 520) + flower(240, 540, 0.9) + flower(360, 525, 1.1) + flower(660, 530) + flower(740, 545, 0.85) + butterfly(300, 150, 0.8)),
page('capybara-rain', 'Capybara Rainy Day', 'Capybara',
  sky() + cloud(120, 90, 1.2) + cloud(480, 70, 1.1) + ground(500) +
  droplet(140, 220) + droplet(260, 260, 0.9) + droplet(620, 230) + droplet(700, 280, 0.85) + droplet(90, 320, 0.8) +
  capybara(190, 270, 0.88) + umbrella(400, 240, 1.05) + pond(400, 545, 190, 30) +
  boot(300, 500, 0.9) + boot(480, 500, 0.9)),
// ---------------- Animals (10) ----------------
page('cat-yarn', 'Cat and Yarn', 'Animals',
  sky() + sun(680, 90) + cloud(90, 90) + ground(500) + cat(360, 330, 1.15) + yarn(560, 510, 1) +
  flower(130, 530) + flower(700, 540, 0.9) + butterfly(590, 150, 0.85) + grass(200, 555)),
page('dog-house', 'Happy Dog', 'Animals',
  sky() + sun(110, 90) + cloud(450, 80) + ground(500) + doghouse(610, 400, 1.05) +
  dog(280, 350, 1.1) + bone(430, 530, 0.95) + flower(110, 540) + grass(150, 560) + grass(700, 555)),
page('owl-night', 'Owl at Night', 'Animals',
  sky() + moon(120, 100, 1.05) + star(300, 90) + star(520, 130, 0.85) + star(680, 80, 0.9) + star(620, 200, 0.7) +
  `<path ${reg('d="M60 430 Q400 390 740 425 L740 462 Q400 428 60 466 Z"')}/>` +
  owl(400, 300, 1.25) + flower(150, 415, 0.8) + flower(650, 408, 0.8) + heart(560, 300, 0.85)),
page('fish-sea', 'Fish in the Sea', 'Animals',
  sky() + bubble(120, 110, 16) + bubble(170, 80, 11) + bubble(640, 90, 14) + bubble(690, 140, 10) + fish(400, 290, 1.25) +
  bubble(590, 180, 15) + bubble(630, 130, 11) + bubble(560, 120, 9) + bubble(180, 200, 12) +
  seaweed(110, 560, 1.1) + seaweed(680, 565, 1.2) + starfish(250, 520, 1) + shell(520, 535, 1) +
  `<path ${reg('d="M0 545 Q200 520 400 542 T800 538 L800 600 L0 600 Z"')}/>`),
page('turtle-beach', 'Turtle on the Beach', 'Animals',
  sky() + sun(690, 90) + cloud(90, 90) + ground(490) + turtle(380, 360, 1.2) +
  shell(140, 535, 0.95) + shell(660, 545, 0.8) + starfish(560, 520, 0.9) + wave(90, 470, 0.9) + grass(720, 540)),
page('elephant-tree', 'Elephant and Tree', 'Animals',
  sky() + sun(110, 90) + cloud(480, 80) + ground(500) + tree(660, 500, 1.25, 3) +
  elephant(320, 330, 1.15) + droplet(560, 230) + droplet(600, 270, 0.85) + droplet(530, 280, 0.75) +
  flower(110, 540) + grass(180, 560)),
page('lion-sun', 'Lion Face', 'Animals',
  sky() + sun(690, 90) + cloud(90, 100) + ground(520) + lion(400, 300, 1.35) +
  flower(120, 540) + flower(680, 545, 0.9) + grass(220, 560) + grass(600, 555) + butterfly(620, 180, 0.8)),
page('rabbit-carrot', 'Rabbit and Carrot', 'Animals',
  sky() + sun(680, 90) + cloud(100, 90) + ground(500) + rabbit(330, 330, 1.15) +
  carrot(540, 480, 1.05) + carrot(620, 500, 0.85) + flower(120, 535) + flower(710, 530, 0.9) + butterfly(560, 150, 0.8)),
page('penguin-snow', 'Penguin in the Snow', 'Animals',
  sky() + snowflake(120, 100) + snowflake(300, 70, 0.85) + snowflake(660, 110, 1.1) + snowflake(540, 180, 0.8) + snowflake(180, 210, 0.75) +
  ground(510) + penguin(400, 320, 1.2) + scarf(400, 300, 1.05) + iceBlock(140, 520, 0.9) + iceBlock(660, 530, 0.8)),
page('butterfly-garden', 'Big Butterfly', 'Animals',
  sky() + sun(110, 90) + cloud(500, 80) + ground(520) + butterfly(400, 280, 1.9) +
  flower(130, 500, 1.1) + flower(280, 530) + flower(540, 525, 1.05) + flower(680, 500, 0.95) + grass(400, 560)),
// ---------------- Flowers (8) ----------------
page('sunflower-bee', 'Sunflower and Bee', 'Flowers',
  sky() + sun(690, 90) + cloud(90, 90) + ground(530) + sunflower(330, 280, 1.25) +
  bee(560, 200, 1.05) + flower(560, 520) + flower(680, 540, 0.9) + grass(150, 555)),
page('tulip-garden', 'Tulip Garden', 'Flowers',
  sky() + sun(680, 90) + cloud(100, 90) + ground(520) + fence(110, 535, 6, 1) +
  tulip(160, 480, 1.15) + tulip(300, 495, 1) + tulip(440, 475, 1.2) + tulip(580, 495, 1.05) + tulip(700, 480, 0.95) +
  butterfly(400, 180, 0.85)),
page('rose-bouquet', 'Rose Bouquet', 'Flowers',
  sky() + sun(110, 90) + cloud(520, 90) + ground(540) + vase(400, 420, 1.15) +
  rose(400, 300, 1.2) + rose(310, 330, 1) + rose(490, 330, 1) + rose(355, 250, 0.9) + rose(450, 250, 0.9) +
  heart(150, 220, 0.9) + heart(650, 240, 0.85)),
page('daisy-garden', 'Daisy Garden', 'Flowers',
  sky() + sun(680, 90) + cloud(90, 90) + ground(520) +
  flower(160, 460, 1.3, 6) + flower(330, 500, 1.05, 6) + flower(490, 455, 1.25, 6) + flower(650, 500, 1, 6) +
  butterfly(400, 200, 1) + grass(240, 560) + grass(580, 555)),
page('watering-flowers', 'Watering the Flowers', 'Flowers',
  sky() + sun(680, 90) + cloud(100, 90) + ground(520) + wateringCan(300, 330, 1.25) +
  droplet(160, 360) + droplet(130, 410, 0.9) + droplet(185, 430, 0.8) +
  flower(150, 500, 1.1) + flower(280, 530) + flower(560, 505, 1.15) + flower(690, 530, 0.95) + butterfly(580, 170, 0.85)),
page('flower-pot', 'Flower in a Pot', 'Flowers',
  sky() + sun(120, 100) + cloud(520, 90) + ground(540) + pot(400, 430, 1.3) +
  flower(400, 330, 1.6, 6) + flower(310, 370, 1) + flower(490, 370, 1) +
  heart(620, 220, 0.9) + butterfly(180, 220, 0.85)),
page('rainbow-garden', 'Rainbow Garden', 'Flowers',
  sky() + rainbow(400, 430, 1.35) + cloud(120, 400, 1.1) + cloud(560, 400, 1.1) + ground(500) +
  flower(160, 520, 1.05) + flower(320, 545) + flower(500, 525, 1.1) + flower(660, 545, 0.95) +
  sun(680, 90) + butterfly(250, 150, 0.85)),
page('bee-hive', 'Bee and Hive', 'Flowers',
  sky() + sun(680, 90) + cloud(90, 90) + ground(530) + tree(620, 530, 1.3, 0) +
  hive(480, 320, 1.05) + bee(360, 240, 1.15) + bee(200, 320, 0.9) +
  flower(150, 510, 1.05) + flower(300, 535) + flower(450, 515, 1.1)),
// ---------------- Christmas (6) ----------------
page('christmas-tree', 'Christmas Tree', 'Christmas',
  sky() + snowflake(110, 100) + snowflake(660, 90, 0.9) + snowflake(560, 180, 0.8) + ground(520) +
  pineTree(400, 520, 1.25, 7) + gift(190, 490, 66, 52) + gift(540, 495, 58, 46) + gift(330, 520, 52, 40)),
page('snowman-winter', 'Snowman', 'Christmas',
  sky() + snowflake(120, 90) + snowflake(320, 140, 0.85) + snowflake(660, 100, 1.05) + snowflake(540, 200, 0.75) +
  ground(520) + snowman(400, 380, 1.25) + pineTree(140, 520, 0.8, 3) + pineTree(670, 525, 0.7, 2)),
page('reindeer-face', 'Reindeer', 'Christmas',
  sky() + snowflake(110, 90) + snowflake(680, 100, 0.95) + star(240, 120, 0.85) + star(560, 150, 0.8) +
  ground(540) + reindeer(400, 330, 1.25) + gift(140, 490, 60, 48) + gift(610, 495, 56, 44) + heart(400, 120, 0.9)),
page('christmas-stocking', 'Christmas Stocking', 'Christmas',
  sky() + snowflake(120, 100) + snowflake(660, 90, 0.9) + ground(540) +
  stocking(340, 330, 1.25) + candyCane(560, 360, 1.1) + gift(120, 480, 62, 50) + gift(610, 490, 56, 44) + star(180, 180, 0.9)),
page('christmas-wreath', 'Christmas Wreath', 'Christmas',
  sky() + snowflake(110, 90) + snowflake(680, 110, 0.9) + star(200, 200, 0.8) + star(600, 210, 0.85) +
  wreath(400, 300, 1.25) + gift(150, 480, 60, 48) + gift(600, 485, 56, 44) + ground(545)),
page('santa-hat-gifts', 'Santa Hat and Gifts', 'Christmas',
  sky() + snowflake(120, 100) + snowflake(660, 90, 1) + snowflake(400, 70, 0.8) + ground(540) +
  santaHat(400, 280, 1.3) + gift(190, 460, 74, 58) + gift(520, 470, 66, 52) + gift(340, 495, 56, 44) + candyCane(640, 380, 0.9)),
// ---------------- Letters & Numbers (8) ----------------
page('letter-a-apple', 'Letter A — Apple', 'Letters & Numbers',
  sky() + sun(680, 90) + cloud(90, 90) + ground(540) + bigGlyph('A', 280, 430, 320) +
  apple(560, 360, 1.5) + flower(140, 530) + flower(690, 535, 0.9)),
page('letter-b-butterfly', 'Letter B — Butterfly', 'Letters & Numbers',
  sky() + sun(110, 90) + cloud(520, 90) + ground(540) + bigGlyph('B', 270, 430, 320) +
  butterfly(560, 320, 1.5) + flower(150, 530) + flower(680, 535, 0.9)),
page('letter-c-cat', 'Letter C — Cat', 'Letters & Numbers',
  sky() + sun(680, 90) + cloud(90, 90) + ground(540) + bigGlyph('C', 270, 430, 320) +
  catFace(560, 340, 1.4) + flower(140, 530) + heart(660, 180, 0.85)),
page('letter-d-dog', 'Letter D — Dog', 'Letters & Numbers',
  sky() + sun(110, 90) + cloud(520, 90) + ground(540) + bigGlyph('D', 270, 430, 320) +
  dogFace(560, 340, 1.4) + heart(560, 480, 1) + flower(150, 530) + flower(690, 535, 0.9)),
page('number-1-sun', 'Number 1 — One Sun', 'Letters & Numbers',
  sky() + cloud(520, 90) + ground(540) + bigGlyph('1', 260, 430, 320) +
  sun(570, 300, 62) + flower(140, 530) + flower(690, 535, 0.9)),
page('number-2-balloons', 'Number 2 — Two Balloons', 'Letters & Numbers',
  sky() + sun(110, 90) + ground(540) + bigGlyph('2', 260, 430, 320) +
  balloon(520, 280, 1.1) + balloon(630, 330, 0.95) + flower(150, 530)),
page('number-3-stars', 'Number 3 — Three Stars', 'Letters & Numbers',
  sky() + moon(680, 100, 1) + cloud(90, 90, 0.9) + cloud(430, 130, 0.75) + ground(540) + bigGlyph('3', 260, 430, 320) +
  star(500, 250, 1.5) + star(610, 330, 1.25) + star(510, 410, 1.1) + heart(150, 180, 0.85) +
  flower(140, 530) + flower(690, 535, 0.9) + star(660, 470, 0.8)),
page('number-5-flowers', 'Number 5 — Five Flowers', 'Letters & Numbers',
  sky() + sun(680, 90) + cloud(90, 90) + ground(540) + bigGlyph('5', 250, 430, 320) +
  flower(470, 330, 1.1) + flower(560, 290, 0.95) + flower(640, 340, 1.05) + flower(510, 430) + flower(620, 450, 0.9)),
];

const out = {
  generated: '2026-12-18',
  note: 'Original code-authored SVG coloring pages. Regions carry class="region". viewBox 0 0 800 600.',
  categories: ['Capybara', 'Animals', 'Flowers', 'Christmas', 'Letters & Numbers'],
  pages,
};
const outPath = new URL('../lib/coloring-game/pages.json', import.meta.url);
mkdirSync(dirname(fileURLToPath(outPath)), { recursive: true });
writeFileSync(outPath, JSON.stringify(out, null, 1));
const byCat = {};
for (const p of pages) byCat[p.category] = (byCat[p.category] || 0) + 1;
console.log('pages:', pages.length, byCat);
for (const p of pages) console.log(p.slug, p.category, 'regions=' + p.regions, 'age=' + p.age);
const bad = pages.filter((p) => p.regions < 10);
if (bad.length) { console.error('LOW REGION COUNT:', bad.map((b) => b.slug)); process.exit(1); }
console.log('OK');
