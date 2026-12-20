/**
 * Wildway Ads (2026-12-21): own-shop design ads stored as JSON in
 * site_settings key 'wildwayAds'. These checks pin the safety
 * contract: only wildwayprints.com links can ever render, slots
 * hide when empty/off, defaults serve until the first Admin save,
 * and the P1 shelf shows capybara designs only.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEFAULT_WILWAY_ADS, isWildwayUrl, parseWildwayAds, pickWildwayAds,
  themesForArticle, themesForBookCategory, withWildwayUtm,
} from '../lib/wildway-ads.ts';

const ON = { wildwayAdsEnabled: 'on', wildwayPlacementP1: 'on' };
const ad = (over = {}) => ({
  id: 'a1', name: 'Test Design', slug: 'test-design',
  url: 'https://wildwayprints.com/campaign/test', imageUrl: '/images/wildway/test.jpg',
  alt: 'Test mockup', line: 'Printed to order.', tag: 'Hoodie & Tee',
  themes: ['capybara'], placements: ['P1'], status: 'published', sortOrder: 1, ctaText: '',
  ...over,
});

test('host validation accepts only https wildwayprints.com', () => {
  assert.equal(isWildwayUrl('https://wildwayprints.com/campaign/x'), true);
  assert.equal(isWildwayUrl('https://www.wildwayprints.com/campaign/x'), true);
  assert.equal(isWildwayUrl('http://wildwayprints.com/campaign/x'), false);
  assert.equal(isWildwayUrl('https://amazon.com/dp/B000'), false);
  assert.equal(isWildwayUrl('https://evilwildwayprints.com/x'), false);
  assert.equal(isWildwayUrl('https://wildwayprints.com.evil.com/x'), false);
  assert.equal(isWildwayUrl('not a url'), false);
  assert.equal(isWildwayUrl(''), false);
});

test('defaults serve until the first Admin save; saved key is authoritative', () => {
  assert.equal(parseWildwayAds({}).length, 3);
  assert.equal(parseWildwayAds({ wildwayAds: [] }).length, 0, 'owner deleted all -> empty');
  const saved = parseWildwayAds({ wildwayAds: [{ id: 'x', name: 'Saved', url: 'https://wildwayprints.com/campaign/s', imageUrl: '/i.jpg', alt: 'a', themes: ['capybara'], placements: ['P1'], status: 'published' }] });
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'Saved');
});

test('P1 picks the two capybara defaults, never the corgi', () => {
  const picks = pickWildwayAds(DEFAULT_WILWAY_ADS, ON, 'P1', ['capybara'], 4);
  assert.deepEqual(picks.map((a) => a.slug), ['we-ride-at-dawn', 'capybara-valentine']);
});

test('master off, placement off, and unwired placements hide everything', () => {
  assert.equal(pickWildwayAds(DEFAULT_WILWAY_ADS, { wildwayAdsEnabled: 'off' }, 'P1', ['capybara'], 4).length, 0);
  assert.equal(pickWildwayAds(DEFAULT_WILWAY_ADS, { wildwayPlacementP1: 'off' }, 'P1', ['capybara'], 4).length, 0);
  assert.equal(pickWildwayAds(DEFAULT_WILWAY_ADS, ON, 'A1', ['capybara'], 4).length, 0, 'A1 not wired this round');
});

test('empty list, draft/hidden, bad host, and missing image never render', () => {
  assert.equal(pickWildwayAds([], ON, 'P1', ['capybara'], 4).length, 0);
  assert.equal(pickWildwayAds([ad({ status: 'draft' })], ON, 'P1', ['capybara'], 4).length, 0);
  assert.equal(pickWildwayAds([ad({ status: 'hidden' })], ON, 'P1', ['capybara'], 4).length, 0);
  assert.equal(pickWildwayAds([ad({ url: 'https://amazon.com/dp/B000' })], ON, 'P1', ['capybara'], 4).length, 0);
  assert.equal(pickWildwayAds([ad({ imageUrl: '' })], ON, 'P1', ['capybara'], 4).length, 0);
});

test('theme mismatch hides on themed slots; general fallback is opt-in', () => {
  const corgi = ad({ id: 'c', slug: 'corgi', themes: ['animal', 'dog'] });
  assert.equal(pickWildwayAds([corgi], ON, 'P1', ['capybara'], 4).length, 0);
  const general = ad({ id: 'g', slug: 'gen', themes: ['general'] });
  assert.equal(pickWildwayAds([general], ON, 'P1', ['capybara'], 4).length, 0);
  assert.equal(pickWildwayAds([general], ON, 'P1', ['capybara'], 4, { allowGeneralFallback: true }).length, 1);
});

test('sort order, dedupe by slug, and max cap hold', () => {
  const picks = pickWildwayAds([
    ad({ id: 'b', slug: 'b', sortOrder: 2 }),
    ad({ id: 'a', slug: 'a', sortOrder: 1 }),
    ad({ id: 'a2', slug: 'a', sortOrder: 3 }),
    ad({ id: 'c', slug: 'c', sortOrder: 4 }),
  ], ON, 'P1', ['capybara'], 2);
  assert.deepEqual(picks.map((a) => a.slug), ['a', 'b']);
});

test('UTM attribution is appended at render time', () => {
  const u = withWildwayUtm('https://wildwayprints.com/campaign/x', ad(), 'P1');
  assert.ok(u.includes('utm_source=thecoloringbookedit'));
  assert.ok(u.includes('utm_campaign=test-design'));
  assert.ok(u.includes('utm_content=p1'));
});

test('theme resolvers match the placement plan', () => {
  assert.deepEqual(themesForBookCategory('floral-coloring-books'), ['floral', 'wildflower']);
  assert.deepEqual(themesForBookCategory('kids-coloring-books'), ['capybara', 'kids']);
  assert.deepEqual(themesForArticle({ slug: 'capybara-gifts' }), ['capybara']);
  assert.deepEqual(themesForArticle({ slug: 'valentine-coloring-pages' }), ['valentine', 'capybara']);
  assert.deepEqual(themesForArticle({ slug: 'proud-corgi-dad-hoodie' }), ['animal', 'cat', 'dog']);
});

/* ---- wiring pins (source assertions, same style as pin-image.test) ---- */
const data = readFileSync(new URL('../lib/data.ts', import.meta.url), 'utf8');
const capyPage = readFileSync(new URL('../app/(site)/capybara/page.tsx', import.meta.url), 'utf8');
const adminPage = readFileSync(new URL('../app/admin/page.tsx', import.meta.url), 'utf8');
const content = readFileSync(new URL('../lib/content.tsx', import.meta.url), 'utf8');
const imgRoute = readFileSync(new URL('../app/api/img/[...path]/route.ts', import.meta.url), 'utf8');

test('data layer parses, persists, and proxifies wildwayAds', () => {
  assert.ok(data.includes('db.wildwayAds = parseWildwayAds(productValues)'), 'applySettings parses wildwayAds');
  assert.ok(data.includes("key: 'wildwayAds'"), 'syncDiff persists wildwayAds');
  assert.ok(data.includes("proxify(db.wildwayAds, 'wildwayAds')"), 'admin load proxifies wildway artwork');
  assert.ok(data.includes('dashboardPanels,wildwayAds'), 'chrome fetch excludes the ads row');
});

test('P1 shelf is wired after the Amazon shelves, before Stories', () => {
  const shelf = capyPage.indexOf('WildwayAdsSection');
  const stories = capyPage.indexOf('Capybara Stories');
  assert.ok(shelf > 0 && stories > shelf, 'Wildway shelf precedes Stories');
  assert.ok(capyPage.includes('placement="P1"'), 'P1 placement id');
});

test('Admin exposes the Wildway Ads section', () => {
  assert.ok(adminPage.includes("['wildway', 'Wildway Ads', Shirt]"), 'sidebar entry');
  assert.ok(adminPage.includes("<WildwayAdsSection {...props} />"), 'section renders');
});

test('linked images: sponsored only for Amazon hosts', () => {
  assert.ok(!content.includes('rel="noopener noreferrer sponsored">\n        {/* eslint-disable-next-line @next/next/no-img-element */}'),
    'linked-image rel is no longer hard-coded sponsored');
  assert.ok(content.includes("sponsored ? 'noopener noreferrer sponsored' : 'noopener noreferrer'"),
    'linked-image rel splits by host');
});

test('image proxy serves wildwayAds artwork', () => {
  assert.ok(imgRoute.includes("'wildwayAds'"), 'wildwayAds in SETTING_KEYS');
});
