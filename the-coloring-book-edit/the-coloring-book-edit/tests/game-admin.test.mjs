/**
 * Coloring game Admin panel tests (2026-12-18).
 * Exercises the real TypeScript logic (compiled fresh with tsc into a
 * temp dir), the SQL draft, and the Storage seed files. Local tests
 * only — production verification happens after sir's SQL + deploy
 * permissions (test pass ≠ production verified).
 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let game; let gdata;

before(() => {
  // Compile inside the project so @supabase/supabase-js resolves.
  const root = new URL('..', import.meta.url).pathname;
  const out = join(root, 'tests', '.game-build');
  execSync(
    `npx tsc lib/coloring-game/game.ts lib/coloring-game/data.ts lib/supabase.ts --outDir ${out} --module commonjs --target es2022 --moduleResolution node --resolveJsonModule --esModuleInterop --skipLibCheck`,
    { cwd: root, stdio: 'pipe' },
  );
  game = require(join(out, 'coloring-game', 'game.js'));
  gdata = require(join(out, 'coloring-game', 'data.js'));
});

test('starter set: 258 pages, 16 categories, 11 parent links, all published', () => {
  assert.equal(game.STARTER_GAME_PAGES.length, 258);
  const byAge = {};
  for (const p of game.STARTER_GAME_PAGES) byAge[p.ageBand] = (byAge[p.ageBand] || 0) + 1;
  assert.deepEqual(byAge, { '3-5': 79, '6-8': 143, '9-12': 36 }, 'age-band counts (design batches 1+2+3+4 added 2026-12-21)');
  assert.equal(game.STARTER_GAME_CATEGORIES.length, 16);
  assert.equal(game.STARTER_PARENT_LINKS.length, 11);
  for (const p of game.STARTER_GAME_PAGES) {
    assert.equal(p.status, 'published');
    assert.match(p.svgUrl, /^https:\/\/ydqbdukxwgohotrbwqyo\.supabase\.co\/storage\/v1\/object\/public\/site-media\/game\/[a-z0-9-]+\.svg$/);
    assert.equal(p.unlockStickers, 0, 'starter pages must not be locked at launch');
    assert.equal(p.colorByNumber, p.ageBand === '6-8');
    const regions = (p.svgInline.match(/class="region"/g) || []).length;
    assert.equal(regions, p.regionCount, `${p.slug} region count`);
  }
  const slugs = new Set(game.STARTER_GAME_PAGES.map((p) => p.slug));
  assert.equal(slugs.size, 258);
  for (const l of game.STARTER_PARENT_LINKS) assert.equal(game.validateParentLink(l), '', `starter link ${l.label}`);
});

test('sanitizeSvg strips scripts, handlers and references; unwraps documents', () => {
  const dirty = '<svg viewBox="0 0 800 600"><script>alert(1)</script><rect class="region" fill="#ffffff" onclick="x()" href="https://evil.example"/><a href="https://evil.example"><circle class="region" fill="#ffffff"/></a></svg>';
  const clean = game.sanitizeSvg(dirty);
  assert.ok(!/<script/i.test(clean));
  assert.ok(!/onclick/i.test(clean));
  assert.ok(!/href/i.test(clean));
  assert.ok(!/evil\.example/.test(clean));
  assert.equal((clean.match(/class="region"/g) || []).length, 2);
  assert.equal(game.sanitizeSvg(''), '');
});

test('validateColoringSvg enforces the region contract', () => {
  assert.equal(game.validateColoringSvg('<rect class="region" fill="#ffffff"/>').ok, true);
  assert.equal(game.validateColoringSvg('<script>x</script><rect class="region" fill="#ffffff"/>').ok, false);
  assert.equal(game.validateColoringSvg('<rect class="region" fill="#ffffff" onload="x()"/>').ok, false);
  assert.equal(game.validateColoringSvg('<rect fill="#ffffff"/>').ok, false, 'no regions must fail');
  assert.equal(game.validateColoringSvg('').ok, false);
  const few = game.validateColoringSvg('<rect class="region" fill="#ffffff"/>'.repeat(3));
  assert.equal(few.ok, true);
  assert.ok(few.warnings.length >= 1, 'few regions should warn');
  const nonBlank = game.validateColoringSvg('<rect class="region" fill="#ff0000"/>'.repeat(10));
  assert.ok(nonBlank.warnings.some((w) => w.includes('blank')));
});

test('numberMapFor is deterministic, in range, no adjacent repeats', () => {
  const a = game.numberMapFor('capybara-pond', 34);
  const b = game.numberMapFor('capybara-pond', 34);
  assert.deepEqual(a, b);
  assert.equal(a.length, 34);
  for (let i = 0; i < a.length; i++) {
    assert.ok(a[i] >= 1 && a[i] <= 8);
    if (i > 0) assert.notEqual(a[i], a[i - 1]);
  }
  assert.notDeepEqual(game.numberMapFor('capybara-pond', 34), game.numberMapFor('turtle-beach', 34));
});

test('starsForFinish rewards finishing, no-surprise, number matching', () => {
  assert.equal(game.starsForFinish({ usedSurprise: true, numbersMatched: 0, numbersTotal: 0, ageBand: '6-8' }), 1);
  assert.equal(game.starsForFinish({ usedSurprise: false, numbersMatched: 0, numbersTotal: 0, ageBand: '6-8' }), 2);
  assert.equal(game.starsForFinish({ usedSurprise: false, numbersMatched: 9, numbersTotal: 10, ageBand: '6-8' }), 3);
  assert.equal(game.starsForFinish({ usedSurprise: false, numbersMatched: 5, numbersTotal: 10, ageBand: '6-8' }), 2);
  assert.equal(game.starsForFinish({ usedSurprise: false, numbersMatched: 0, numbersTotal: 0, ageBand: '9-12' }), 3);
  assert.equal(game.starsForFinish({ usedSurprise: true, numbersMatched: 10, numbersTotal: 10, ageBand: '6-8' }), 2);
});

test('progression unlocks: palettes and bonus pages', () => {
  assert.equal(game.unlockedPalettes(0).length, 0);
  assert.equal(game.unlockedPalettes(5).length, 1);
  assert.equal(game.unlockedPalettes(20).length, 3);
  assert.equal(game.nextUnlock(0).stickers, 5);
  assert.equal(game.nextUnlock(20), null);
  const bonus = { ...game.STARTER_GAME_PAGES[0], unlockStickers: 5 };
  assert.equal(game.pageUnlocked(bonus, 4), false);
  assert.equal(game.pageUnlocked(bonus, 5), true);
  assert.equal(game.pageUnlocked(game.STARTER_GAME_PAGES[0], 0), true);
});

test('validateParentLink guards Amazon and book links', () => {
  assert.equal(game.validateParentLink({ label: 'X', href: 'https://www.amazon.com/dp/B000?tag=thecoloring00-20', kind: 'amazon', bookSlug: '' }), '');
  assert.match(game.validateParentLink({ label: 'X', href: 'https://www.amazon.com/dp/B000', kind: 'amazon', bookSlug: '' }), /tag=/);
  assert.match(game.validateParentLink({ label: 'X', href: 'https://evil.example/?tag=x', kind: 'amazon', bookSlug: '' }), /amazon/);
  assert.equal(game.validateParentLink({ label: 'X', href: '/books/capy-days', kind: 'book', bookSlug: 'capy-days' }), '');
  assert.match(game.validateParentLink({ label: 'X', href: '/books/other', kind: 'book', bookSlug: 'capy-days' }), /chosen book/);
  assert.equal(game.validateParentLink({ label: 'X', href: '/capybara', kind: 'internal', bookSlug: '' }), '');
  assert.match(game.validateParentLink({ label: '', href: '/capybara', kind: 'internal', bookSlug: '' }), /label/);
});

test('publicGameView hides hidden/draft content and orders by sortOrder', () => {
  const pages = game.STARTER_GAME_PAGES.map((p) => ({ ...p }));
  const cats = game.STARTER_GAME_CATEGORIES.map((c) => ({ ...c }));
  cats[0].status = 'hidden';
  const visible = pages.filter((p) => p.categorySlug !== cats[0].slug);
  visible[0].status = 'hidden';
  visible[1].status = 'draft';
  visible[2].sortOrder = 999;
  const view = game.publicGameView(pages, cats, game.STARTER_PARENT_LINKS);
  assert.ok(!view.pages.some((p) => p.slug === visible[0].slug));
  assert.ok(!view.pages.some((p) => p.slug === visible[1].slug));
  assert.ok(!view.pages.some((p) => p.categorySlug === cats[0].slug), 'hidden category pages leave the game');
  assert.equal(view.pages[view.pages.length - 1].slug, visible[2].slug, 'sortOrder respected');
  assert.equal(view.parentLinks.length, 11);
});

test('data layer: row mapping never writes artwork to the DB', () => {
  const page = { ...game.STARTER_GAME_PAGES[0] };
  const row = gdata.gamePageToRow(page);
  assert.equal(row.svg_url, page.svgUrl);
  assert.ok(!('svgInline' in row), 'inline SVG must never reach the DB row');
  assert.ok(!JSON.stringify(row).includes('class="region"'), 'no artwork markup in DB row');
  const mapped = gdata.mapGamePage({ id: 'x', slug: 's', title: 'T', category_slug: 'capybara', age_band: 'bogus', status: 'bogus', sort_order: 3 });
  assert.equal(mapped.ageBand, '6-8');
  assert.equal(mapped.status, 'draft');
  const settings = gdata.parseGameSettings(null);
  assert.equal(settings.enabled, true);
  assert.equal(gdata.parseGameSettings({ enabled: false }).enabled, false);
});

test('data layer: no Supabase env serves the starter set (never blank)', async () => {
  const content = await gdata.fetchGameContent();
  assert.equal(content.pages.length, 258);
  assert.equal(content.categories.length, 16);
  assert.equal(content.source, 'starter');
});

test('gameSliceChanged detects edits only', () => {
  const base = { gamePages: game.STARTER_GAME_PAGES, gameCategories: game.STARTER_GAME_CATEGORIES, gameParentLinks: game.STARTER_PARENT_LINKS, gameSettings: game.DEFAULT_GAME_SETTINGS };
  assert.equal(gdata.gameSliceChanged(base, base), false);
  const edited = { ...base, gameSettings: { ...base.gameSettings, enabled: false } };
  assert.equal(gdata.gameSliceChanged(base, edited), true);
});

test('SQL draft: tables, RLS, seed counts, DRAFT marker', () => {
  const sql = readFileSync(new URL('../supabase/game-admin-panel-2026-12-18.sql', import.meta.url), 'utf8');
  assert.match(sql, /DRAFT — DO NOT RUN YET/);
  for (const t of ['game_categories', 'game_pages', 'game_parent_links']) {
    assert.ok(sql.includes(`create table if not exists public.${t}`), `${t} table`);
    assert.ok(sql.includes(`alter table public.${t} enable row level security`), `${t} RLS`);
    assert.ok(sql.includes(`"public read published ${t.replaceAll('_', ' ')}"`), `${t} public policy`);
  }
  assert.match(sql, /is_active_admin\(\)/);
  assert.match(sql, /storage\.objects/);
  const pageSeed = sql.split('insert into public.game_pages')[1].split('on conflict')[0];
  assert.equal((pageSeed.match(/storage\/v1\/object\/public\/site-media\/game\//g) || []).length, 45, '45 seeded page rows');
  const catSeed = sql.split('insert into public.game_categories')[1].split('on conflict')[0];
  assert.equal((catSeed.match(/'published'/g) || []).length, 5, '5 seeded categories');
  const linkSeed = sql.split('insert into public.game_parent_links')[1].split('on conflict')[0];
  assert.equal((linkSeed.match(/'published'/g) || []).length, 11, '11 seeded parent links');
  assert.ok(!/svg_inline|data:image|base64/i.test(sql), 'SQL must not store artwork');
});

test('Storage seed files: 45 SVGs match manifest and region counts', () => {
  const manifest = JSON.parse(readFileSync(new URL('../supabase/game-seed/manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.files.length, 45);
  for (const f of manifest.files) {
    const path = new URL(`../supabase/game-seed/${f.slug}.svg`, import.meta.url);
    assert.ok(existsSync(path), `${f.slug}.svg exists`);
    const svg = readFileSync(path, 'utf8');
    assert.equal((svg.match(/class="region"/g) || []).length, f.regions, `${f.slug} regions`);
    assert.ok(!/<script|href=|on\w+=/i.test(svg), `${f.slug} clean`);
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 800 600">/);
  }
});
