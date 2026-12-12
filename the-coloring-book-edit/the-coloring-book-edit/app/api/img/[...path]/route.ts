import { getSupabase } from '@/lib/supabase';

/**
 * Artwork proxy (perf fix 2026-12-12).
 * Admin-uploaded artwork is stored as base64 data URLs in Supabase.
 * Embedding those in every page made HTML multi-MB and bulk queries hit
 * statement timeouts (10-36 s loads). Pages now reference these URLs;
 * the route decodes one image server-side and serves it as binary with
 * long CDN caching, so visitors download each image once, in parallel,
 * only when it is actually on the page.
 *   /api/img/article/<slug>          published article featured image
 *   /api/img/review/<slug>           published review featured image
 *   /api/img/book/<slug>             published book cover
 *   /api/img/setting/<key>/<itemId>  capybaraProducts artwork
 *     (pre-migration ids also resolve from legacy hoodies/supplies rows)
 * Only published rows / whitelisted setting keys are served. Stored
 * https URLs redirect; data URLs are decoded. Nothing else is exposed.
 */
export const runtime = 'nodejs';

const SLUG = /^[a-z0-9][a-z0-9-]{0,200}$/;
const ITEM_ID = /^[A-Za-z0-9_-]{1,80}$/;
const SETTING_KEYS = ['capybaraProducts', 'hoodies', 'supplies'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml', 'image/avif'];

function serve(value: string, origin: string): Response {
  const v = (value || '').trim();
  if (!v) return new Response('Not found', { status: 404 });
  if (v.startsWith('https://') || v.startsWith('/')) {
    return Response.redirect(v.startsWith('/') ? new URL(v, origin) : v, 302);
  }
  // Lenient artwork parse (2026-12-12): stored artwork arrives in
  // several shapes — data URLs with extra parameters, base64url
  // characters, image/jpg mime, or raw base64 without a prefix. The
  // strict parse 404'd real product images (mugs/plush), so accept
  // every image shape and sniff the type from magic bytes when the
  // declared mime is missing or nonstandard.
  let mime = '';
  let payload = '';
  const comma = v.indexOf(',');
  if (v.startsWith('data:') && comma > 5) {
    mime = v.slice(5, comma).split(';')[0].trim().toLowerCase();
    payload = v.slice(comma + 1);
  } else if (/^[A-Za-z0-9+/=\s_-]{100,}$/.test(v)) {
    payload = v;
  } else {
    return new Response('Not found', { status: 404 });
  }
  if (mime === 'image/jpg') mime = 'image/jpeg';
  const b64 = payload.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/=]+$/.test(b64)) return new Response('Not found', { status: 404 });
  const bytes = Buffer.from(b64, 'base64');
  if (!bytes.length) return new Response('Not found', { status: 404 });
  if (!IMAGE_TYPES.includes(mime)) {
    if (bytes[0] === 0xff && bytes[1] === 0xd8) mime = 'image/jpeg';
    else if (bytes[0] === 0x89 && bytes[1] === 0x50) mime = 'image/png';
    else if (bytes.subarray(0, 4).toString('ascii') === 'RIFF') mime = 'image/webp';
    else if (bytes.subarray(0, 3).toString('ascii') === 'GIF') mime = 'image/gif';
    else return new Response('Not found', { status: 404 });
  }
  return new Response(bytes, {
    headers: {
      'Content-Type': mime,
      'Content-Length': String(bytes.length),
      // Artwork for a slug/id changes rarely; CDN + browser cache it,
      // revalidating in the background after a day.
      'Cache-Control': 'public, max-age=604800, s-maxage=604800, stale-while-revalidate=2592000',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

// The free-tier database occasionally times out under memory pressure;
// a transient failure must not become a cached 404 for real artwork.
// Retry the lookup a few times, and answer 503 (never cached) instead
// of 404 when the database itself failed.
async function withRetry<T>(run: () => PromiseLike<T>, attempts = 3): Promise<T> {
  let last: T | undefined;
  for (let i = 0; i < attempts; i++) {
    last = await run();
    const err = (last as { error?: unknown })?.error;
    if (!err) return last;
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, 400 * (i + 1)));
  }
  return last as T;
}
const dbError = () => new Response('Image temporarily unavailable', {
  status: 503, headers: { 'Cache-Control': 'no-store' },
});

export async function GET(req: Request, { params }: { params: { path: string[] } }) {
  const sb = getSupabase();
  if (!sb) return dbError();
  const [kind, a, b] = params.path || [];
  try {
    if ((kind === 'article' || kind === 'review' || kind === 'book') && a && SLUG.test(a) && !b) {
      const table = kind === 'article' ? 'articles' : kind === 'review' ? 'book_reviews' : 'books';
      const column = kind === 'book' ? 'cover_url' : 'featured_image_url';
      const { data, error } = await withRetry(() => sb.from(table).select(column)
        .eq('slug', a).eq('status', 'published').maybeSingle());
      if (error) return dbError();
      if (!data) return new Response('Not found', { status: 404 });
      return serve(String((data as Record<string, unknown>)[column] || ''), new URL(req.url).origin);
    }
    if (kind === 'media' && a && /^[0-9a-f-]{36}$/i.test(a) && !b) {
      const { data, error } = await withRetry(() => sb.from('media_files').select('url').eq('id', a).maybeSingle());
      if (error) return dbError();
      if (!data) return new Response('Not found', { status: 404 });
      return serve(String((data as Record<string, unknown>).url || ''), new URL(req.url).origin);
    }
    if (kind === 'setting' && a && SETTING_KEYS.includes(a) && b && ITEM_ID.test(b)) {
      // Duplicate settings rows can exist for a key; merge every row's
      // items by id (later rows win) instead of trusting one row —
      // a single-row read missed newer supplies items (2026-12-12).
      // Capybara artwork stored before the 2026-12-12 section-removal
      // migration still lives under the legacy hoodies/supplies keys;
      // merge those rows so proxified capybaraProducts URLs resolve
      // until the first admin save persists the new key.
      const readKeys = a === 'capybaraProducts' ? ['capybaraProducts', 'hoodies', 'supplies'] : [a];
      const { data: rows, error } = await withRetry(() => sb.from('site_settings').select('value')
        .in('key', readKeys).eq('is_secret', false));
      if (error) return dbError();
      if (!rows?.length) return new Response('Not found', { status: 404 });
      const byId = new Map<string, Record<string, unknown>>();
      for (const row of rows as Record<string, unknown>[]) {
        if (!Array.isArray(row.value)) continue;
        for (const x of row.value as Record<string, unknown>[]) {
          if (x && x.id != null) byId.set(String(x.id).trim(), x);
        }
      }
      const item = byId.get(b);
      if (!item || !(item.status == null || String(item.status).trim().toLowerCase() === 'published'))
        return new Response('Not found', { status: 404 });
      const stored = String(item.imageUrl || '');
      // Self-referential proxy paths (stored by an earlier admin save)
      // carry no artwork. Fall back to the matching blog article's
      // featured image, which holds the same original artwork.
      if (stored && !stored.startsWith('/api/img/')) {
        const res = serve(stored, new URL(req.url).origin);
        if (res.status !== 404) return res;
        // Stored artwork undecodable: fall through to article fallback.
      }
      // Known artwork-loss items (2026-12-12): direct article mapping.
      const knownArticle: Record<string, string> = {
        m7y61unmxkeunpm: 'capybara-ceramic-mug-with-lid-cozy-gift',
        aaw80aimxkf1dkh: 'dont-worry-be-capy-mug-retro-capybara-gift',
        ty6bpcxmxkf28e3: 'capybara-bubble-tea-mug-kawaii-gift',
        '09z9fplmxkf4nk9': 'capybara-hi-coffee-mug-sketch-gift',
        '2l4ssigmxkezwjm': 'capybara-gift-set-mug-socks-keychain-gift-box',
        gnmj7w4mxkf3p3u: 'positive-crochet-capybara-encouragement-desk-gift',
      };
      const known = knownArticle[b];
      if (known) {
        const { data: one } = await sb.from('articles').select('featured_image_url')
          .eq('slug', known).eq('status', 'published').maybeSingle();
        const img = String((one as Record<string, unknown> | null)?.featured_image_url || '');
        if (img) return serve(img, new URL(req.url).origin);
      }
      const stop = new Set(['capybara', 'cozy', 'gift', 'gifts', 'with', 'for', 'the', 'and', 'inch', 'women', 'men']);
      const tokens = (t: string) => new Set(t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !stop.has(w)));
      const want = tokens(String(item.title || ''));
      // Light first pass (slug+title only): pulling every article's
      // base64 image at once times out on the free database.
      const { data: arts } = await sb.from('articles').select('slug,title')
        .eq('status', 'published');
      let bestSlug = '';
      let bestScore = 0;
      for (const art of (arts || []) as Record<string, unknown>[]) {
        const have = tokens(`${String(art.slug || '')} ${String(art.title || '')}`);
        let score = 0;
        want.forEach((w) => { if (have.has(w)) score += 1; });
        if (score >= 2 && score > bestScore) { bestScore = score; bestSlug = String(art.slug || ''); }
      }
      if (bestSlug) {
        const { data: one } = await sb.from('articles').select('featured_image_url')
          .eq('slug', bestSlug).eq('status', 'published').maybeSingle();
        const img = String((one as Record<string, unknown> | null)?.featured_image_url || '');
        if (img) return serve(img, new URL(req.url).origin);
      }
      return new Response('Not found', { status: 404 });
    }
  } catch {
    return dbError();
  }
  return new Response('Not found', { status: 404 });
}
