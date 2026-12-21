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
  DEFAULT_WILWAY_ADS, WILWAY_ACTIVE_PLACEMENTS, blogWildwayAd, isWildwayUrl,
  ownDesignSlugsForArticle, parseWildwayAds, pickWildwayAds,
  themesForArticle, themesForBookCategory, wearHeadingForBookCategory, withWildwayUtm,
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
  assert.equal(pickWildwayAds(DEFAULT_WILWAY_ADS, { wildwayPlacementA1: 'off' }, 'A1', ['capybara'], 4).length, 0);
  assert.equal(pickWildwayAds(DEFAULT_WILWAY_ADS, ON, 'G1', ['capybara'], 4).length, 0, 'G1 parent gate not wired (owner decision pending)');
  assert.ok(!WILWAY_ACTIVE_PLACEMENTS.includes('G1'), 'G1 stays unwired');
  assert.deepEqual([...WILWAY_ACTIVE_PLACEMENTS].sort(),
    ['A1', 'B1', 'C1', 'H1', 'K1', 'L1', 'M1', 'P1', 'R1', 'R2', 'T1'].sort());
});

test('round-2 defaults: every wired slot assigned, corgi off the capybara shelf', () => {
  const bySlug = Object.fromEntries(DEFAULT_WILWAY_ADS.map((a) => [a.slug, a]));
  for (const slug of ['we-ride-at-dawn', 'capybara-valentine']) {
    assert.deepEqual([...bySlug[slug].placements].sort(), [...WILWAY_ACTIVE_PLACEMENTS].sort(), `${slug} on all wired slots`);
    assert.ok(bySlug[slug].themes.includes('general'), `${slug} is a general bestseller`);
  }
  assert.ok(!bySlug['proud-corgi-dad'].placements.includes('P1'), 'corgi never on P1');
  assert.deepEqual([...bySlug['proud-corgi-dad'].placements].sort(),
    WILWAY_ACTIVE_PLACEMENTS.filter((p) => p !== 'P1').sort());
  assert.deepEqual(bySlug['we-ride-at-dawn'].themes, ['capybara', 'animal', 'valentine', 'general']);
  assert.deepEqual(bySlug['capybara-valentine'].themes, ['capybara', 'valentine', 'general']);
  assert.deepEqual(bySlug['proud-corgi-dad'].themes, ['animal', 'dog', 'general']);
});

test('general slots (H1/L1/R1) pick all three bestsellers', () => {
  for (const slot of ['H1', 'L1']) {
    const picks = pickWildwayAds(DEFAULT_WILWAY_ADS, ON, slot, ['general'], 4, { allowGeneralFallback: true });
    assert.deepEqual(picks.map((a) => a.slug), ['we-ride-at-dawn', 'capybara-valentine', 'proud-corgi-dad'], slot);
  }
  const r1 = pickWildwayAds(DEFAULT_WILWAY_ADS, ON, 'R1', ['general', 'cozy'], 3);
  assert.equal(r1.length, 3);
});

test('themed slots match themes and hide on no match (fallback rule)', () => {
  const slugs = (slot, themes, max = 3, opts) =>
    pickWildwayAds(DEFAULT_WILWAY_ADS, ON, slot, themes, max, opts).map((a) => a.slug);
  // A1 article themes
  assert.deepEqual(slugs('A1', ['capybara']), ['we-ride-at-dawn', 'capybara-valentine']);
  assert.deepEqual(slugs('A1', ['animal', 'cat', 'dog']), ['we-ride-at-dawn', 'proud-corgi-dad']);
  assert.deepEqual(slugs('A1', ['valentine', 'capybara']), ['we-ride-at-dawn', 'capybara-valentine']);
  assert.deepEqual(slugs('A1', ['floral', 'wildflower']), [], 'floral article hides (no floral ad yet)');
  assert.deepEqual(slugs('A1', ['mandala', 'book-lover', 'cozy']), [], 'mandala article hides');
  assert.deepEqual(slugs('A1', ['general']), ['we-ride-at-dawn', 'capybara-valentine', 'proud-corgi-dad']);
  // T1 printable hub themes
  assert.deepEqual(slugs('T1', ['capybara', 'animal', 'floral']),
    ['we-ride-at-dawn', 'capybara-valentine', 'proud-corgi-dad']);
  // K1/C1/R2 book-category themes
  assert.deepEqual(slugs('K1', themesForBookCategory('kids-coloring-books')), ['we-ride-at-dawn', 'capybara-valentine']);
  assert.deepEqual(slugs('C1', themesForBookCategory('animal-coloring-books')), ['we-ride-at-dawn', 'proud-corgi-dad']);
  assert.deepEqual(slugs('K1', themesForBookCategory('floral-coloring-books')), [], 'floral book hides');
  assert.deepEqual(slugs('R2', themesForBookCategory('adult-coloring-books'), 2), [], 'adult review hides (no book-lover ad yet)');
  // M1 comparisons: floral only — hidden until a floral ad exists
  assert.deepEqual(slugs('M1', ['floral', 'wildflower'], 2), []);
  const floralAd = ad({ id: 'f', slug: 'floral-bird', themes: ['floral'], placements: ['M1'] });
  assert.deepEqual(pickWildwayAds([floralAd], ON, 'M1', ['floral', 'wildflower'], 2).map((a) => a.slug), ['floral-bird']);
});

test('dedicated design articles never re-show their own design', () => {
  const corgiArticle = {
    slug: 'proud-corgi-dad-hoodie',
    content: 'See it: https://wildwayprints.com/campaign/proudcorgidadshirt',
  };
  assert.deepEqual(ownDesignSlugsForArticle(corgiArticle, DEFAULT_WILWAY_ADS), ['proud-corgi-dad']);
  const picks = pickWildwayAds(DEFAULT_WILWAY_ADS, ON, 'A1', themesForArticle(corgiArticle), 3,
    { excludeSlugs: ownDesignSlugsForArticle(corgiArticle, DEFAULT_WILWAY_ADS) });
  assert.deepEqual(picks.map((a) => a.slug), ['we-ride-at-dawn'], 'other designs only');
  assert.deepEqual(ownDesignSlugsForArticle({ slug: 'raccoon-t-shirts-funny-trash-panda-gifts' }, DEFAULT_WILWAY_ADS), ['we-ride-at-dawn']);
  assert.deepEqual(ownDesignSlugsForArticle({ slug: 'capybara-t-shirts-cute-cozy-gifts' }, DEFAULT_WILWAY_ADS), ['capybara-valentine']);
  assert.deepEqual(ownDesignSlugsForArticle({ slug: 'capybara-coloring-pages', content: 'no shop links' }, DEFAULT_WILWAY_ADS), [],
    'capybara printable article keeps capybara ads');
  const urlOnly = { slug: 'some-guide', content: 'link https://wildwayprints.com/campaign/cuteraccooncapybara here' };
  assert.deepEqual(ownDesignSlugsForArticle(urlOnly, DEFAULT_WILWAY_ADS), ['we-ride-at-dawn'], 'body campaign link excludes that design');
});

test('blog in-feed card rotates by page number, one per page', () => {
  assert.equal(blogWildwayAd(DEFAULT_WILWAY_ADS, ON, 1)?.slug, 'we-ride-at-dawn');
  assert.equal(blogWildwayAd(DEFAULT_WILWAY_ADS, ON, 2)?.slug, 'capybara-valentine');
  assert.equal(blogWildwayAd(DEFAULT_WILWAY_ADS, ON, 3)?.slug, 'proud-corgi-dad');
  assert.equal(blogWildwayAd(DEFAULT_WILWAY_ADS, ON, 4)?.slug, 'we-ride-at-dawn');
  assert.equal(blogWildwayAd(DEFAULT_WILWAY_ADS, { wildwayPlacementB1: 'off' }, 1), null);
  assert.equal(blogWildwayAd([], ON, 1), null);
});

test('category strip headings match the plan', () => {
  assert.equal(wearHeadingForBookCategory('floral-coloring-books'), 'Wear the Flowers');
  assert.equal(wearHeadingForBookCategory('animal-coloring-books'), 'Wear the Animals');
  assert.equal(wearHeadingForBookCategory('kids-coloring-books'), 'Wear the Capybaras');
  assert.equal(wearHeadingForBookCategory('mandala-coloring-books'), 'Wear the Calm');
  assert.equal(wearHeadingForBookCategory('adult-coloring-books'), 'Wear the Cozy');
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

/* ---- round-2 wiring pins: every plan slot at its §2 position ---- */
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const homePage = read('../app/(site)/page.tsx');
const blogPage = read('../app/(site)/blog/page.tsx');
const articlePage = read('../app/(site)/articles/[slug]/page.tsx');
const bookPage = read('../app/(site)/books/[slug]/page.tsx');
const categoryPage = read('../app/(site)/category/[slug]/page.tsx');
const collectionsPage = read('../app/(site)/collections/page.tsx');
const reviewsPage = read('../app/(site)/reviews/page.tsx');
const reviewPage = read('../app/(site)/reviews/[slug]/page.tsx');
const comparisonsPage = read('../app/(site)/comparisons/page.tsx');

test('H1 sits after Latest Coloring Books, before Coloring Guides', () => {
  const latest = homePage.indexOf('<h2>Latest Coloring Books</h2>');
  const h1 = homePage.indexOf('placement="H1"');
  const guides = homePage.indexOf('<h2>Coloring Guides</h2>');
  assert.ok(latest > 0 && h1 > latest && guides > h1, 'H1 between Latest Books and Guides');
  assert.ok(homePage.includes('shopButton'), 'Visit Wildway Prints button');
});

test('B1 inserts one in-feed card after the 4th article card', () => {
  assert.ok(blogPage.includes('blogWildwayAd(db.wildwayAds, db.settings, page)'), 'rotation by page');
  assert.ok(blogPage.includes('splice(Math.min(4, gridCards.length), 0'), 'inserted after 4th card');
  assert.ok(blogPage.includes('placement="B1"'), 'B1 placement id');
});

test('A1 sits after the disclosure, before the AdSense slot; hub uses T1', () => {
  const disclosure = articlePage.indexOf('className="disclosure"');
  const a1 = articlePage.indexOf('<WildwayAdsSection');
  const adsense = articlePage.indexOf('<AdSenseArticleAds');
  assert.ok(disclosure > 0 && a1 > disclosure && adsense > a1, 'A1 after disclosure, before AdSense');
  assert.ok(articlePage.includes("'free-printable-coloring-pages' ? 'T1' : 'A1'"), 'hub uses T1');
  assert.ok(articlePage.includes("['capybara', 'animal', 'floral']"), 'hub themes capybara/animal/floral');
  assert.ok(articlePage.includes('themesForArticle(a)'), 'article theme resolver');
  assert.ok(articlePage.includes('excludeSlugs: ownDesignSlugsForArticle(a, wildwayAds)'), 'own design excluded');
  assert.ok(articlePage.includes('max={3}'), 'article cap 3');
});

test('K1 sits after You May Also Like, themed by book category', () => {
  const alsoLike = bookPage.indexOf('You May Also Like');
  const k1 = bookPage.indexOf('placement="K1"');
  assert.ok(alsoLike > 0 && k1 > alsoLike, 'K1 after related books');
  assert.ok(bookPage.includes('themesForBookCategory(b.categorySlug)'), 'book category themes');
  const cta = bookPage.indexOf('cta-box');
  assert.ok(cta > 0 && cta < alsoLike, 'Amazon CTA stays in the detail grid, far above K1');
});

test('C1 sits after the book grid; L1 after the last shelf', () => {
  const grid = categoryPage.indexOf('className="grid"');
  const c1 = categoryPage.indexOf('placement="C1"');
  assert.ok(grid > 0 && c1 > grid, 'C1 after book grid');
  assert.ok(categoryPage.includes('wearHeadingForBookCategory(c.slug)'), 'Wear the {theme} heading');
  const shelves = collectionsPage.indexOf('shelves.map');
  const l1 = collectionsPage.indexOf('placement="L1"');
  assert.ok(shelves > 0 && l1 > shelves, 'L1 after shelves');
});

test('R1 after Guides grid; R2 after CTA + ShareRow; M1 at comparisons end', () => {
  const guides = reviewsPage.indexOf('Coloring Guides');
  const r1 = reviewsPage.indexOf('placement="R1"');
  assert.ok(guides > 0 && r1 > guides, 'R1 after guides');
  const share = reviewPage.indexOf('ShareRow');
  const r2 = reviewPage.indexOf('placement="R2"');
  assert.ok(share > 0 && r2 > share, 'R2 after ShareRow');
  assert.ok(reviewPage.includes('themesForBookCategory(book.categorySlug)'), 'R2 book-category themes');
  assert.ok(reviewPage.includes('max={2}'), 'R2 cap 2');
  const choose = comparisonsPage.indexOf('How to choose between them');
  const m1 = comparisonsPage.indexOf('placement="M1"');
  assert.ok(choose > 0 && m1 > choose, 'M1 end strip');
  assert.ok(comparisonsPage.includes("themes={['floral', 'wildflower']}"), 'M1 floral themes');
});

test('G1 parent-gate slot stays unwired (owner decision pending)', () => {
  for (const [name, src] of Object.entries({ homePage, blogPage, articlePage, bookPage, categoryPage, collectionsPage, reviewsPage, reviewPage, comparisonsPage })) {
    assert.ok(!src.includes('placement="G1"'), `${name} has no G1`);
  }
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
  // §3.5: own-store hosts (wildwayprints.com, teamitcenter.com,
  // findfreelancer.vercel.app) must never be stamped sponsored —
  // the sponsored test targets Amazon hosts only.
  const sponsoredLines = content.split('\n').filter((l) => l.includes('const sponsored'));
  assert.ok(sponsoredLines.length >= 2, 'both link paths split rel by host');
  for (const line of sponsoredLines) {
    assert.ok(line.includes('amazon'), 'sponsored test targets Amazon');
    assert.ok(!/wildwayprints|teamitcenter|findfreelancer/.test(line), 'own-store hosts not sponsored');
  }
});

test('image proxy serves wildwayAds artwork', () => {
  assert.ok(imgRoute.includes("'wildwayAds'"), 'wildwayAds in SETTING_KEYS');
});
