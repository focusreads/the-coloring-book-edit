import { createHash } from 'crypto';
import { getSupabase } from '@/lib/supabase';

/**
 * Analytics event intake (click-tracking reliability fix, 2026-12-14;
 * abuse hardening, 2026-12-18 — security audit M-1; failure
 * visibility, 2026-12-19 — RPC errors now log + 500 instead of a
 * silent 204, after a broken SQL regex stopped recording unseen).
 *
 * Why this exists: click events used to be sent from the browser
 * straight to the Supabase RPC with a fire-and-forget fetch. Clicks
 * were silently lost when the database was distressed, when a
 * privacy tool blocked the cross-origin Supabase call, or when the
 * tab closed first — so the admin's Amazon-click count understated
 * Amazon's own click count. The browser now sends events to this
 * same-origin endpoint with navigator.sendBeacon (survives tab
 * close, rarely blocked), and the insert runs server-side through
 * the same validated insert_event RPC (source derived server-side
 * from the referrer host; direct table inserts stay closed by RLS).
 *
 * Abuse hardening (2026-12-18): the endpoint used to accept any
 * unauthenticated POST, so an outsider could inflate admin click
 * counts and grow the analytics table. Now:
 *  - Origin/Referer must be same-site (403 otherwise). Same-origin
 *    sendBeacon/fetch POSTs always carry Origin in modern browsers.
 *  - Per-IP rate limit (60/min) and per IP+visitor click limit
 *    (20/min), plus a 5-second identical-event dedupe (429 on limit).
 *  - Visitor/session IDs must be real UUIDs; anything else is
 *    replaced by a server-derived ID (hash of IP+UA+UTC day), so
 *    rotating forged IDs from one IP still hits the IP caps.
 *  - Strict payload validation: 2 KB cap, known event types only,
 *    path charset allowlist, label control characters stripped,
 *    referrer host must be a plain hostname.
 *  - Bot user agents are dropped silently (204, never recorded).
 * Accepted events still answer 204 — analytics must never break a
 * page. The insert_event RPC repeats the dedupe/caps server-side
 * (see supabase migration click-risk-fix-2026-12-18), so limits
 * hold across server instances too.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TYPES = new Set(['pageview', 'amazon_click']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH_RE = /^\/[A-Za-z0-9\-/_%.]{0,299}$/;
const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const BOT_RE = /(bot|crawl|spider|slurp|bingpreview|facebookexternalhit|headless|python-requests|curl\/|wget\/)/i;
const SITE_HOSTS = new Set(['the-coloring-book-edit.vercel.app']);
const MAX_BODY_BYTES = 2048;

const clean = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.slice(0, max) : '';

function clientIp(req: Request): string {
  const real = req.headers.get('x-real-ip');
  if (real) return real.trim();
  const xff = req.headers.get('x-forwarded-for') || '';
  return (xff.split(',')[0] || '').trim() || 'unknown';
}

function sameSite(req: Request): boolean {
  const reqHost = (req.headers.get('host') || '').toLowerCase();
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
  return false; // no Origin and no Referer: not a browser beacon
}

function serverVisitorId(ip: string, ua: string): string {
  const day = new Date().toISOString().slice(0, 10);
  const hex = createHash('sha256').update(`${ip}|${ua}|${day}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// Per-instance abuse buckets. Cross-instance totals are bounded by
// the matching caps inside insert_event (SQL), so a burst spread
// over instances still cannot inflate counts beyond the RPC limits.
const MINUTE = 60_000;
const ipHits = new Map<string, number[]>();
const clickHits = new Map<string, number[]>();
const recentEvents = new Map<string, number>();

function prune(map: Map<string, number[]>, key: string, now: number): number[] {
  const arr = (map.get(key) || []).filter((t) => now - t < MINUTE);
  if (arr.length) map.set(key, arr); else map.delete(key);
  return arr;
}

function limited(map: Map<string, number[]>, key: string, max: number, now: number): boolean {
  const arr = prune(map, key, now);
  if (arr.length >= max) return true;
  arr.push(now);
  map.set(key, arr);
  if (map.size > 5000) { // bound memory under address churn
    for (const k of map.keys()) { prune(map, k, now); if (map.size <= 4000) break; }
  }
  return false;
}

export async function POST(req: Request) {
  try {
    if (!sameSite(req)) return new Response(null, { status: 403 });
    const len = Number(req.headers.get('content-length') || 0);
    if (len > MAX_BODY_BYTES) return new Response(null, { status: 413 });
    const ua = req.headers.get('user-agent') || '';
    if (BOT_RE.test(ua)) return new Response(null, { status: 204 });
    const body = await req.json().catch(() => null);
    if (!body || !TYPES.has(body.type)) return new Response(null, { status: 400 });
    const path = clean(body.path, 300);
    if (path && !PATH_RE.test(path)) return new Response(null, { status: 400 });
    const label = clean(body.label, 200).replace(/[\u0000-\u001f\u007f]/g, '');
    const refHostRaw = clean(body.refHost, 200).toLowerCase();
    const refHost = HOST_RE.test(refHostRaw) ? refHostRaw : '';
    const ip = clientIp(req);
    const visitor = UUID_RE.test(clean(body.visitorId, 64))
      ? clean(body.visitorId, 64)
      : serverVisitorId(ip, ua);
    const session = UUID_RE.test(clean(body.sessionId, 64)) ? clean(body.sessionId, 64) : null;
    const now = Date.now();
    if (limited(ipHits, ip, 60, now)) return new Response(null, { status: 429 });
    if (body.type === 'amazon_click' && limited(clickHits, `${ip}|${visitor}`, 20, now)) {
      return new Response(null, { status: 429 });
    }
    const dedupeKey = `${visitor}|${body.type}|${path}|${label}`;
    const last = recentEvents.get(dedupeKey) || 0;
    if (now - last < 5000) return new Response(null, { status: 204 });
    recentEvents.set(dedupeKey, now);
    if (recentEvents.size > 5000) {
      for (const [k, t] of recentEvents) { if (now - t >= 5000) recentEvents.delete(k); if (recentEvents.size <= 4000) break; }
    }
    const sb = getSupabase();
    if (!sb) {
      // Failure visibility (2026-12-19): a missing client used to
      // drop events silently. Log + 500 so it shows in Vercel logs;
      // the beacon ignores the status, so pages are unaffected.
      console.error('[track] Supabase client unavailable (env missing); event dropped');
      return new Response(null, { status: 500 });
    }
    const { error } = await sb.rpc('insert_event', {
      p_type: body.type,
      p_label: label,
      p_path: path,
      p_visitor: visitor,
      p_session: session,
      p_ref_host: refHost,
    });
    if (error) {
      // Failure visibility (2026-12-19): the RPC error used to be
      // swallowed, hiding a broken insert_event regex that stopped
      // all recording from 2026-12-18. Surface it in logs + status.
      console.error('[track] insert_event failed:', error.code, error.message);
      return new Response(null, { status: 500 });
    }
  } catch (err) {
    console.error('[track] unexpected error:', err);
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 204 });
}
