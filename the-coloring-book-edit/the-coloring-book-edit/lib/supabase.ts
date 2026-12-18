import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase client. Returns null until the owner provides real values in
 * NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY (Vercel env vars
 * or .env.local — see .env.example). No credentials are invented or
 * hardcoded. Only the public anon key is used, in the browser and on the
 * server; Row Level Security (supabase/schema.sql) is what protects data:
 * the public can read published content and insert analytics /
 * contact rows, and only an authenticated active admin can write content.
 * The service-role key and database password are never used by this app.
 */
let browserClient: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  if (typeof window === 'undefined') {
    // Perf fix 2026-12-12: previously cache:'no-store' + force-dynamic made
    // every visitor wait for ~9 MB of Supabase rows (base64 images) on every
    // page (10-36 s TTFB measured live). Server GETs now use Next's Data
    // Cache with 60 s revalidation: admin changes appear within about a
    // minute, and pages serve from CDN/ISR instead of hitting Supabase per
    // visitor. Writes (POST/PATCH/DELETE) are never cached by Next.
    //
    // Last-Good Cache (2026-12-13): the two core content segments
    // (books, articles) and site_settings use a longer 900 s Data
    // Cache window WITH TAGS. The Data Cache is shared across
    // serverless instances and survives deploys, so a cold instance
    // regenerating during a database distress window still finds
    // the last successful segment payload instead of rendering an
    // empty shelf. Admin saves invalidate the tags immediately via
    // POST /api/revalidate, so freshness does not depend on the TTL.
    // A failed revalidation leaves the stale entry in place for the
    // next attempt (verified in preview, see
    // last-good-cache-implementation-report.md). The caller's
    // AbortSignal (per-attempt timeouts in lib/data-resilience.mjs)
    // is preserved through the spread.
    const taggedFetch = (input: any, init?: any) => {
      const method = String(init?.method || 'GET').toUpperCase();
      let nextOpts: { revalidate: number; tags?: string[] } = { revalidate: 60 };
      if (method === 'GET') {
        const u = typeof input === 'string' ? input : String(input?.url || '');
        if (u.includes('/rest/v1/books')) nextOpts = { revalidate: 900, tags: ['books'] };
        else if (u.includes('/rest/v1/articles')) nextOpts = { revalidate: 900, tags: ['articles'] };
        else if (u.includes('/rest/v1/site_settings')) nextOpts = { revalidate: 300, tags: ['settings'] };
        else if (u.includes('/rest/v1/categories')) nextOpts = { revalidate: 300, tags: ['categories'] };
        else if (u.includes('/rest/v1/book_reviews')) nextOpts = { revalidate: 300, tags: ['reviews'] };
        else if (u.includes('/rest/v1/game_')) nextOpts = { revalidate: 300, tags: ['game'] };
      }
      return fetch(input, { ...init, next: nextOpts });
    };
    return createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: taggedFetch },
    });
  }
  if (!browserClient) browserClient = createClient(url, anonKey);
  return browserClient;
}

export const supabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);
