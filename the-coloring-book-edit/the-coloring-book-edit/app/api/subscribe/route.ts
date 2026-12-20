import { getSupabase } from '@/lib/supabase';
import { FREE_PACK_PATH, isValidSubscribeEmail, normalizeEmail, normalizeSource } from '@/lib/subscribe/core';

/**
 * Email subscription intake (2026-12-19, sir's order).
 *
 * The browser posts { email, source, website_hp } here; the row is
 * written server-side through the validated subscribe_email RPC
 * (supabase/email-subscribers-2026-12-19.sql), which repeats the
 * validation, dedupes, and caps signups per minute — direct table
 * access stays closed by RLS (anon cannot even read the list).
 *
 * Abuse posture mirrors /api/track: same-site Origin/Referer only,
 * 2 KB body cap, per-IP rate limit, bot user agents and honeypot
 * hits get a quiet success with nothing saved (no hint to bots).
 * Failures are visible: RPC errors log + 500 (the 2026-12-19
 * track-route lesson — never swallow a database error silently).
 * Responses never reveal whether an address was already listed.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BOT_RE = /(bot|crawl|spider|slurp|bingpreview|facebookexternalhit|headless|python-requests|curl\/|wget\/)/i;
const SITE_HOSTS = new Set(['the-coloring-book-edit.vercel.app']);
const MAX_BODY_BYTES = 2048;
const MINUTE = 60_000;
const MAX_PER_MINUTE = 10;

const ipHits = new Map<string, number[]>();

function clientIp(req: Request): string {
  const real = req.headers.get('x-real-ip');
  if (real) return real.trim();
  const xff = req.headers.get('x-forwarded-for') || '';
  return (xff.split(',')[0] || '').trim() || 'unknown';
}

function sameSite(req: Request): boolean {
  // Compare hostnames (the Host header may carry a port, e.g. in
  // local dev; the Origin hostname never does).
  const reqHost = (req.headers.get('host') || '').toLowerCase().split(':')[0];
  const check = (value: string | null): boolean | null => {
    if (!value) return null;
    try {
      const host = new URL(value).hostname.toLowerCase();
      return host === reqHost || SITE_HOSTS.has(host);
    } catch { return false; }
  };
  const origin = check(req.headers.get('origin'));
  if (origin !== null) return origin;
  const referer = check(req.headers.get('referer'));
  if (referer !== null) return referer;
  return false; // no Origin and no Referer: not a browser form post
}

function limited(ip: string, now: number): boolean {
  const arr = (ipHits.get(ip) || []).filter((t) => now - t < MINUTE);
  if (arr.length >= MAX_PER_MINUTE) { ipHits.set(ip, arr); return true; }
  arr.push(now);
  ipHits.set(ip, arr);
  if (ipHits.size > 5000) { // bound memory under address churn
    for (const k of ipHits.keys()) {
      const kept = (ipHits.get(k) || []).filter((t) => now - t < MINUTE);
      if (kept.length) ipHits.set(k, kept); else ipHits.delete(k);
      if (ipHits.size <= 4000) break;
    }
  }
  return false;
}

const json = (body: Record<string, unknown>, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export async function POST(req: Request) {
  try {
    if (!sameSite(req)) return json({ ok: false, error: 'forbidden' }, 403);
    const len = Number(req.headers.get('content-length') || 0);
    if (len > MAX_BODY_BYTES) return json({ ok: false, error: 'too_large' }, 413);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return json({ ok: false, error: 'invalid_request' }, 400);

    const ua = req.headers.get('user-agent') || '';
    const honeypot = typeof body.website_hp === 'string' ? body.website_hp.trim() : '';
    // Bots (honeypot filled or bot UA): same success a human sees,
    // nothing saved, no hint about why.
    if (honeypot !== '' || BOT_RE.test(ua)) return json({ ok: true, download: FREE_PACK_PATH }, 200);

    // Rate-limit before validation so every POST counts, valid or not.
    if (limited(clientIp(req), Date.now())) return json({ ok: false, error: 'rate_limited' }, 429);

    const email = normalizeEmail(body.email);
    if (!isValidSubscribeEmail(email)) return json({ ok: false, error: 'invalid_email' }, 400);
    const source = normalizeSource(body.source);

    const sb = getSupabase();
    if (!sb) {
      console.error('[subscribe] Supabase client unavailable (env missing); subscription dropped');
      return json({ ok: false, error: 'unavailable' }, 500);
    }
    const { data, error } = await sb.rpc('subscribe_email', { p_email: email, p_source: source });
    if (error) {
      console.error('[subscribe] subscribe_email failed:', error.code, error.message);
      return json({ ok: false, error: 'unavailable' }, 500);
    }
    if (data !== true) {
      // RPC refused (its own flood guard): generic, no detail leaked.
      return json({ ok: false, error: 'rate_limited' }, 429);
    }
    return json({ ok: true, download: FREE_PACK_PATH }, 200);
  } catch (err) {
    console.error('[subscribe] unexpected error:', err);
    return json({ ok: false, error: 'unavailable' }, 500);
  }
}
