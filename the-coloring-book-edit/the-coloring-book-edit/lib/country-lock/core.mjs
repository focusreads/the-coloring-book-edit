/**
 * Country Lock — pure decision logic (owner request 2026-12-20).
 *
 * The owner (in Bangladesh) wants visitors from Bangladesh kept off
 * the public website (no fake visitors / needless clicks; the market
 * is the USA), while he himself keeps full access — Admin panel AND
 * customer pages — through his single admin email. US and other
 * visitors, Google and Pinterest must be unaffected.
 *
 * Platform-free pure JS (Web Crypto only) so `node --test` exercises
 * the exact production code and the same module runs in the Vercel
 * Edge middleware, the Node bypass route, and the Admin UI.
 *
 * Settings live in the existing site_settings 'settings' JSON as two
 * string keys (same convention as homeServicesVisible etc.):
 *   countryLockEnabled   '' or 'on' = lock on (default), 'off' = off
 *   countryLockCountries comma list of ISO 3166-1 alpha-2 codes;
 *                        empty = default ['BD']
 */

/** Cookie that lets the signed-in owner browse public pages from a
 *  blocked country. Issued only by POST /api/country-lock/bypass
 *  after server-side verification of an active-admin Supabase JWT. */
export const BYPASS_COOKIE = 'tcbe-owner-bypass';
export const BYPASS_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const DEFAULT_BLOCKED_COUNTRIES = ['BD'];

/** @typedef {{ enabled: boolean, countries: string[] }} CountryLockSettings */

/** Normalize a raw country value to an uppercase alpha-2 code or null. */
export function normalizeCountry(value) {
  const c = String(value ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
}

/** Parse a comma list (or array) into deduped valid alpha-2 codes. */
export function parseCountryList(raw) {
  const text = Array.isArray(raw) ? raw.join(',') : String(raw ?? '');
  return [...new Set(
    text.split(',').map((x) => x.trim().toUpperCase()).filter((x) => /^[A-Z]{2}$/.test(x)),
  )];
}

/** Admin-UI validation for the blocked-countries field. */
export function validateCountryListInput(raw) {
  const tokens = String(raw ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const bad = tokens.find((t) => !/^[A-Za-z]{2}$/.test(t));
  if (bad) return `“${bad}” is not a 2-letter country code. Use codes like BD, PK, IN — or leave the field empty for BD.`;
  return null;
}

/**
 * Parse lock settings from the site_settings 'settings' record.
 * Missing/invalid input falls back to the owner's default: ON, BD.
 * An enabled lock with an empty country list means the default list
 * (to block nothing, the owner turns the lock off instead).
 * @returns {CountryLockSettings}
 */
export function parseCountryLockSettings(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const enabled = String(s.countryLockEnabled ?? '').trim().toLowerCase() !== 'off';
  const countries = parseCountryList(s.countryLockCountries);
  return { enabled, countries: countries.length ? countries : [...DEFAULT_BLOCKED_COUNTRIES] };
}

/** Paths that stay reachable from every country, lock or no lock.
 *  /admin is the owner's recovery door: he can always sign in and
 *  turn the lock off. /robots.txt stays public so crawlers always
 *  read the real rules. The bypass API must be reachable so the
 *  owner can obtain/refresh/clear his bypass cookie from BD. */
export function isAlwaysAllowedPath(pathname) {
  const p = String(pathname || '/');
  return p === '/admin' || p.startsWith('/admin/')
    || p.startsWith('/api/country-lock/')
    || p === '/robots.txt' || p === '/favicon.ico' || p === '/icon.svg';
}

/** Search-engine and social-preview crawlers. They crawl from
 *  US/EU infrastructure, so the country check already passes them;
 *  this allowlist is a belt-and-braces SEO safeguard. It is
 *  UA-based and therefore spoofable (like a VPN) — an accepted
 *  trade-off documented in the country-lock report: the lock stops
 *  ordinary fake visitors and clicks, it is not a fortress. */
const CRAWLER_UA = /googlebot|google-inspectiontool|adsbot-google|mediapartners-google|bingbot|duckduckbot|applebot|yandexbot|baiduspider|pinterestbot|facebookexternalhit|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|telegrambot/i;
export function isCrawlerUA(userAgent) {
  return CRAWLER_UA.test(String(userAgent || ''));
}

export function isLocalHostname(hostname) {
  const h = String(hostname || '').toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

/**
 * Resolve the visitor country. On Vercel the edge sets
 * x-vercel-ip-country on every request and overwrites client-sent
 * IP headers, so the value cannot be forged through the platform.
 * The x-country-lock-test-country override exists ONLY for local
 * simulation: it is honored solely when test mode is explicitly on
 * AND the host is localhost, so it stays inert in production even
 * if the env var were ever set there by mistake.
 */
export function countryFromHeaders(getHeader, opts = {}) {
  if (opts.testMode && isLocalHostname(opts.hostname)) {
    const simulated = normalizeCountry(getHeader('x-country-lock-test-country'));
    if (simulated) return simulated;
  }
  return normalizeCountry(getHeader('x-vercel-ip-country'));
}

/**
 * The single allow/block decision.
 * Unknown country fails OPEN (allow): Vercel resolves BD reliably,
 * while an unresolved geo (rare IPs, some crawlers) must never cost
 * US indexing or real visitors.
 * @returns {{ action: 'allow' | 'block', reason: string }}
 */
export function decideCountryLock({ pathname, country, userAgent, settings, hasValidBypass }) {
  if (isAlwaysAllowedPath(pathname)) return { action: 'allow', reason: 'always-allowed-path' };
  const lock = settings && typeof settings === 'object' && 'enabled' in settings
    ? settings : parseCountryLockSettings(settings);
  if (!lock.enabled) return { action: 'allow', reason: 'lock-disabled' };
  const c = normalizeCountry(country);
  if (!c) return { action: 'allow', reason: 'country-unknown' };
  if (!lock.countries.includes(c)) return { action: 'allow', reason: 'country-allowed' };
  if (isCrawlerUA(userAgent)) return { action: 'allow', reason: 'crawler' };
  if (hasValidBypass) return { action: 'allow', reason: 'owner-bypass' };
  return { action: 'block', reason: 'country-blocked' };
}

/* ---------------- owner bypass token (HMAC-SHA256, Web Crypto) ---------------- */

const enc = new TextEncoder();

function b64urlEncode(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(text) {
  try {
    const b64 = String(text).replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function hmacSha256(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(String(secret)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return new Uint8Array(sig);
}

/** Token format: v1.<expiryMs>.<base64url HMAC of "tcbe-owner-bypass:v1.<expiryMs>"> */
export async function signBypassToken(secret, expiryMs) {
  const payload = `v1.${Math.trunc(expiryMs)}`;
  const sig = await hmacSha256(secret, `tcbe-owner-bypass:${payload}`);
  return `${payload}.${b64urlEncode(sig)}`;
}

/** Expiry (ms epoch) carried by a token, or null when malformed. */
export function bypassTokenExpiry(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const expiry = Number(parts[1]);
  return Number.isFinite(expiry) ? expiry : null;
}

export async function verifyBypassToken(secret, token, nowMs = Date.now()) {
  if (!secret || !token) return false;
  const expiry = bypassTokenExpiry(token);
  if (expiry === null || expiry <= nowMs) return false;
  const parts = String(token).split('.');
  const expected = await hmacSha256(secret, `tcbe-owner-bypass:v1.${parts[1]}`);
  const given = b64urlDecode(parts[2]);
  if (!given || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ given[i];
  return diff === 0;
}

/* ---------------- block page ---------------- */

/** Minimal branded block page. Fully self-contained (inline CSS, no
 *  external assets) because blocked visitors receive no site assets.
 *  Served with HTTP 403 + X-Robots-Tag: noindex by the middleware,
 *  so it can never enter the index; US crawlers never see it. */
export function blockPageHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Not Available in Your Region — The Coloring Book Edit</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FAF8F3;color:#292929;font-family:Georgia,'Times New Roman',serif;padding:24px}
  .card{max-width:520px;width:100%;background:#fff;border:1px solid #E4DCCB;border-radius:20px;padding:44px 36px;text-align:center;box-shadow:0 10px 30px rgba(38,61,50,.08)}
  .brand{letter-spacing:.18em;font-size:12px;font-weight:700;color:#C3A66A;text-transform:uppercase;margin:0 0 18px}
  h1{font-size:28px;line-height:1.25;color:#263D32;margin:0 0 14px;font-weight:600}
  p{font-size:16px;line-height:1.6;color:#4A4A44;margin:0 0 10px}
  .rule{width:56px;height:3px;background:#C3A66A;border-radius:2px;margin:22px auto}
  .owner{font-size:13px;color:#6B6A63;margin-top:18px}
  .owner a{color:#263D32}
</style>
</head>
<body>
  <main class="card">
    <p class="brand">The Coloring Book Edit</p>
    <h1>Not available in your region</h1>
    <div class="rule"></div>
    <p>Thank you for visiting. This website is currently not available in your region.</p>
    <p>We hope to welcome you in the future.</p>
    <p class="owner">Site owner? <a href="/admin">Sign in</a></p>
  </main>
</body>
</html>`;
}
