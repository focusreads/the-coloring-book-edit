import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase client. Returns null until the owner provides real values in
 * NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY (Vercel env vars
 * or .env.local — see .env.example). No credentials are invented or
 * hardcoded. Only the public anon key is used, in the browser and on the
 * server; Row Level Security (supabase/schema.sql) is what protects data:
 * the public can read published content and insert analytics / newsletter /
 * contact rows, and only an authenticated active admin can write content.
 * The service-role key and database password are never used by this app.
 */
let browserClient: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  if (typeof window === 'undefined') {
    // cache:'no-store' is essential: Next.js patches global fetch and would
    // otherwise cache Supabase GET responses from build time, so books added
    // later in the admin panel would never appear on the public site.
    return createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: (input: any, init?: any) => fetch(input, { ...init, cache: 'no-store' }) },
    });
  }
  if (!browserClient) browserClient = createClient(url, anonKey);
  return browserClient;
}

export const supabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);
