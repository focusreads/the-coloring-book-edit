/**
 * Regression test (2026-12-20): Admin Pin Image field did not persist
 * on re-open for published articles. Root cause: PUBLIC_COLUMNS
 * omitted pin_image_url, so Admin/public loads mapped pinImage to ''
 * and the public list mapping blanked it explicitly. These checks
 * pin the wiring so the field cannot silently drop again.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const data = readFileSync(new URL('../lib/data.ts', import.meta.url), 'utf8');
const site = readFileSync(new URL('../components/site.tsx', import.meta.url), 'utf8');
const articlePage = readFileSync(new URL('../app/(site)/articles/[slug]/page.tsx', import.meta.url), 'utf8');

test('article and review column lists select pin_image_url', () => {
  const articles = data.match(/articles: '([^']+)'/)?.[1] || '';
  const reviews = data.match(/reviews: '([^']+)'/)?.[1] || '';
  assert.ok(articles.split(',').includes('pin_image_url'), 'articles columns must include pin_image_url');
  assert.ok(reviews.split(',').includes('pin_image_url'), 'reviews columns must include pin_image_url');
});

test('public mapping never blanks pinImage', () => {
  assert.ok(!data.includes("pinImage: '' }"), 'public mapping must not blank pinImage');
  assert.ok(data.includes('pinImage: normalizeImgUrl(a.pinImage)'), 'public mapping keeps the stored pin image');
});

test('save path writes pin_image_url from the form value', () => {
  assert.ok(data.includes('pin_image_url: a.pinImage || null'), 'articleToRow must write pin_image_url');
});

test('Pinterest share carries the pin image as media', () => {
  assert.ok(site.includes('pinImage?: string'), 'ShareRow accepts pinImage');
  assert.ok(site.includes('&media=${encodeURIComponent(media)}'), 'Pinterest URL includes media param');
  assert.ok(articlePage.includes('pinImage={a.pinImage}'), 'article page passes pinImage to ShareRow');
});
