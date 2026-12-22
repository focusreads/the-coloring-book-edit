/**
 * Age-based progressive reveal tests (2026-12-19, sir's order after
 * research): age-first picker, finishing a picture reveals the next
 * surprise, research-backed starting counts (3-5 → 3, 6-8 → 4,
 * 9-12 → 6), shared progress between Play & Color and Color Twin,
 * Admin toggle + counts, and an unchanged server payload for SEO.
 *
 * The algorithm scenarios below mirror lib/coloring-game/reveal.ts
 * (node --test cannot import TypeScript directly); source
 * assertions pin the real module and components to the same
 * contract so the two cannot drift apart silently.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const data = JSON.parse(read('../lib/coloring-game/pages.json'));
const pages = data.pages.map((p, i) => ({ slug: p.slug, ageBand: p.age, sortOrder: i + 1, title: p.slug }));

const START = { '3-5': 3, '6-8': 4, '9-12': 6 };
const bandPages = (band) => pages.filter((p) => p.ageBand === band);
function revealedFor(band, reveal, completed, enabled = true) {
  const list = bandPages(band);
  if (!enabled) return list;
  const count = Math.min(list.length, Math.max(START[band], reveal.revealed[band] || 0));
  const prefix = new Set(list.slice(0, count).map((p) => p.slug));
  return list.filter((p) => prefix.has(p.slug) || completed.has(p.slug));
}
function complete(reveal, slug, completedBefore) {
  if (reveal.counted.includes(slug)) return { reveal, unlocked: null, counted: false };
  const page = pages.find((p) => p.slug === slug);
  const counted = [...reveal.counted, slug];
  if (!page) return { reveal: { ...reveal, counted }, unlocked: null, counted: true };
  const band = page.ageBand;
  const list = bandPages(band);
  const before = new Set(revealedFor(band, reveal, completedBefore).map((p) => p.slug));
  const nextCount = Math.min(list.length, Math.max(START[band], reveal.revealed[band] || 0) + 1);
  const nextReveal = { ...reveal, counted, revealed: { ...reveal.revealed, [band]: nextCount } };
  const after = revealedFor(band, nextReveal, new Set([...completedBefore, slug]));
  const unlocked = after.find((p) => !before.has(p.slug) && p.slug !== slug) || null;
  return { reveal: nextReveal, unlocked, counted: true };
}
const freshReveal = () => ({ revealed: { '3-5': 0, '6-8': 0, '9-12': 0 }, counted: [], lastBand: '6-8' });

test('band sizes support the research-backed starting counts', () => {
  assert.equal(bandPages('3-5').length, 72);
  assert.equal(bandPages('6-8').length, 133);
  assert.equal(bandPages('9-12').length, 33);
  for (const band of Object.keys(START)) assert.ok(START[band] < bandPages(band).length);
});

test('fresh visitor: only the starting pictures of a band are revealed', () => {
  const reveal = freshReveal();
  const none = new Set();
  assert.equal(revealedFor('3-5', reveal, none).length, 3);
  assert.equal(revealedFor('6-8', reveal, none).length, 4);
  assert.equal(revealedFor('9-12', reveal, none).length, 6);
  assert.deepEqual(
    revealedFor('3-5', reveal, none).map((p) => p.slug),
    bandPages('3-5').slice(0, 3).map((p) => p.slug),
  );
});

test('finishing a picture reveals exactly the next one', () => {
  const reveal = freshReveal();
  const first = bandPages('3-5')[0];
  const res = complete(reveal, first.slug, new Set());
  assert.equal(res.counted, true);
  assert.equal(res.unlocked?.slug, bandPages('3-5')[3].slug);
  assert.equal(revealedFor('3-5', res.reveal, new Set([first.slug])).length, 4);
});

test('replaying a finished picture never advances the reveal again', () => {
  const first = bandPages('6-8')[0];
  const once = complete(freshReveal(), first.slug, new Set());
  const twice = complete(once.reveal, first.slug, new Set([first.slug]));
  assert.equal(twice.counted, false);
  assert.equal(twice.unlocked, null);
  assert.equal(revealedFor('6-8', twice.reveal, new Set([first.slug])).length, 5);
});

test('legacy visitor keeps every already-finished picture revealed', () => {
  const legacyDone = new Set([bandPages('3-5')[10].slug, bandPages('6-8')[20].slug]);
  const reveal = { revealed: { '3-5': 0, '6-8': 0, '9-12': 0 }, counted: [...legacyDone], lastBand: '6-8' };
  assert.ok(revealedFor('3-5', reveal, legacyDone).some((p) => p.slug === bandPages('3-5')[10].slug));
  assert.ok(revealedFor('6-8', reveal, legacyDone).some((p) => p.slug === bandPages('6-8')[20].slug));
  // ...and progress continues from the start count, not from zero.
  const res = complete(reveal, bandPages('3-5')[0].slug, legacyDone);
  assert.equal(res.unlocked?.slug, bandPages('3-5')[3].slug);
});

test('reveal OFF (Admin) shows the whole band', () => {
  const reveal = freshReveal();
  assert.equal(revealedFor('3-5', reveal, new Set(), false).length, 72);
  assert.equal(revealedFor('6-8', reveal, new Set(), false).length, 133);
  assert.equal(revealedFor('9-12', reveal, new Set(), false).length, 33);
});

test('finishing the last hidden picture unlocks nothing new', () => {
  let reveal = freshReveal();
  const completed = new Set();
  for (const p of bandPages('9-12')) {
    const res = complete(reveal, p.slug, completed);
    reveal = res.reveal;
    completed.add(p.slug);
  }
  assert.equal(revealedFor('9-12', reveal, completed).length, 33);
  const again = complete(reveal, bandPages('9-12')[0].slug, completed);
  assert.equal(again.unlocked, null);
});

test('reveal.ts carries the approved defaults and guardrails', () => {
  const src = read('../lib/coloring-game/reveal.ts');
  assert.match(src, /'3-5': 3,\s*\n\s*'6-8': 4,\s*\n\s*'9-12': 6/);
  assert.match(src, /export function completeReveal/);
  assert.match(src, /export function revealedPagesFor/);
  assert.match(src, /export function migrateReveal/);
  assert.match(src, /export function adjacentRevealed/);
  assert.match(src, /colors and tools are NEVER/);
});

test('settings + progress wiring: defaults ON, parse fallbacks, shared store', () => {
  const game = read('../lib/coloring-game/game.ts');
  assert.match(game, /revealEnabled: true/);
  assert.match(game, /revealStartCounts: \{ '3-5': 3, '6-8': 4, '9-12': 6 \}/);
  assert.match(game, /reveal: RevealState/);
  const dataTs = read('../lib/coloring-game/data.ts');
  assert.match(dataTs, /revealEnabled: v\.revealEnabled !== false/);
  assert.match(dataTs, /parseRevealStartCounts\(v\.revealStartCounts\)/);
  for (const rel of ['../components/coloring-game.tsx', '../components/color-twin.tsx']) {
    const src = read(rel);
    assert.match(src, /tcbe-game-progress-v1/, `${rel} keeps the shared progress store`);
    assert.match(src, /parseRevealState\(p\.reveal\) \?\? emptyReveal\(\)/, `${rel} loads reveal state`);
    assert.match(src, /migrateReveal\(loaded\)/, `${rel} migrates legacy progress`);
    assert.match(src, /completeReveal\(pages, progress\.reveal, settings, page\.slug/, `${rel} records completions`);
  }
});

test('SEO guard: reveal applies only after saved progress loads', () => {
  for (const rel of ['../components/coloring-game.tsx', '../components/color-twin.tsx']) {
    const src = read(rel);
    assert.match(src, /const revealOn = settings\.revealEnabled && progressReady/, `${rel} gates reveal on progressReady`);
    assert.match(src, /setProgressReady\(true\)/, `${rel} sets progressReady after load`);
  }
});

test('age-first picker, teaser and unlock celebration are wired', () => {
  const cg = read('../components/coloring-game.tsx');
  assert.match(cg, /data-testid=\{`cg-age-\$\{a\.id\}`\}/);
  assert.match(cg, /data-testid="cg-reveal-teaser"/);
  assert.match(cg, /data-testid="cg-unlock-line"/);
  assert.match(cg, /data-testid="cg-see-unlocked"/);
  assert.match(cg, /more surprise/);
  const ct = read('../components/color-twin.tsx');
  assert.match(ct, /data-testid=\{`ct-age-\$\{a\.id\}`\}/);
  assert.match(ct, /data-testid="ct-reveal-teaser"/);
  assert.match(ct, /data-testid="ct-unlock-line"/);
  // Twin navigation wraps inside the revealed band set.
  assert.match(ct, /const navList = useMemo/);
  assert.match(ct, /revealedPagesFor\(pages, page\.ageBand/);
  // Twin download-after-coloring counts as a finish (half colored).
  assert.match(ct, /colored >= Math\.ceil\(total \/ 2\)/);
});

test('hidden pictures are absent from the picker (no card, no title)', () => {
  for (const rel of ['../components/coloring-game.tsx', '../components/color-twin.tsx']) {
    const src = read(rel);
    assert.match(src, /revealOn && !isRevealed\(pages, p, progress\.reveal, settings, completed\)/, `${rel} guards opening hidden pictures`);
    assert.match(src, /revealOn \? bandCategories : categories/, `${rel} limits category tabs to revealed content`);
  }
  const css = read('../app/globals.css');
  assert.match(css, /\.cg-age-picker\{/);
  assert.match(css, /\.cg-teaser\{/);
  assert.match(css, /\.cg-card-new\{/);
});

test('Admin controls: toggle + per-band starting counts', () => {
  const admin = read('../components/admin-game.tsx');
  assert.match(admin, /Progressive reveal is ON/);
  assert.match(admin, /gs-reveal-3-5/);
  assert.match(admin, /gs-reveal-6-8/);
  assert.match(admin, /gs-reveal-9-12/);
  assert.match(admin, /setCount\('3-5'/);
});
