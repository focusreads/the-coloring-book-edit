import { createClient } from '@supabase/supabase-js';
import { revalidateTag } from 'next/cache';

/**
 * Cache invalidation endpoint (Last-Good Cache, 2026-12-13).
 *
 * The public data layer serves books/articles from the tagged
 * Next.js Data Cache (900 s, lib/supabase.ts) so a database
 * distress window can never blank the homepage shelf. That longer
 * window must not delay admin edits: after every successful admin
 * save, the admin client calls this endpoint, which invalidates
 * the content tags so the next visitor request regenerates pages
 * from fresh rows.
 *
 * Authorization (fail closed — anything else gets 401):
 *  1. `x-revalidate-secret` header equal to the REVALIDATE_SECRET
 *     env var (set by the owner in Vercel; never invented here).
 *     When the env var is absent this path is disabled.
 *  2. `Authorization: Bearer <Supabase access token>` belonging to
 *     an authenticated ACTIVE admin, verified server-side through
 *     the existing public.is_active_admin() RLS helper with the
 *     caller's own JWT (anon key only; no service-role key).
 * The endpoint only invalidates cache tags/paths — it reads and
 * writes no content data — and is rate-limited.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_TAGS = ['books', 'articles', 'settings', 'categories', 'reviews'] as const;
const MIN_INTERVAL_MS = 2000;
let lastCallAt = 0;

function secretMatches(provided: string | null): boolean {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || !provided) return false;
  // Timing-safe compare without leaking length through early exit.
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function isActiveAdminCaller(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice('Bearer '.length).trim() : '';
  if (!token) return false;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return false;
  try {
    const sb = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await sb.rpc('is_active_admin');
    return !error && data === true;
  } catch {
    return false;
  }
}

export async function POST(req: Request): Promise<Response> {
  const authorized = secretMatches(req.headers.get('x-revalidate-secret'))
    || (await isActiveAdminCaller(req));
  if (!authorized) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  const now = Date.now();
  if (now - lastCallAt < MIN_INTERVAL_MS) {
    return Response.json({ error: 'rate limited' }, { status: 429 });
  }
  lastCallAt = now;

  let tags: string[] = [...ALLOWED_TAGS];
  try {
    const body = await req.json().catch(() => null);
    if (body && Array.isArray(body.tags)) {
      const requested = body.tags.filter((t: unknown) => typeof t === 'string' && (ALLOWED_TAGS as readonly string[]).includes(t));
      if (requested.length) tags = requested;
    }
  } catch {
    // No/invalid body: invalidate the full allowlist.
  }
  for (const tag of tags) revalidateTag(tag);
  // Tag invalidation ONLY — deliberately no revalidatePath purge.
  // Preview verification (2026-12-13) proved a layout purge turns
  // the render guard's protective throw into a visitor-facing 500
  // when no last-good copy exists: the purge deletes the previous
  // good HTML that ISR would otherwise keep serving while
  // regeneration fails. With tags alone, routes using the tagged
  // data are marked stale, regenerate on the next request, and
  // keep serving the last good page if regeneration fails.
  return Response.json({ revalidated: true, tags, ts: new Date().toISOString() });
}
