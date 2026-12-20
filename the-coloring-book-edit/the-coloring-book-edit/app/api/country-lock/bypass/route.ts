import { createClient } from '@supabase/supabase-js';
import {
  BYPASS_COOKIE,
  BYPASS_MAX_AGE_SECONDS,
  bypassTokenExpiry,
  isLocalHostname,
  signBypassToken,
  verifyBypassToken,
} from '@/lib/country-lock/core';

/**
 * Owner bypass for the Country Lock (2026-12-20).
 *
 * POST   — after the owner's real Admin login, the admin client
 *          calls this with his Supabase access token. The token is
 *          verified server-side through the existing
 *          public.is_active_admin() RLS helper (same pattern as
 *          /api/revalidate; anon key only, no service-role key).
 *          Only an active admin — the owner's akibunnesa account —
 *          can obtain the cookie. The signed httpOnly cookie
 *          (30 days) then lets that browser open customer pages
 *          from Bangladesh too: one email controls the whole site.
 * DELETE — clears the cookie (Admin Log Out calls this).
 * GET    — status for Admin → Settings: whether the server secret
 *          is configured and whether this browser currently holds
 *          a valid bypass.
 *
 * Signing secret: COUNTRY_LOCK_SECRET env var (owner-set in
 * Vercel), falling back to REVALIDATE_SECRET. With neither set,
 * issuance fails closed (503) — /admin stays reachable and the
 * owner can turn the lock off in Admin → Settings to recover.
 *
 * Local-mode testing: with no Supabase env configured, POST also
 * accepts a localhost request in development/test mode so the
 * full flow can be exercised locally. In production the Supabase
 * env is always set and the host is never localhost, so that
 * branch is unreachable there.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function bypassSecret(): string {
  return process.env.COUNTRY_LOCK_SECRET || process.env.REVALIDATE_SECRET || '';
}

function supabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

async function isActiveAdminCaller(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length).trim() : '';
  if (!token || !supabaseConfigured()) return false;
  try {
    const sb = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL as string,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
      {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      },
    );
    const { data, error } = await sb.rpc('is_active_admin');
    return !error && data === true;
  } catch {
    return false;
  }
}

function localTestAllowed(req: Request): boolean {
  if (supabaseConfigured()) return false;
  if (process.env.NODE_ENV !== 'development' && process.env.COUNTRY_LOCK_TEST_MODE !== '1') return false;
  try {
    return isLocalHostname(new URL(req.url).hostname);
  } catch {
    return false;
  }
}

function cookieValue(req: Request, name: string): string {
  const header = req.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return '';
}

function bypassCookieHeader(req: Request, value: string, maxAge: number): string {
  let secure = true;
  try {
    const url = new URL(req.url);
    secure = url.protocol === 'https:' || !isLocalHostname(url.hostname);
  } catch { /* keep secure */ }
  return [
    `${BYPASS_COOKIE}=${value}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Lax',
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

export async function POST(req: Request): Promise<Response> {
  const secret = bypassSecret();
  if (!secret) {
    return Response.json(
      { error: 'bypass_not_configured', detail: 'Set COUNTRY_LOCK_SECRET (or REVALIDATE_SECRET) in Vercel env vars.' },
      { status: 503 },
    );
  }
  const authorized = (await isActiveAdminCaller(req)) || localTestAllowed(req);
  if (!authorized) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  const expiry = Date.now() + BYPASS_MAX_AGE_SECONDS * 1000;
  const token = await signBypassToken(secret, expiry);
  return Response.json(
    { bypass: true, expiresAt: new Date(expiry).toISOString() },
    { headers: { 'Set-Cookie': bypassCookieHeader(req, token, BYPASS_MAX_AGE_SECONDS) } },
  );
}

export async function DELETE(req: Request): Promise<Response> {
  return Response.json(
    { bypass: false },
    { headers: { 'Set-Cookie': bypassCookieHeader(req, '', 0) } },
  );
}

export async function GET(req: Request): Promise<Response> {
  const secret = bypassSecret();
  const token = cookieValue(req, BYPASS_COOKIE);
  const active = token ? await verifyBypassToken(secret, token) : false;
  const expiry = active ? bypassTokenExpiry(token) : null;
  return Response.json({
    configured: Boolean(secret),
    bypassActive: active,
    expiresAt: expiry ? new Date(expiry).toISOString() : null,
  });
}
