/**
 * Coloring game data tests (2026-12-18): the SVG pages must stay
 * complete, uniquely slugged, and kid-tappable. Count updated
 * 2026-12-19 for the Animals & Pets batch (45 + 46 = 91).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const data = JSON.parse(readFileSync(new URL('../lib/coloring-game/pages.json', import.meta.url), 'utf8'));
const pages = data.pages;

test('exactly 258 pages with the planned category split', () => {
  assert.equal(pages.length, 258);
  const byCat = {};
  for (const p of pages) byCat[p.category] = (byCat[p.category] || 0) + 1;
  assert.deepEqual(byCat, {'Capybara': 17, 'Animals': 59, 'Flowers': 13, 'Christmas': 10, 'Letters & Numbers': 46, 'Dinosaurs': 10, 'Space': 11, 'Vehicles': 18, 'Fantasy': 12, 'Birthday': 9, 'Professions': 11, 'Food': 11, 'Ocean': 9, 'Farm': 8, 'Weather': 7, 'Music': 7});
  assert.deepEqual(data.categories, ['Capybara', 'Animals', 'Flowers', 'Christmas', 'Letters & Numbers', 'Dinosaurs', 'Vehicles', 'Space', 'Fantasy', 'Professions', 'Food', 'Birthday', 'Ocean', 'Farm', 'Weather', 'Music']);
});

test('slugs are unique and URL-safe', () => {
  const slugs = pages.map((p) => p.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const s of slugs) assert.match(s, /^[a-z0-9-]+$/);
});

test('every page has 12-70 fillable regions, all starting blank', () => {
  for (const p of pages) {
    const regions = (p.svg.match(/class="region"/g) || []).length;
    assert.equal(regions, p.regions, `${p.slug} region count mismatch`);
    assert.ok(regions >= 12 && regions <= 70, `${p.slug} has ${regions} regions`);
    const fills = p.svg.match(/class="region"[^>]*fill="([^"]+)"/g) || [];
    for (const f of fills) assert.ok(f.includes('fill="#ffffff"'), `${p.slug} region not blank: ${f.slice(0, 80)}`);
  }
});

test('no page carries scripts, external refs, or event handlers', () => {
  for (const p of pages) {
    assert.ok(!/<script/i.test(p.svg), `${p.slug} has script`);
    assert.ok(!/href=|xlink|http/i.test(p.svg), `${p.slug} has external ref`);
    assert.ok(!/on\w+=/i.test(p.svg), `${p.slug} has event handler`);
  }
});

test('age bands are from the planned set', () => {
  for (const p of pages) assert.ok(['3-5', '6-8', '9-12'].includes(p.age), `${p.slug} age ${p.age}`);
});

test('finish overlay and post-download card have a 48px close cross', () => {
  const src = readFileSync(new URL('../components/coloring-game.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(src, /data-testid="cg-cheer-close" aria-label="Close" onClick=\{\(\) => setCheer\(null\)\}/);
  assert.match(src, /data-testid="cg-download-done"/);
  assert.match(src, /data-testid="cg-download-close" aria-label="Close" onClick=\{\(\) => setDownloadDone\(null\)\}/);
  assert.match(css, /\.cg-close\{[^}]*width:48px;height:48px/);
});

test('download sets the post-download card and closes the celebration; openPage resets it', () => {
  const src = readFileSync(new URL('../components/coloring-game.tsx', import.meta.url), 'utf8');
  const downloadBody = src.slice(src.indexOf('const downloadPng'), src.indexOf('/* Finish:'));
  assert.match(downloadBody, /setDownloadDone\(`\$\{page\.slug\}-colored\.png`\)/);
  assert.match(downloadBody, /setCheer\(null\)/);
  const openPageBody = src.slice(src.indexOf('const openPage'), src.indexOf('const undo'));
  assert.match(openPageBody, /setDownloadDone\(null\)/);
});

test('header and footer menus carry a built-in Color Twin item after Play & Color', () => {
  const src = readFileSync(new URL('../lib/menus.ts', import.meta.url), 'utf8');
  assert.match(src, /\{ id: 'header-color-twin', label: 'Color Twin', href: '\/play\/color-twin', builtin: true \}/);
  const playIdx = src.indexOf("id: 'header-play'");
  const twinIdx = src.indexOf("id: 'header-color-twin'");
  const blogIdx = src.indexOf("id: 'header-10'");
  assert.ok(playIdx >= 0 && twinIdx > playIdx && blogIdx > twinIdx, 'header Color Twin sits between Play & Color and Blog');
  assert.match(src, /\['Color Twin', '\/play\/color-twin'\]/);
  const footerPlayIdx = src.indexOf("['Play & Color', '/play']", src.indexOf('footerExploreMenu'));
  const footerTwinIdx = src.indexOf("['Color Twin', '/play/color-twin']");
  assert.ok(footerPlayIdx >= 0 && footerTwinIdx > footerPlayIdx, 'footer Color Twin follows Play & Color');
  assert.match(src, /const withTwinItem/);
  assert.match(src, /key === 'footerTrustMenu' \|\| list\.some\(\(x\) => x\.href === '\/play\/color-twin'\)/);
  assert.match(src, /withTwinItem\(withPlayItem\(migrated\)\)/);
});
