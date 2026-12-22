/**
 * Color Twin palette tests (2026-12-19): every game picture must
 * have 5 curated Generate variations, each fully coloring every
 * region, each different from the others — so consecutive Generate
 * presses always change the colors (sir's rule). Palettes were
 * also rendered and visually verified picture by picture; these
 * tests guard the data shape against regressions.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pages = JSON.parse(readFileSync(new URL('../lib/coloring-game/pages.json', import.meta.url), 'utf8')).pages;
const palettes = JSON.parse(readFileSync(new URL('../lib/coloring-game/color-twin-palettes.json', import.meta.url), 'utf8'));

test('all 238 pictures have Color Twin palettes, no extras', () => {
  const pageSlugs = pages.map((p) => p.slug).sort();
  assert.deepEqual(Object.keys(palettes).sort(), pageSlugs);
});

test('every picture has exactly 5 variants covering every region', () => {
  for (const p of pages) {
    const entry = palettes[p.slug];
    assert.equal(entry.variants.length, 5, `${p.slug} variant count`);
    assert.equal(entry.roles.length, p.regions, `${p.slug} roles length`);
    for (const v of entry.variants) {
      assert.equal(v.length, p.regions, `${p.slug} variant length`);
      for (const hex of v) assert.match(hex, /^#[0-9a-f]{6}$/i, `${p.slug} bad hex ${hex}`);
    }
  }
});

test('all 5 variants differ from each other (Generate never repeats)', () => {
  for (const p of pages) {
    const keys = palettes[p.slug].variants.map((v) => v.join(','));
    assert.equal(new Set(keys).size, 5, `${p.slug} has duplicate variants`);
    // Consecutive cycling (0->1->2->3->4->0) always changes colors.
    for (let i = 0; i < 5; i++) {
      assert.notEqual(keys[i], keys[(i + 1) % 5], `${p.slug} cycle repeat at ${i}`);
    }
  }
});

test('curated whites are normalized so Generate can finish a sheet', () => {
  // Clouds/snow/snowmen are legitimately white in the data; the lib
  // maps pure white to an off-white tint so the finish celebration
  // (which counts non-blank fills) still triggers after Generate.
  const src = readFileSync(new URL('../lib/coloring-game/color-twin.ts', import.meta.url), 'utf8');
  assert.match(src, /#fcfdff/);
  for (const p of pages) {
    for (const v of palettes[p.slug].variants) {
      const whites = v.filter((hex) => hex.toLowerCase() === '#ffffff').length;
      assert.ok(whites <= Math.ceil((v.length * 2) / 3), `${p.slug} variant is mostly blank`);
    }
  }
});

test('sky and sun roles get sensible colors in the Natural variant', () => {
  for (const p of pages) {
    const { roles, variants } = palettes[p.slug];
    roles.forEach((role, i) => {
      const hex = variants[0][i].toLowerCase();
      if (role === 'sky') assert.ok(!['#8d6e63', '#6d4c41', '#a1887f'].includes(hex), `${p.slug} brown sky`);
      if (role === 'sun') assert.ok(['#ffd93d', '#ffd23f'].includes(hex), `${p.slug} sun not yellow: ${hex}`);
      if (role === 'water') assert.ok(!hex.startsWith('#ff'), `${p.slug} pink/red water`);
    });
  }
});

test('sheet sizes are US Letter at 600 DPI in both orientations', () => {
  const src = readFileSync(new URL('../lib/coloring-game/color-twin.ts', import.meta.url), 'utf8');
  assert.match(src, /portrait: \{ width: 5100, height: 6600 \}/);
  assert.match(src, /landscape: \{ width: 6600, height: 5100 \}/);
});

test('post-download state has a close cross and previous/next controls', () => {
  const src = readFileSync(new URL('../components/color-twin.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(src, /data-testid="ct-download-done"/);
  assert.match(src, /data-testid="ct-download-close" aria-label="Close"/);
  assert.match(src, /data-testid="ct-cheer-close" aria-label="Close"/);
  assert.match(src, /data-testid="ct-download-prev"/);
  assert.match(src, /data-testid="ct-download-next"/);
  assert.match(src, /data-testid="ct-prev"/);
  assert.match(src, /data-testid="ct-next"/);
  assert.match(src, /setDownloadDone\(\{ blank, fileName \}\)/);
  assert.match(css, /\.cg-close\{[^}]*width:48px;height:48px/);
});

test('previous/next navigation wraps within the revealed band set and keeps orientation untouched', () => {
  // Progressive reveal (2026-12-19): navigation wraps inside the
  // revealed pictures of the current picture's age band, never into
  // hidden surprises; with reveal OFF it falls back to picker order.
  const src = readFileSync(new URL('../components/color-twin.tsx', import.meta.url), 'utf8');
  assert.match(src, /const navList = useMemo/);
  assert.match(src, /revealedPagesFor\(pages, page\.ageBand, progress\.reveal, settings, completed\)/);
  assert.match(src, /visiblePages\.some\(\(p\) => p\.slug === page\.slug\) \? visiblePages : twinPages/);
  assert.match(src, /\(idx \+ direction \* step\) % navList\.length/);
  assert.match(src, /const goToAdjacent = \(direction: 1 \| -1\)/);
  const openPageBody = src.slice(src.indexOf('const openPage'), src.indexOf('const goToAdjacent'));
  assert.match(openPageBody, /setDownloadDone\(null\)/);
  assert.doesNotMatch(openPageBody, /setOrientation/);
});
