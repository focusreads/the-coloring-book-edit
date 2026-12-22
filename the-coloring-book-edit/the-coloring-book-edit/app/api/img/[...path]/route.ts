import { getSupabase } from '@/lib/supabase';
// Route A (2026-12-21 preview): staged artwork answers from the
// bundled media index with a redirect to its repo-static file,
// before any database read — old /api/img references (cached HTML,
// stored values) keep working during a Supabase restriction window.
import mediaIndex from '@/lib/snapshot/media-index.json';
import { resolveProxyPath } from '@/lib/media-rewrite.mjs';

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
const SETTING_KEYS = ['capybaraProducts', 'hoodies', 'supplies', 'wildwayAds'];
// Security audit M-2 (2026-12-18): image/svg+xml is deliberately NOT
// served from stored values. An SVG can carry script; decoding a
// DB-stored SVG and serving it from this origin would let an
// uploaded SVG execute in the site origin when opened directly.
// Post-Storage-migration no live page references /api/img, and the
// SVG-wrapper book covers are served as their embedded raster
// (image/jpeg) below, so dropping SVG decode breaks nothing live.
// Raster responses also carry a CSP sandbox header as defense in
// depth. Static /images/*.svg assets are separate same-origin
// files shipped in the repo, not DB-stored uploads.
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

function serve(value: string, origin: string, reqPath = ''): Response {
  const v = (value || '').trim();
  if (!v) return new Response('Not found', { status: 404 });
  // Own-proxy values stored by earlier admin saves (2026-12-12): a
  // stored /api/img/... path or full own-site proxy URL must never
  // redirect to itself (302 loop broke 7 article images). Media refs
  // and article refs are resolved by the caller before serve() runs;
  // any own-proxy value that still reaches here is a true
  // self-reference or carries no artwork, so answer a non-cached 404
  // until the artwork is re-uploaded through the admin upload field.
  const ownProxy = v.match(/^(?:https?:\/\/[^/]+)?(\/api\/img\/.+)$/i);
  if (ownProxy) {
    return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  if (v.startsWith('https://') || v.startsWith('/')) {
    const target = v.startsWith('/') ? new URL(v, origin) : new URL(v);
    if (reqPath && target.pathname === reqPath) {
      return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    return Response.redirect(target, 302);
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
      'Content-Security-Policy': 'sandbox',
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

// Improvement 05 mobile correction (2026-12-13): book covers stored as
// article references need two database lookups per request; under
// free-tier pressure that intermittently 503s, and mobile (uncached
// optimizer widths) showed the placeholder while desktop (cached
// width) worked. Cache each successfully served slug image in memory
// for 5 minutes and serve the stale copy when the database errors,
// mirroring the setting-image cache below. 404/503 are never cached.
const slugImageCache = new Map<string, { at: number; bytes: Uint8Array<ArrayBuffer>; mime: string }>();
const SLUG_IMAGE_TTL_MS = 5 * 60 * 1000;
function slugImageResponse(entry: { bytes: Uint8Array<ArrayBuffer>; mime: string }): Response {
  return new Response(entry.bytes, {
    headers: {
      'Content-Type': entry.mime,
      'Content-Length': String(entry.bytes.length),
      'Cache-Control': 'public, max-age=604800, s-maxage=604800, stale-while-revalidate=2592000',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
    },
  });
}
async function serveSlugCached(key: string, value: string, origin: string, reqPath = ''): Promise<Response> {
  const res = serve(value, origin, reqPath);
  if (res.status === 200) {
    const mime = res.headers.get('Content-Type') || '';
    if (IMAGE_TYPES.includes(mime)) {
      const bytes = new Uint8Array(await res.arrayBuffer());
      slugImageCache.set(key, { at: Date.now(), bytes, mime });
      return slugImageResponse({ bytes, mime });
    }
  }
  return res;
}
function staleSlugImage(key: string): Response | null {
  const hit = slugImageCache.get(key);
  return hit ? slugImageResponse(hit) : null;
}

// Capybara product artwork lives in multi-MB site_settings JSON rows
// (base64 artwork). Re-reading those rows from Supabase on EVERY image
// request made the next/image optimizer time out under free-tier
// pressure, 404ing product images on /capybara (2026-12-13). Cache the
// merged settings items per readKeys set for 5 minutes (in-flight
// deduped so a burst of optimizer requests shares one cold fetch), and
// cache each decoded setting image the same way. On a DB error the
// stale settings copy is served when present; 404/503 responses are
// never cached, and the published-status check still runs against the
// (possibly cached) settings map before any cached image is served.
const SETTINGS_TTL_MS = 5 * 60 * 1000;
const settingsCache = new Map<string, { at: number; byId: Map<string, Record<string, unknown>> }>();
const settingsInflight = new Map<string, Promise<Map<string, Record<string, unknown>> | null>>();
const settingImageCache = new Map<string, { at: number; bytes: Uint8Array<ArrayBuffer>; mime: string }>();

async function fetchSettingsById(
  sb: NonNullable<ReturnType<typeof getSupabase>>,
  readKeys: string[],
): Promise<Map<string, Record<string, unknown>> | null> {
  const cacheKey = readKeys.join(',');
  const hit = settingsCache.get(cacheKey);
  if (hit && Date.now() - hit.at < SETTINGS_TTL_MS) return hit.byId;
  const inflight = settingsInflight.get(cacheKey);
  if (inflight) return inflight;
  const run = (async () => {
    const { data: rows, error } = await withRetry(() => sb.from('site_settings').select('value')
      .in('key', readKeys).eq('is_secret', false));
    if (error) return hit?.byId ?? null; // stale beats 503; null = caller 503s
    if (!rows?.length) return new Map<string, Record<string, unknown>>();
    const byId = new Map<string, Record<string, unknown>>();
    for (const row of rows as Record<string, unknown>[]) {
      if (!Array.isArray(row.value)) continue;
      for (const x of row.value as Record<string, unknown>[]) {
        if (x && x.id != null) byId.set(String(x.id).trim(), x);
      }
    }
    settingsCache.set(cacheKey, { at: Date.now(), byId });
    return byId;
  })();
  settingsInflight.set(cacheKey, run);
  try { return await run; } finally { settingsInflight.delete(cacheKey); }
}

function cachedSettingImage(imgKey: string): Response | null {
  const hit = settingImageCache.get(imgKey);
  if (!hit) return null;
  if (Date.now() - hit.at >= SETTINGS_TTL_MS) { settingImageCache.delete(imgKey); return null; }
  return new Response(hit.bytes, {
    headers: {
      'Content-Type': hit.mime,
      'Content-Length': String(hit.bytes.length),
      'Cache-Control': 'public, max-age=604800, s-maxage=604800, stale-while-revalidate=2592000',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox',
    },
  });
}

// Media Library rows are immutable (a re-upload gets a new id), so
// their artwork strings and decoded bytes can be cached in memory
// for hours. Without this, every /api/img/media request re-read the
// full base64 row from the free-tier database — the main cause of
// slow /capybara image loads and egress burn (2026-12-14).
const MEDIA_TTL_MS = 6 * 60 * 60 * 1000;
const MEDIA_CACHE_MAX = 300;
const mediaStringCache = new Map<string, { at: number; value: string }>();
const mediaBytesCache = new Map<string, { at: number; bytes: Uint8Array<ArrayBuffer>; mime: string }>();
function trimCache<V>(cache: Map<string, V>) {
  while (cache.size > MEDIA_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}
async function fetchMediaString(
  sb: NonNullable<ReturnType<typeof getSupabase>>,
  id: string,
): Promise<string | Response> {
  const hit = mediaStringCache.get(id);
  if (hit && Date.now() - hit.at < MEDIA_TTL_MS) return hit.value;
  const { data: media, error: mediaError } = await withRetry(() => sb.from('media_files').select('url').eq('id', id).maybeSingle());
  if (mediaError) return hit ? hit.value : dbError();
  if (!media) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const value = String((media as Record<string, unknown>).url || '');
  mediaStringCache.set(id, { at: Date.now(), value });
  trimCache(mediaStringCache);
  return value;
}

// Stored Media Library reference (relative or absolute own-proxy
// URL): resolve to the media row's real artwork value. Returns the
// resolved string, or a Response (503 on DB failure, 404 no-store
// when the media row is gone) the caller should return as-is.
async function resolveMediaRef(
  sb: NonNullable<ReturnType<typeof getSupabase>>,
  stored: string,
): Promise<string | Response> {
  const mediaRef = stored.match(/\/api\/img\/media\/([0-9a-f-]{36})/i);
  if (!mediaRef) return stored;
  return fetchMediaString(sb, mediaRef[1]);
}

// Own-proxy article reference stored as another row's artwork value
// (7 books store /api/img/article/<slug> as cover_url, 2026-12-13):
// the artwork lives on that article, so serve the article's featured
// image with the same lookup/retries as the article branch. Returns
// null when the article or its image is missing (caller falls back);
// DB failure returns the 503 Response. A stored value pointing back
// at the same article is a true self-reference: serve() 404s it.
async function fetchArticleImage(
  sb: NonNullable<ReturnType<typeof getSupabase>>,
  slug: string,
): Promise<string | Response | null> {
  const { data, error } = await withRetry(() => sb.from('articles').select('featured_image_url')
    .eq('slug', slug).eq('status', 'published').maybeSingle(), 2);
  if (error) return dbError();
  const img = String((data as Record<string, unknown> | null)?.featured_image_url || '');
  if (!img) return null;
  return resolveMediaRef(sb, img);
}

// Parse an own-proxy article reference (/api/img/article/<slug> or an
// absolute own-site URL ending in it). Returns the slug or null.
function articleRefSlug(stored: string): string | null {
  const ownProxy = stored.match(/^(?:https?:\/\/[^/]+)?(\/api\/img\/.+)$/i);
  if (!ownProxy) return null;
  const m = ownProxy[1].match(/^\/api\/img\/article\/([a-z0-9][a-z0-9-]{0,200})$/i);
  return m ? m[1].toLowerCase() : null;
}

// Serve via serve(); on a successful decoded image (200), keep the
// bytes+mime for repeat optimizer fetches. Redirects/404s pass through
// uncached.
async function serveSettingImage(value: string, origin: string, imgKey: string): Promise<Response> {
  const res = serve(value, origin);
  if (res.status === 200) {
    const mime = res.headers.get('Content-Type') || '';
    const bytes = new Uint8Array(await res.clone().arrayBuffer());
    if (bytes.length && mime) settingImageCache.set(imgKey, { at: Date.now(), bytes, mime });
  }
  return res;
}

export async function GET(req: Request, { params }: { params: { path: string[] } }) {
  const staticPath = resolveProxyPath(params.path || [], mediaIndex);
  if (staticPath) return Response.redirect(new URL(staticPath, new URL(req.url).origin), 302);
  const sb = getSupabase();
  if (!sb) return dbError();
  const [kind, a, b] = params.path || [];
  try {
    if ((kind === 'article' || kind === 'review' || kind === 'book') && a && SLUG.test(a) && !b) {
      const imgKey = `${kind}/${a}`;
      const fresh = slugImageCache.get(imgKey);
      if (fresh && Date.now() - fresh.at < SLUG_IMAGE_TTL_MS) return slugImageResponse(fresh);
      const table = kind === 'article' ? 'articles' : kind === 'review' ? 'book_reviews' : 'books';
      const column = kind === 'book' ? 'cover_url' : 'featured_image_url';
      const { data, error } = await withRetry(() => sb.from(table).select(column)
        .eq('slug', a).eq('status', 'published').maybeSingle());
      if (error) return staleSlugImage(imgKey) || dbError();
      if (!data) return new Response('Not found', { status: 404 });
      const stored = String((data as Record<string, unknown>)[column] || '');
      const origin = new URL(req.url).origin;
      const reqPath = new URL(req.url).pathname;
      // Stored Media Library reference: resolve to the real artwork
      // instead of redirecting.
      const resolved = await resolveMediaRef(sb, stored);
      if (resolved instanceof Response) return staleSlugImage(imgKey) || resolved;
      if (resolved !== stored) return serveSlugCached(imgKey, resolved, origin, reqPath);
      // Book covers stored as own-proxy article references: serve
      // that article's featured image. True self-references (a book
      // ref pointing at itself) still fall through to serve()'s
      // anti-loop 404.
      if (kind === 'book') {
        // Book self-reference (stored cover points at /api/img/book/<this
        // slug>, written by an admin save workaround 2026-12-13): the
        // artwork lives on the book's blog article. Resolve it by the
        // same slug/title token match the setting branch uses, instead
        // of serve()'s anti-loop 404.
        const selfRef = stored.match(/\/api\/img\/book\/([a-z0-9][a-z0-9-]{0,200})/i);
        if (selfRef && selfRef[1].toLowerCase() === a) {
          // Improvement 07 F1 (2026-12-13): Postcards + Country Gardens
          // covers are served as native JPEG bytes (byte-identical to
          // the JPEG embedded base64 in their SVG wrappers, which remain
          // in the repo untouched). The repo tooling cannot store new
          // binary files, so the route extracts the embedded JPEG from
          // the same-origin SVG asset and serves it as image/jpeg via
          // the tested serve() data-URL path. Checked before the
          // article match so these two books always serve the raster.
          const NATIVE_COVER: Record<string, string> = {
            'enchanted-forest-postcards-20-postcards': '/images/enchanted-forest-postcards-cover-small.svg',
            'creative-haven-country-gardens-coloring-book': '/images/country-gardens-cover-small.svg',
            'secret-garden-10th-anniversary-special-edition': '/images/secret-garden-original.svg',
          };
          if (NATIVE_COVER[a]) {
            try {
              const svgRes = await fetch(`${origin}${NATIVE_COVER[a]}`);
              if (svgRes.ok) {
                const svgText = await svgRes.text();
                const m = svgText.match(/data:image\/(jpeg|webp|png);base64,([A-Za-z0-9+/=]+)/);
                if (m) return serveSlugCached(imgKey, `data:image/${m[1]};base64,${m[2]}`, origin, reqPath);
              }
            } catch { /* fall through to article match below */ }
          }
          const { data: arts, error: artsError } = await withRetry(() => sb.from('articles').select('slug,title')
            .eq('status', 'published'));
          if (artsError) return staleSlugImage(imgKey) || dbError();
          const want = new Set(a.split('-').filter((w) => w.length > 2));
          let bestSlug = '';
          let bestScore = 0;
          for (const art of (arts || []) as Record<string, unknown>[]) {
            const have = new Set(`${String(art.slug || '')} ${String(art.title || '')}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
            let score = 0;
            want.forEach((w) => { if (have.has(w)) score += 1; });
            if (score >= 2 && score > bestScore) { bestScore = score; bestSlug = String(art.slug || ''); }
          }
          if (bestSlug) {
            const art = await fetchArticleImage(sb, bestSlug);
            if (art instanceof Response) return staleSlugImage(imgKey) || art;
            if (art) {
              const artRes = await serveSlugCached(imgKey, art, origin, reqPath);
              if (artRes.status === 200) return artRes;
              // Matched article's image is itself unresolvable
              // (Secret Garden, 2026-12-14): fall through to the
              // local original cover below instead of 404ing.
            }
          }
          // Books whose original cover artwork is a locally hosted file
          // (no matching article): serve that original file.
          const LOCAL_COVER: Record<string, string> = {
            'secret-garden-10th-anniversary-special-edition': '/images/secret-garden-original.svg',
            'enchanted-forest-10th-anniversary-limited-special-edition': '/images/enchanted-forest-cover-small.svg',
            'enchanted-forest-postcards-20-postcards': '/images/enchanted-forest-postcards-cover-small.svg',
          };
          if (LOCAL_COVER[a]) return serve(LOCAL_COVER[a], origin, reqPath);
          return staleSlugImage(imgKey) || new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
        }
        const artSlug = articleRefSlug(stored);
        if (artSlug) {
          const art = await fetchArticleImage(sb, artSlug);
          if (art instanceof Response) return staleSlugImage(imgKey) || art;
          if (art) return serveSlugCached(imgKey, art, origin, reqPath);
          return staleSlugImage(imgKey) || new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
        }
      }
      const primary = await serveSlugCached(imgKey, stored, origin, reqPath);
      if (primary.status !== 404 || kind !== 'article') return primary;
      // Article featured image unresolvable (broken/self reference,
      // found 2026-12-14 on 6 book articles): fall back to the
      // matching book's cover artwork by slug/title token match, the
      // same matching the book self-reference branch uses, so book
      // articles never render a broken image.
      const { data: bookRows, error: booksError } = await withRetry(() => sb.from('books').select('slug,title,cover_url')
        .eq('status', 'published'));
      if (booksError) return staleSlugImage(imgKey) || primary;
      const want = new Set(a.split('-').filter((w) => w.length > 2));
      let bestCover = '';
      let bestScore = 0;
      for (const bk of (bookRows || []) as Record<string, unknown>[]) {
        const have = new Set(`${String(bk.slug || '')} ${String(bk.title || '')}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
        let score = 0;
        want.forEach((w) => { if (have.has(w)) score += 1; });
        if (score >= 2 && score > bestScore) { bestScore = score; bestCover = String(bk.cover_url || ''); }
      }
      if (bestCover) {
        const coverResolved = await resolveMediaRef(sb, bestCover);
        if (coverResolved instanceof Response) return staleSlugImage(imgKey) || coverResolved;
        const coverArtSlug = articleRefSlug(coverResolved);
        if (coverArtSlug && coverArtSlug !== a) {
          const art = await fetchArticleImage(sb, coverArtSlug);
          if (art instanceof Response) return staleSlugImage(imgKey) || art;
          if (art) return serveSlugCached(imgKey, art, origin, reqPath);
        } else if (!coverArtSlug) {
          // Book cover stored as its own /api/img/book/<slug>
          // self-reference: the book branch resolves those (native
          // JPEG / local artwork), so fetch that endpoint's bytes.
          const bookSelfRef = coverResolved.match(/\/api\/img\/book\/([a-z0-9][a-z0-9-]{0,200})/i);
          if (bookSelfRef) {
            try {
              const bookRes = await fetch(`${origin}/api/img/book/${bookSelfRef[1].toLowerCase()}`);
              if (bookRes.ok) {
                const mime = bookRes.headers.get('Content-Type') || '';
                if (IMAGE_TYPES.includes(mime)) {
                  const bytes = new Uint8Array(await bookRes.arrayBuffer());
                  slugImageCache.set(imgKey, { at: Date.now(), bytes, mime });
                  return slugImageResponse({ bytes, mime });
                }
              }
            } catch { /* fall through to primary 404 below */ }
          } else {
            return serveSlugCached(imgKey, coverResolved, origin, reqPath);
          }
        }
      }
      return staleSlugImage(imgKey) || primary;
    }
    if (kind === 'media' && a && /^[0-9a-f-]{36}$/i.test(a) && !b) {
      const cached = mediaBytesCache.get(a);
      if (cached && Date.now() - cached.at < MEDIA_TTL_MS) return slugImageResponse(cached);
      const value = await fetchMediaString(sb, a);
      if (value instanceof Response) return cached ? slugImageResponse(cached) : value;
      const res = serve(value, new URL(req.url).origin);
      if (res.status === 200) {
        const mime = res.headers.get('Content-Type') || '';
        if (IMAGE_TYPES.includes(mime)) {
          const bytes = new Uint8Array(await res.arrayBuffer());
          mediaBytesCache.set(a, { at: Date.now(), bytes, mime });
          trimCache(mediaBytesCache);
          return slugImageResponse({ bytes, mime });
        }
      }
      return res;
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
      const byId = await fetchSettingsById(sb, readKeys);
      if (!byId) return dbError();
      if (!byId.size) return new Response('Not found', { status: 404 });
      const item = byId.get(b);
      if (!item || !(item.status == null || String(item.status).trim().toLowerCase() === 'published'))
        return new Response('Not found', { status: 404 });
      const imgKey = `setting/${a}/${b}`;
      const cachedImg = cachedSettingImage(imgKey);
      if (cachedImg) return cachedImg;
      const stored = String(item.imageUrl || '');
      // Self-referential proxy paths (stored by an earlier admin save)
      // carry no artwork. Fall back to the matching blog article's
      // featured image, which holds the same original artwork.
      if (stored && !stored.startsWith('/api/img/')) {
        const res = await serveSettingImage(stored, new URL(req.url).origin, imgKey);
        if (res.status !== 404) return res;
        // Stored artwork undecodable: fall through to article fallback.
      }
      // Stored own-proxy article reference: serve that article's
      // featured image directly, before the knownArticle map.
      const artSlug = articleRefSlug(stored);
      if (artSlug) {
        const art = await fetchArticleImage(sb, artSlug);
        if (art instanceof Response) return art;
        if (art) return serveSettingImage(art, new URL(req.url).origin, imgKey);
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
        // Retried like every other lookup: a transient DB hiccup must
        // answer 503 (never cached), not a permanent-looking 404.
        const art = await fetchArticleImage(sb, known);
        if (art instanceof Response) return art;
        if (art) return serveSettingImage(art, new URL(req.url).origin, imgKey);
      }
      const stop = new Set(['capybara', 'cozy', 'gift', 'gifts', 'with', 'for', 'the', 'and', 'inch', 'women', 'men']);
      const tokens = (t: string) => new Set(t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !stop.has(w)));
      const want = tokens(String(item.title || ''));
      // Light first pass (slug+title only): pulling every article's
      // base64 image at once times out on the free database.
      const { data: arts, error: artsError } = await withRetry(() => sb.from('articles').select('slug,title')
        .eq('status', 'published'), 2);
      if (artsError) return dbError();
      let bestSlug = '';
      let bestScore = 0;
      for (const art of (arts || []) as Record<string, unknown>[]) {
        const have = tokens(`${String(art.slug || '')} ${String(art.title || '')}`);
        let score = 0;
        want.forEach((w) => { if (have.has(w)) score += 1; });
        if (score >= 2 && score > bestScore) { bestScore = score; bestSlug = String(art.slug || ''); }
      }
      if (bestSlug) {
        const art = await fetchArticleImage(sb, bestSlug);
        if (art instanceof Response) return art;
        if (art) return serveSettingImage(art, new URL(req.url).origin, imgKey);
      }
      return new Response('Not found', { status: 404 });
    }
  } catch {
    return dbError();
  }
  return new Response('Not found', { status: 404 });
}
