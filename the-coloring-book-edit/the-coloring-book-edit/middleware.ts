import { NextRequest, NextResponse } from 'next/server';
import {
  BYPASS_COOKIE,
  blockPageHtml,
  countryFromHeaders,
  decideCountryLock,
  isAlwaysAllowedPath,
  normalizeCountry,
  parseCountryLockSettings,
  verifyBypassToken,
  type CountryLockSettings,
} from '@/lib/country-lock/core';

/**
 * Country Lock middleware (owner request 2026-12-20).
 *
 * Visitors from blocked countries (default: Bangladesh) receive a
 * polite 403 page instead of the website — no fake visitors, no
 * needless clicks; the market is the USA. The owner keeps full
 * access from Bangladesh: /admin always stays reachable, and after
 * his Admin login the bypass route sets a signed httpOnly cookie
 * that also opens the customer pages in that browser.
 *
 * Mechanism (Vercel free tier, verified 2026-12-20): the Vercel
 * edge sets x-vercel-ip-country on every request and overwrites
 * client-sent IP headers, so the country cannot be forged through
 * the platform. Edge Middleware + geo headers are available on the
 * Hobby plan. Unknown geo fails open (allow) so US indexing and
 * real visitors are never at risk; Google/Pinterest crawl from
 * US/EU IPs and pass the country check, with a crawler-UA
 * allowlist as a second safeguard.
 *
 * Settings come from the existing site_settings 'settings' JSON
 * (Admin → Settings → Country Lock), cached in module scope for
 * 60 s so the edge does not query Supabase per request. On any
 * settings-fetch failure the last-good value (or the owner's
 * default ON/BD) applies — non-blocked countries are unaffected
 * either way.
 */

const SETTINGS_TTL_MS = 60_000;
let cachedSettings: { at: number; settings: CountryLockSettings } | null = null;

async function loadSettings(): Promise<CountryLockSettings> {
  const now = Date.now();
  if (cachedSettings && now - cachedSettings.at < SETTINGS_TTL_MS) return cachedSettings.settings;
  let settings = cachedSettings?.settings ?? parseCountryLockSettings(null);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && anonKey) {
    try {
      const res = await fetch(`${url}/rest/v1/site_settings?key=eq.settings&select=value`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const rows = await res.json().catch(() => null);
        settings = parseCountryLockSettings(Array.isArray(rows) ? rows[0]?.value : null);
      }
    } catch {
      // Supabase unreachable: keep last-good/default. Blocked-country
      // handling degrades to the owner's stated default; everyone
      // else is unaffected.
    }
  }
  cachedSettings = { at: now, settings };
  return settings;
}

function bypassSecret(): string {
  return process.env.COUNTRY_LOCK_SECRET || process.env.REVALIDATE_SECRET || '';
}

const BLOCK_HEADERS = {
  'x-robots-tag': 'noindex, nofollow',
  'cache-control': 'private, no-store',
  'x-country-lock-decision': 'block:country-blocked',
} as const;

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Fast paths that need no settings fetch: the owner's door and
  // unresolved geo (fail open — see core.mjs).
  if (isAlwaysAllowedPath(pathname)) return NextResponse.next();
  const country = countryFromHeaders(
    (name: string) => request.headers.get(name),
    { testMode: process.env.COUNTRY_LOCK_TEST_MODE === '1', hostname: request.nextUrl.hostname },
  ) ?? normalizeCountry((request as { geo?: { country?: string } }).geo?.country);
  if (!country) return NextResponse.next();

  const settings = await loadSettings();
  const userAgent = request.headers.get('user-agent') || '';

  // Verify the owner bypass only when the request would otherwise
  // be blocked (keeps the common US path free of crypto work).
  let hasValidBypass = false;
  const preliminary = decideCountryLock({
    pathname, country, userAgent, settings, hasValidBypass: false,
  });
  if (preliminary.action === 'block') {
    const token = request.cookies.get(BYPASS_COOKIE)?.value || '';
    if (token) hasValidBypass = await verifyBypassToken(bypassSecret(), token);
  }

  const decision = hasValidBypass
    ? decideCountryLock({ pathname, country, userAgent, settings, hasValidBypass: true })
    : preliminary;

  if (decision.action === 'allow') {
    const res = NextResponse.next();
    res.headers.set('x-country-lock-decision', `allow:${decision.reason}`);
    return res;
  }

  // Blocked: APIs get a small JSON 403 (no content, no tracking);
  // pages get the self-contained branded block page.
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'region_blocked' }, { status: 403, headers: { ...BLOCK_HEADERS } });
  }
  return new NextResponse(blockPageHtml(), {
    status: 403,
    headers: { 'content-type': 'text/html; charset=utf-8', ...BLOCK_HEADERS },
  });
}

export const config = {
  // Everything except Next's static assets. _next/static must stay
  // reachable so the always-allowed /admin login can load its JS/CSS
  // from a blocked country; bundles alone carry no page content
  // (pages and APIs — including /api/img — are decided above).
  matcher: ['/((?!_next/static|_next/image).*)'],
};
