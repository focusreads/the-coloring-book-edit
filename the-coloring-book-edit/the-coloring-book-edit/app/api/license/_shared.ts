/**
 * Commercial License API — shared route helpers (2026-12-19).
 * Patterns follow app/api/track/route.ts: same-site Origin/Referer
 * check for browser POSTs, per-IP burst limits, ipHash =
 * sha256(ip|ua|UTC day) hex slice 32. The authoritative rate caps
 * live in the backend (RPCs / test store); these are burst guards.
 *
 * The Skrill status callback is a server-to-server POST from
 * Skrill (no browser Origin/Referer) authenticated by its md5sig,
 * so same-site is intentionally NOT applied there. GET download
 * routes are authorized by the unlock code itself.
 */
import { createHash } from 'crypto';
import { NextResponse } from 'next/server';

export const SITE_HOSTS = new Set(['the-coloring-book-edit.vercel.app']);
export const MAX_BODY_BYTES = 16 * 1024;

export function clientIp(req: Request): string {
  const real = req.headers.get('x-real-ip');
  if (real) return real.trim();
  const xff = req.headers.get('x-forwarded-for') || '';
  return (xff.split(',')[0] || '').trim() || 'unknown';
}

export function computeIpHash(req: Request): string {
  const ip = clientIp(req);
  const ua = req.headers.get('user-agent') || '';
  const day = new Date().toISOString().slice(0, 10);
  return createHash('sha256').update(`${ip}|${ua}|${day}`).digest('hex').slice(0, 32);
}

export function sameSite(req: Request): boolean {
  // Compare hostnames: the Host header carries the port on
  // non-standard ports (e.g. localhost:3100 in local tests),
  // while Origin/Referer hostnames never do.
  const rawHost = (req.headers.get('host') || '').toLowerCase();
  const reqHost = rawHost.startsWith('[')
    ? rawHost.slice(1, rawHost.indexOf(']'))
    : rawHost.split(':')[0];
  const check = (value: string | null): boolean | null => {
    if (!value) return null;
    try {
      const host = new URL(value).hostname.toLowerCase();
      return host === reqHost || SITE_HOSTS.has(host);
    } catch {
      return false;
    }
  };
  const origin = check(req.headers.get('origin'));
  if (origin !== null) return origin;
  const referer = check(req.headers.get('referer'));
  if (referer !== null) return referer;
  return false;
}

export function siteUrl(req: Request): string {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/+$/, '');
  if (configured) return configured;
  try {
    return new URL(req.url).origin;
  } catch {
    return '';
  }
}

// Per-instance burst buckets (authoritative caps are in the backend).
const buckets = new Map<string, number[]>();

export function rateLimited(key: string, maxPerMinute: number): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const arr = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= maxPerMinute) {
    buckets.set(key, arr);
    return true;
  }
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      const kept = v.filter((t) => now - t < windowMs);
      if (kept.length) buckets.set(k, kept);
      else buckets.delete(k);
      if (buckets.size <= 4000) break;
    }
  }
  return false;
}

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body as Record<string, unknown>, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export function forbidden(): NextResponse {
  return json({ ok: false, error: 'forbidden' }, 403);
}

export function tooMany(): NextResponse {
  return json({ ok: false, error: 'rate_limited' }, 429);
}

export async function readJsonBody(req: Request): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY_BYTES) return null;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  return body as Record<string, unknown>;
}

export function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : '';
}
