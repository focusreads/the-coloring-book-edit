/**
 * Route A survival layer tests (2026-12-21 preview): media URL
 * rewriting + bundled-snapshot segment shaping. Pure fixtures; the
 * production modules under test are lib/media-rewrite.mjs and
 * lib/snapshot/snapshot.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rewriteMediaUrl, rewriteMediaText, resolveProxyPath } from '../lib/media-rewrite.mjs';
import {
  snapshotCategories, snapshotBooks, snapshotArticles, snapshotReviews,
  snapshotSettingsBase, snapshotSettingsRow, snapshotImageSlugs,
  snapshotExternalImages, snapshotArticleBySlug, snapshotGame,
} from '../lib/snapshot/snapshot.mjs';

const STORAGE = 'https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media';
const MEDIA_ID = '43aeb15e-4895-4c30-90fd-3923200a1893';

const index = {
  files: [
    'book-secret-garden.webp',
    'cute-coloring-pages-hero-1200x800.jpg',
    'game/capybara-pond.svg',
    'printables/capybara-coloring-pages.pdf',
    'f2mmvq3mxjgua1s.webp',
  ],
  printables: ['capybara-coloring-pages.pdf', 'cute-coloring-pages.pdf'],
  mediaById: { [MEDIA_ID]: 'cute-coloring-pages-hero-1200x800.jpg' },
  articleImage: { 'cute-coloring-pages': 'cute-coloring-pages-hero-1200x800.jpg' },
  bookImage: { 'secret-garden': 'book-secret-garden.webp' },
  reviewImage: {},
  settingImage: { 'capybaraProducts/f2mmvq3mxjgua1s': 'f2mmvq3mxjgua1s.webp' },
};

test('storage URL renders as /media when staged', () => {
  assert.equal(rewriteMediaUrl(`${STORAGE}/book-secret-garden.webp`, index), '/media/book-secret-garden.webp');
  assert.equal(rewriteMediaUrl(`${STORAGE}/game/capybara-pond.svg`, index), '/media/game/capybara-pond.svg');
});

test('storage printable renders as /printables', () => {
  assert.equal(rewriteMediaUrl(`${STORAGE}/printables/capybara-coloring-pages.pdf`, index), '/printables/capybara-coloring-pages.pdf');
});

test('unstaged storage URL stays remote (never invents a 404)', () => {
  assert.equal(rewriteMediaUrl(`${STORAGE}/not-staged.jpg`, index), `${STORAGE}/not-staged.jpg`);
});

test('media proxy references resolve to staged files', () => {
  assert.equal(rewriteMediaUrl(`/api/img/media/${MEDIA_ID}`, index), '/media/cute-coloring-pages-hero-1200x800.jpg');
  assert.equal(
    rewriteMediaUrl(`https://the-coloring-book-edit.vercel.app/api/img/media/${MEDIA_ID}`, index),
    '/media/cute-coloring-pages-hero-1200x800.jpg',
  );
});

test('slug and setting proxy references resolve to staged files', () => {
  assert.equal(rewriteMediaUrl('/api/img/article/cute-coloring-pages', index), '/media/cute-coloring-pages-hero-1200x800.jpg');
  assert.equal(rewriteMediaUrl('/api/img/book/secret-garden', index), '/media/book-secret-garden.webp');
  assert.equal(rewriteMediaUrl('/api/img/setting/capybaraProducts/f2mmvq3mxjgua1s', index), '/media/f2mmvq3mxjgua1s.webp');
});

test('unknown proxy references stay as proxy URLs', () => {
  assert.equal(rewriteMediaUrl('/api/img/article/not-in-index', index), '/api/img/article/not-in-index');
  assert.equal(rewriteMediaUrl('/api/img/media/00000000-0000-0000-0000-000000000000', index), '/api/img/media/00000000-0000-0000-0000-000000000000');
});

test('absolute own-site printable link becomes relative when staged', () => {
  assert.equal(
    rewriteMediaUrl('https://the-coloring-book-edit.vercel.app/printables/cute-coloring-pages.pdf', index),
    '/printables/cute-coloring-pages.pdf',
  );
});

test('external and data URLs pass through unchanged', () => {
  assert.equal(rewriteMediaUrl('https://www.amazon.com/dp/B000000000', index), 'https://www.amazon.com/dp/B000000000');
  assert.equal(rewriteMediaUrl('data:image/png;base64,AAAA', index), 'data:image/png;base64,AAAA');
  assert.equal(rewriteMediaUrl('/images/wildway/we-ride-at-dawn-hoodie.jpg', index), '/images/wildway/we-ride-at-dawn-hoodie.jpg');
  assert.equal(rewriteMediaUrl('', index), '');
});

test('article body text rewrites media, keeps external links', () => {
  const body = [
    `![hero](${STORAGE}/cute-coloring-pages-hero-1200x800.jpg)`,
    `[PDF](https://the-coloring-book-edit.vercel.app/printables/cute-coloring-pages.pdf)`,
    `[Buy](https://www.amazon.com/dp/B000000000)`,
    `![pin](/api/img/media/${MEDIA_ID})`,
    `[sister](https://findfreelancer.vercel.app/category/graphic-design)`,
  ].join('\n\n');
  const out = rewriteMediaText(body, index);
  assert.ok(out.includes('![hero](/media/cute-coloring-pages-hero-1200x800.jpg)'));
  assert.ok(out.includes('[PDF](/printables/cute-coloring-pages.pdf)'));
  assert.ok(out.includes('[Buy](https://www.amazon.com/dp/B000000000)'));
  assert.ok(out.includes('![pin](/media/cute-coloring-pages-hero-1200x800.jpg)'));
  assert.ok(out.includes('[sister](https://findfreelancer.vercel.app/category/graphic-design)'));
});

test('resolveProxyPath answers staged artwork without the database', () => {
  assert.equal(resolveProxyPath(['media', MEDIA_ID], index), '/media/cute-coloring-pages-hero-1200x800.jpg');
  assert.equal(resolveProxyPath(['book', 'secret-garden'], index), '/media/book-secret-garden.webp');
  assert.equal(resolveProxyPath(['setting', 'capybaraProducts', 'f2mmvq3mxjgua1s'], index), '/media/f2mmvq3mxjgua1s.webp');
  assert.equal(resolveProxyPath(['article', 'unknown-slug'], index), null);
  assert.equal(resolveProxyPath(['media'], index), null);
});

const snap = {
  tables: {
    categories: [
      { id: 'c2', slug: 'kids', created_at: '2026-12-12T00:00:00Z' },
      { id: 'c1', slug: 'adult', created_at: '2026-12-11T00:00:00Z' },
    ],
    books: [
      { id: 'b1', slug: 'old-book', status: 'published', created_at: '2026-12-11T00:00:00Z', cover_url: `${STORAGE}/book-secret-garden.webp` },
      { id: 'b2', slug: 'new-book', status: 'published', created_at: '2026-12-13T00:00:00Z', cover_url: '' },
      { id: 'b3', slug: 'draft-book', status: 'draft', created_at: '2026-12-14T00:00:00Z', cover_url: `${STORAGE}/x.jpg` },
    ],
    articles: [
      { id: 'a1', slug: 'cute-coloring-pages', status: 'published', created_at: '2026-12-21T00:00:00Z', content: 'BODY', featured_image_url: `/api/img/media/${MEDIA_ID}`, pin_image_url: '' },
      { id: 'a2', slug: 'draft-post', status: 'draft', created_at: '2026-12-20T00:00:00Z', content: 'X', featured_image_url: '' },
    ],
    book_reviews: [],
    site_settings: [
      { key: 'settings', value: { siteName: 'X' }, is_secret: false },
      { key: 'capybaraProducts', value: [], is_secret: false },
      { key: 'secretKey', value: 'nope', is_secret: true },
    ],
    game_pages: [
      { id: 'g2', slug: 'b-page', sort_order: 2, status: 'published', svg_url: `${STORAGE}/game/b.svg` },
      { id: 'g1', slug: 'a-page', sort_order: 1, status: 'published', svg_url: `${STORAGE}/game/a.svg` },
    ],
    game_categories: [{ id: 'gc1', slug: 'capybara', sort_order: 1 }],
    game_parent_links: [],
  },
};

test('snapshot segments keep live ordering and published-only rules', () => {
  assert.deepEqual(snapshotCategories(snap).map((r) => r.slug), ['adult', 'kids']);
  assert.deepEqual(snapshotBooks(snap).map((r) => r.slug), ['new-book', 'old-book']);
  assert.deepEqual(snapshotReviews(snap), []);
});

test('snapshot article list rows are light (no body, no featured payload)', () => {
  const rows = snapshotArticles(snap);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].slug, 'cute-coloring-pages');
  assert.ok(!('content' in rows[0]));
  assert.ok(!('featured_image_url' in rows[0]));
});

test('snapshot article by slug returns the full published row only', () => {
  assert.equal(snapshotArticleBySlug(snap, 'cute-coloring-pages')?.content, 'BODY');
  assert.equal(snapshotArticleBySlug(snap, 'draft-post'), null);
  assert.equal(snapshotArticleBySlug(snap, 'missing'), null);
});

test('snapshot settings split base rows from product rows and drop secrets', () => {
  assert.deepEqual(snapshotSettingsBase(snap, ['capybaraProducts']).map((r) => r.key), ['settings']);
  assert.equal(snapshotSettingsRow(snap, 'capybaraProducts')?.key, 'capybaraProducts');
  assert.equal(snapshotSettingsRow(snap, 'secretKey'), null);
});

test('snapshot image segments mirror the live slug/external queries', () => {
  assert.deepEqual(snapshotImageSlugs(snap, 'books', 'cover_url'), [{ slug: 'old-book' }]);
  assert.deepEqual(snapshotExternalImages(snap, 'books', 'cover_url'), [
    { slug: 'old-book', cover_url: `${STORAGE}/book-secret-garden.webp` },
  ]);
  assert.deepEqual(snapshotImageSlugs(snap, 'articles', 'featured_image_url'), [{ slug: 'cute-coloring-pages' }]);
});

test('snapshot game rows sort by sort_order', () => {
  const game = snapshotGame(snap);
  assert.deepEqual(game.pages.map((r) => r.slug), ['a-page', 'b-page']);
  assert.equal(game.categories.length, 1);
  assert.equal(game.settingsValue, undefined);
});
