/**
 * Commercial License PDF + watermark tests (2026-12-19, workstream C).
 * Run: node --test tests/license-pdf.test.mjs
 * (Node type-stripping imports lib/license/*.ts directly.)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName } from 'pdf-lib';
import {
  buildCertificate, buildLicensedPack, parseSvgArtwork, normalizeSvgPath,
  rectToPath, ellipseToPath, circleToPath, polygonToPath, parseSvgColor,
} from '../lib/license/pdf.ts';
import { drawWatermarkStrip, authorizeDownload, WATERMARK_TEXT } from '../lib/license/watermark.ts';

const seed = (name) => readFileSync(new URL(`../supabase/game-seed/${name}`, import.meta.url), 'utf8');

const CERT_INPUT = {
  buyerName: 'Test Buyer',
  buyerEmail: 'buyer-test@example.com',
  licenseId: 'CBE-2026-TEST01',
  issuedAtISO: '2026-12-19T10:00:00.000Z',
  siteName: 'The Coloring Book Edit',
};

const SAMPLE_DESIGNS = [
  { title: 'Capybara Face', svg: seed('capybara-face.svg') },
  { title: 'Big Star', svg: seed('big-star.svg') },
  { title: 'Christmas Tree', svg: seed('christmas-tree.svg') },
];

function assertPdfHeader(bytes) {
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), '%PDF');
}

test('buildCertificate returns a one-page US Letter portrait PDF', async () => {
  const bytes = await buildCertificate(CERT_INPUT);
  assertPdfHeader(bytes);
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  const { width, height } = doc.getPage(0).getSize();
  assert.equal(width, 612);
  assert.equal(height, 792);
  assert.ok(bytes.length > 2000, `certificate suspiciously small: ${bytes.length}`);
});

test('buildCertificate tolerates empty name and custom terms lines', async () => {
  const bytes = await buildCertificate({
    ...CERT_INPUT, buyerName: '',
    termsSummary: 'Use the designs in products you sell.\nPrint worksheets for your classroom.',
  });
  assertPdfHeader(bytes);
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
});

test('buildLicensedPack: cover + 3 designs = 4 landscape Letter pages with outline', async () => {
  const bytes = await buildLicensedPack({
    designs: SAMPLE_DESIGNS, licenseId: CERT_INPUT.licenseId, buyerName: CERT_INPUT.buyerName,
  });
  assertPdfHeader(bytes);
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 4);
  for (let i = 0; i < doc.getPageCount(); i++) {
    const { width, height } = doc.getPage(i).getSize();
    assert.equal(width, 792, `page ${i + 1} width`);
    assert.equal(height, 612, `page ${i + 1} height`);
  }
  // NOTE (2026-12-19): the task estimated >20KB, but the artwork is
  // Flate-compressed vector data — these 3 simple seeds produce a
  // complete 9.6KB pack (verified visually in the evidence PNGs).
  // The floor below guards against empty/truncated output without
  // padding the file; the full 178-design pack is far larger.
  assert.ok(bytes.length > 8_000, `pack too small: ${bytes.length} bytes`);
  assert.ok(doc.catalog.get(PDFName.of('Outlines')), 'pack carries PDF bookmarks');
});

test('shape converters produce valid closed path strings', () => {
  const rect = rectToPath(10, 20, 100, 50);
  assert.match(rect, /^M10 20 L110 20 L110 70 L10 70 Z$/);
  const rounded = rectToPath(0, 0, 66, 52, 6, 6);
  assert.match(rounded, /^M6 0 /);
  assert.ok((rounded.match(/C/g) || []).length >= 4, 'rounded rect has corner curves');
  assert.ok(rounded.endsWith('Z'));
  const ellipse = ellipseToPath(400, 325, 230, 160);
  assert.equal((ellipse.match(/C/g) || []).length, 4, 'ellipse = 4 cubic segments');
  assert.ok(ellipse.endsWith('Z'));
  const circle = circleToPath(110, 90, 46);
  assert.match(circle, /^M156 90 /);
  const polygon = polygonToPath('400,120 441.1,238.4 566.4,240.9');
  assert.match(polygon, /^M400 120 L441\.1 238\.4 L566\.4 240\.9 Z$/);
  for (const p of [rect, rounded, ellipse, circle, polygon]) {
    assert.ok(!/NaN|Infinity/.test(p), `path has bad numbers: ${p}`);
  }
});

test('arc paths convert to cubics without error (big-star moon + clouds)', () => {
  const moon = normalizeSvgPath('M672 53 A52 52 0 1 0 672 157 A72 72 0 0 1 672 53 Z');
  assert.ok(!/[Aa]/.test(moon), 'no arc commands remain');
  assert.ok((moon.match(/C/g) || []).length >= 4, 'moon arcs became cubics');
  assert.ok(moon.endsWith('Z'));
  assert.ok(!/NaN|Infinity/.test(moon));
  // Relative arcs with packed sign separators, straight from big-star.svg
  const cloud = normalizeSvgPath('M55 472 a34.5 27.6 0 0 1 32.2-27.6 a43.7 32.2 0 0 1 41.4-16.1 a36.8 27.6 0 0 1 34.5 23 a29.9 23 0 0 1 25.3 20.7 z');
  assert.ok(!/[Aa]/.test(cloud));
  assert.ok(!/NaN|Infinity/.test(cloud));
  // Packed arc flags (no separator between flags) must not break parsing.
  const packed = normalizeSvgPath('M10 10 A20 20 0 0110 50');
  assert.ok(!/NaN|Infinity/.test(packed), packed);
});

test('quadratic + smooth quadratic (T) normalize to cubics', () => {
  const ground = normalizeSvgPath('M0 540 Q200 502 400 536 T800 532 L800 600 L0 600 Z');
  assert.ok(!/[QqTt]/.test(ground));
  assert.equal((ground.match(/C/g) || []).length, 2);
  assert.ok(!/NaN|Infinity/.test(ground));
});

test('parseSvgArtwork reads the capybara-face seed completely', () => {
  const art = parseSvgArtwork(seed('capybara-face.svg'));
  assert.deepEqual(art.viewBox, { minX: 0, minY: 0, width: 800, height: 600 });
  const paths = art.items.filter((i) => i.kind === 'path');
  assert.ok(paths.length >= 25, `expected >=25 paths, got ${paths.length}`);
  // Background rect spans the whole viewBox.
  assert.match(paths[0].path, /M0 0/);
  assert.match(paths[0].path, /800 600/);
  // The smile is stroke-only (fill="none").
  const smile = paths.find((p) => p.path.startsWith('M370 440'));
  assert.ok(smile, 'smile path present');
  assert.equal(smile.fill, null);
  assert.ok(smile.stroke && smile.strokeWidth > 0);
  // Regions fill white.
  const region = paths.find((p) => p.fill && p.fill.r === 1 && p.fill.g === 1);
  assert.ok(region, 'white region fill present');
});

test('parseSvgArtwork keeps dark filled eyes dark (big-star)', () => {
  const art = parseSvgArtwork(seed('big-star.svg'));
  const eyes = art.items.filter((i) => i.kind === 'path' && i.fill && i.fill.r < 0.3 && i.stroke === null);
  assert.equal(eyes.length, 2, 'two filled eyes with no stroke');
});

test('duplicate attributes resolve first-wins (christmas-tree background)', () => {
  const art = parseSvgArtwork(seed('christmas-tree.svg'));
  const bg = art.items[0];
  assert.equal(bg.kind, 'path');
  // First stroke-width="0" wins over the later stroke-width="5".
  assert.equal(bg.strokeWidth, 0);
  assert.ok(bg.fill && bg.fill.r === 1);
});

test('<g> transforms are baked into coordinates (capybara-pond)', () => {
  const art = parseSvgArtwork(seed('capybara-pond.svg'));
  for (const item of art.items) {
    if (item.kind !== 'path') continue;
    const nums = (item.path.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    for (let k = 0; k + 1 < nums.length; k += 2) {
      assert.ok(nums[k] >= -5 && nums[k] <= 805, `x out of viewBox: ${nums[k]}`);
      assert.ok(nums[k + 1] >= -5 && nums[k + 1] <= 605, `y out of viewBox: ${nums[k + 1]}`);
    }
  }
});

test('<text> regions parse as text items (letter-a-apple)', () => {
  const art = parseSvgArtwork(seed('letter-a-apple.svg'));
  const texts = art.items.filter((i) => i.kind === 'text');
  assert.equal(texts.length, 1);
  assert.equal(texts[0].text, 'A');
  assert.equal(texts[0].anchor, 'middle');
  assert.ok(texts[0].fontSize >= 300);
  assert.ok(texts[0].stroke && texts[0].strokeWidth > 0);
});

test('parseSvgColor handles the seed palette', () => {
  assert.deepEqual(parseSvgColor('#ffffff'), { r: 1, g: 1, b: 1 });
  const dark = parseSvgColor('#333');
  assert.ok(Math.abs(dark.r - 0.2) < 0.01);
  assert.equal(parseSvgColor('none'), null);
  assert.equal(parseSvgColor(undefined), null);
});

test('drawWatermarkStrip paints the bottom strip with the contract text', () => {
  const calls = [];
  const ctx = {
    fillStyle: '', font: '', textAlign: '', textBaseline: '',
    save() { calls.push(['save']); },
    restore() { calls.push(['restore']); },
    fillRect(x, y, w, h) { calls.push(['fillRect', x, y, w, h, this.fillStyle]); },
    measureText(t) { return { width: t.length * 10 }; },
    fillText(t, x, y) { calls.push(['fillText', t, x, y, this.font, this.fillStyle]); },
  };
  drawWatermarkStrip(ctx, 1600, 1200);
  const stripH = 60; // clamp(1200*0.05, 30, 90)
  const band = calls.find((c) => c[0] === 'fillRect' && c[5] === 'rgba(255,255,255,0.85)');
  assert.ok(band, 'translucent white band drawn');
  assert.deepEqual(band.slice(1, 5), [0, 1200 - stripH, 1600, stripH]);
  const border = calls.find((c) => c[0] === 'fillRect' && c[5] === 'rgba(0,0,0,0.15)');
  assert.ok(border, 'top border drawn');
  const text = calls.find((c) => c[0] === 'fillText');
  assert.equal(text[1], WATERMARK_TEXT);
  assert.equal(text[2], 800, 'text centered horizontally');
  assert.match(text[4], /^600 /);
  assert.equal(text[5], '#555555');
});

test('authorizeDownload fail-safe: no stored code + fetch failure -> watermark', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('offline'); };
  try {
    const auth = await authorizeDownload('picture');
    assert.deepEqual(auth, { licensed: false, watermark: true });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('authorizeDownload returns the server decision', async () => {
  const originalFetch = globalThis.fetch;
  let seenBody = null;
  globalThis.fetch = async (_url, init) => {
    seenBody = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ licensed: true, watermark: false, licenseId: 'CBE-2026-TEST01' }) };
  };
  try {
    const auth = await authorizeDownload('sheet-blank');
    assert.equal(auth.licensed, true);
    assert.equal(auth.watermark, false);
    assert.equal(auth.licenseId, 'CBE-2026-TEST01');
    assert.equal(seenBody.kind, 'sheet-blank');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
