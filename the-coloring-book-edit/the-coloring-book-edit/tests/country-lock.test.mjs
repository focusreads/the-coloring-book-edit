/**
 * Country Lock tests (owner request 2026-12-20): Bangladesh visitors
 * must not reach the public site, the owner keeps full access via
 * Admin login + signed bypass cookie, and US/Google/Pinterest
 * traffic is unaffected. These tests exercise the exact production
 * logic in lib/country-lock/core.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BYPASS_COOKIE,
  blockPageHtml,
  bypassTokenExpiry,
  countryFromHeaders,
  decideCountryLock,
  isAlwaysAllowedPath,
  isCrawlerUA,
  parseCountryLockSettings,
  signBypassToken,
  validateCountryListInput,
  verifyBypassToken,
} from '../lib/country-lock/core.mjs';

const BD_BROWSER_UA = 'Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';
const US_BROWSER_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
const GOOGLEBOT_UA = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

const decide = (over = {}) => decideCountryLock({
  pathname: '/',
  country: 'BD',
  userAgent: BD_BROWSER_UA,
  settings: { countryLockEnabled: 'on', countryLockCountries: 'BD' },
  hasValidBypass: false,
  ...over,
});

/* ---------------- settings parsing ---------------- */

test('defaults: missing settings = lock ON, BD blocked', () => {
  assert.deepEqual(parseCountryLockSettings(null), { enabled: true, countries: ['BD'] });
  assert.deepEqual(parseCountryLockSettings({}), { enabled: true, countries: ['BD'] });
  assert.deepEqual(parseCountryLockSettings({ countryLockEnabled: '', countryLockCountries: '' }),
    { enabled: true, countries: ['BD'] });
});

test('off disables the lock; custom lists parse, dedupe and uppercase', () => {
  assert.deepEqual(parseCountryLockSettings({ countryLockEnabled: 'off' }),
    { enabled: false, countries: ['BD'] });
  assert.deepEqual(parseCountryLockSettings({ countryLockEnabled: 'on', countryLockCountries: 'bd, PK, bd, in' }),
    { enabled: true, countries: ['BD', 'PK', 'IN'] });
  // Invalid tokens are dropped; an all-invalid list falls back to BD.
  assert.deepEqual(parseCountryLockSettings({ countryLockCountries: 'Bangladesh, B1' }),
    { enabled: true, countries: ['BD'] });
});

test('admin validation rejects non-alpha-2 tokens with a clear message', () => {
  assert.equal(validateCountryListInput('BD, pk'), null);
  assert.equal(validateCountryListInput(''), null);
  assert.match(validateCountryListInput('Bangladesh'), /not a 2-letter country code/);
});

/* ---------------- decisions ---------------- */

test('BD visitor is blocked on public pages and APIs', () => {
  assert.equal(decide().action, 'block');
  assert.equal(decide({ pathname: '/blog' }).action, 'block');
  assert.equal(decide({ pathname: '/articles/best-adult-coloring-books' }).action, 'block');
  assert.equal(decide({ pathname: '/api/img/media/abc' }).action, 'block');
  assert.equal(decide({ pathname: '/api/track' }).action, 'block');
  assert.equal(decide({ pathname: '/sitemap.xml' }).action, 'block');
  assert.equal(decide({ pathname: '/free-coloring-pages-pack.pdf' }).action, 'block');
});

test('US and other-country visitors are allowed everywhere', () => {
  assert.equal(decide({ country: 'US', userAgent: US_BROWSER_UA }).action, 'allow');
  assert.equal(decide({ country: 'GB' }).action, 'allow');
  assert.equal(decide({ country: 'IN' }).action, 'allow');
  assert.equal(decide({ country: 'US', pathname: '/api/img/media/abc' }).action, 'allow');
});

test('owner bypass opens public pages from BD', () => {
  const d = decide({ hasValidBypass: true });
  assert.equal(d.action, 'allow');
  assert.equal(d.reason, 'owner-bypass');
  assert.equal(decide({ pathname: '/capybara', hasValidBypass: true }).action, 'allow');
  assert.equal(decide({ pathname: '/api/img/media/abc', hasValidBypass: true }).action, 'allow');
});

test('Admin login and recovery paths are always reachable from BD', () => {
  for (const p of ['/admin', '/admin/', '/api/country-lock/bypass', '/robots.txt', '/favicon.ico', '/icon.svg']) {
    assert.equal(isAlwaysAllowedPath(p), true, p);
    assert.equal(decide({ pathname: p }).action, 'allow', p);
  }
  assert.equal(isAlwaysAllowedPath('/administrator'), false);
  assert.equal(isAlwaysAllowedPath('/api/track'), false);
});

test('crawlers pass even from a blocked country (SEO safeguard)', () => {
  assert.equal(isCrawlerUA(GOOGLEBOT_UA), true);
  assert.equal(decide({ userAgent: GOOGLEBOT_UA }).action, 'allow');
  assert.equal(decide({ userAgent: 'Mozilla/5.0 (compatible; bingbot/2.0)' }).action, 'allow');
  assert.equal(decide({ userAgent: 'Pinterestbot/1.0' }).action, 'allow');
  assert.equal(isCrawlerUA(BD_BROWSER_UA), false);
});

test('unknown country fails open; lock off opens everything', () => {
  assert.equal(decide({ country: null }).action, 'allow');
  assert.equal(decide({ country: '' }).action, 'allow');
  assert.equal(decide({ country: 'XX' }).action, 'allow'); // not in blocked list
  assert.equal(decide({ settings: { countryLockEnabled: 'off', countryLockCountries: 'BD' } }).action, 'allow');
  assert.equal(decide({ country: 'PK', settings: { countryLockEnabled: 'on', countryLockCountries: 'BD,PK' } }).action, 'block');
});

/* ---------------- country resolution ---------------- */

test('country comes from the Vercel edge header', () => {
  const get = (name) => ({ 'x-vercel-ip-country': 'BD' })[name] ?? null;
  assert.equal(countryFromHeaders(get, {}), 'BD');
  assert.equal(countryFromHeaders(() => null, {}), null);
  assert.equal(countryFromHeaders(() => 'bd', {}), 'BD');
  assert.equal(countryFromHeaders(() => 'Bangladesh', {}), null);
});

test('test-country override is inert outside localhost test mode', () => {
  const headers = { 'x-vercel-ip-country': 'US', 'x-country-lock-test-country': 'BD' };
  const get = (name) => headers[name] ?? null;
  assert.equal(countryFromHeaders(get, { testMode: false, hostname: 'localhost' }), 'US');
  assert.equal(countryFromHeaders(get, { testMode: true, hostname: 'the-coloring-book-edit.vercel.app' }), 'US');
  assert.equal(countryFromHeaders(get, { testMode: true, hostname: 'localhost' }), 'BD');
  assert.equal(countryFromHeaders(get, { testMode: true, hostname: '127.0.0.1' }), 'BD');
});

/* ---------------- bypass token ---------------- */

test('bypass token signs, verifies, expires and rejects tampering', async () => {
  const secret = 'test-secret-value';
  const now = 1_800_000_000_000;
  const token = await signBypassToken(secret, now + 60_000);
  assert.equal(bypassTokenExpiry(token), now + 60_000);
  assert.equal(await verifyBypassToken(secret, token, now), true);
  assert.equal(await verifyBypassToken(secret, token, now + 61_000), false, 'expired');
  assert.equal(await verifyBypassToken('other-secret', token, now), false, 'wrong secret');
  const tampered = token.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
  assert.equal(await verifyBypassToken(secret, tampered, now), false, 'tampered signature');
  const extended = await signBypassToken(secret, now + 60_000);
  const forgedExpiry = extended.replace(String(now + 60_000), String(now + 999_999_999));
  assert.equal(await verifyBypassToken(secret, forgedExpiry, now), false, 'forged expiry');
  assert.equal(await verifyBypassToken(secret, '', now), false);
  assert.equal(await verifyBypassToken(secret, 'garbage', now), false);
  assert.equal(await verifyBypassToken('', token, now), false, 'no secret configured');
  assert.equal(BYPASS_COOKIE, 'tcbe-owner-bypass');
});

/* ---------------- block page ---------------- */

test('block page is branded, polite and noindex, with an owner door', () => {
  const html = blockPageHtml();
  assert.match(html, /The Coloring Book Edit/);
  assert.match(html, /Not available in your region/);
  assert.match(html, /name="robots" content="noindex, nofollow"/);
  assert.match(html, /href="\/admin"/);
  assert.ok(!html.includes('<script'), 'no scripts: fully self-contained');
  assert.ok(!/src="http/.test(html), 'no external assets');
});
