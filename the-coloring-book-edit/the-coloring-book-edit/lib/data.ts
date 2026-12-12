import { getSupabase, supabaseConfigured } from './supabase';
import { seedDB, articles as seedArticles } from './seed';
import {
  DB, Book, Article, Category, AffiliateLink, Pin, MediaFile, Subscriber,
  Feedback, AdminUser, AnalyticsEvent,
} from './types';
import { SUPPLY_CATEGORY_SLUGS } from './supplies';

/**
 * Supabase data layer.
 *
 * Two modes, decided purely by env vars:
 *  - Supabase mode (NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY
 *    set): public pages read published rows; admin CRUD writes to the tables;
 *    analytics / newsletter / contact insert into their tables.
 *  - Local mode (env absent): categories and the real guide articles from
 *    lib/seed.ts plus localStorage, so local build/preview always works.
 *
 * Authentic content only: there is no placeholder/demo content anywhere.
 * Public pages never fall back to invented books or reviews — an empty
 * table shows an honest empty state. As a safety net, any legacy row
 * flagged is_demo (or a review slug starting with review-demo-) is filtered
 * out of public content.
 *
 * New seed articles (PENDING_SEED_ARTICLE_SLUGS): the 4 original guides are
 * already rows in Supabase, so a newly added seed article would not appear
 * publicly until imported. To avoid any SQL/manual step, public fetch
 * merges those specific seed articles when their slug is missing from the
 * published rows AND not yet marked imported. On the next admin login,
 * ensureSeedContent() inserts any missing seed articles into Supabase
 * (never overwriting existing rows) and records the imported slugs in
 * site_settings ('seedArticlesImported'). From then on the database alone
 * governs those articles, so admin edits, unpublish and delete are fully
 * respected and nothing resurrects. When adding future seed articles, add
 * their slugs to PENDING_SEED_ARTICLE_SLUGS.
 */
export const PENDING_SEED_ARTICLE_SLUGS = [
  'wildflower-t-shirts-for-garden-lovers',
  'cozy-book-lover-t-shirts',
  'cozy-cat-lover-t-shirts',
];
const SEED_IMPORTED_KEY = 'seedArticlesImported';

/**
 * Versioned seed-content update (2026-12-11 keyword/FAQ refresh).
 * The 7 seed articles may already be Supabase rows. Their refreshed seed
 * content (researched search phrases + FAQ sections) must reach public
 * pages with no SQL, but must never overwrite owner admin edits.
 * Safety rule: a database article is refreshed ONLY when its stored
 * content still hashes exactly to the previous seed version below —
 * proof it was never edited in admin. Any edited article is left
 * completely untouched (public merge skips it; ensureSeedContent skips
 * its row). Only the content column is updated; title/SEO/pin fields
 * the owner may have edited are never overwritten.
 */
export const SEED_CONTENT_VERSION = '2026-12-11-keywords-faq';
const PREVIOUS_SEED_CONTENT_HASH: Record<string, string> = {
  'how-to-choose-an-adult-coloring-book': 'fe8e3d99',
  'what-makes-a-good-floral-coloring-book': '5d12568a',
  'colored-pencils-vs-markers': '44560bc2',
  'how-to-start-coloring-as-a-beginner': 'd34d73af',
  'wildflower-t-shirts-for-garden-lovers': '9ecd6ae0',
  'cozy-book-lover-t-shirts': '037246ca',
  'cozy-cat-lover-t-shirts': 'a9a5682a',
};
export function contentHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(16).padStart(8, '0');
}
const isPreviousSeedContent = (slug: string, content: string) =>
  PREVIOUS_SEED_CONTENT_HASH[slug] !== undefined &&
  contentHash(content || '') === PREVIOUS_SEED_CONTENT_HASH[slug];

type Row = Record<string, any>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (id: string) => UUID.test(id || '');
const s = (v: any) => (v === null || v === undefined ? '' : String(v));
const dateOnly = (v: any) => s(v).slice(0, 10);

/* ---------------- row -> app mappers ---------------- */
const mapCategory = (r: Row): Category => ({
  id: r.id, name: s(r.name), slug: s(r.slug), description: s(r.description),
  imageUrl: s(r.image_url), seoTitle: s(r.seo_title), seoDescription: s(r.seo_description),
});
const mapBook = (r: Row): Book => ({
  id: r.id, title: s(r.title), slug: s(r.slug), author: s(r.author), isbn: s(r.isbn),
  description: s(r.description), categorySlug: s(r.category_slug), coverUrl: s(r.cover_url),
  interiorImages: Array.isArray(r.interior_images) ? r.interior_images.join(', ') : s(r.interior_images),
  format: s(r.format), pageCount: r.page_count ? String(r.page_count) : '', trimSize: s(r.trim_size),
  amazonUrl: s(r.amazon_product_url), affiliateLink: s(r.affiliate_link),
  editorialRating: r.editorial_rating !== null && r.editorial_rating !== undefined ? String(r.editorial_rating) : '',
  seoTitle: s(r.seo_title), metaDescription: s(r.meta_description),
  featured: Boolean(r.featured), status: r.status === 'published' ? 'published' : 'draft',
  demo: Boolean(r.is_demo), createdAt: dateOnly(r.created_at),
});
const mapArticle = (r: Row): Article => ({
  id: r.id, title: s(r.title), slug: s(r.slug), category: s(r.category) || 'Guides',
  featuredImage: s(r.featured_image_url), excerpt: s(r.excerpt), content: s(r.content),
  relatedBooks: s(r.related_books), relatedArticles: s(r.related_articles),
  seoTitle: s(r.seo_title), metaDescription: s(r.meta_description), focusKeyword: s(r.focus_keyword),
  pinTitle: s(r.pin_title), pinDescription: s(r.pin_description), pinImage: s(r.pin_image_url),
  date: dateOnly(r.published_at || r.created_at), author: s(r.author_name) || 'The Coloring Book Edit',
  status: r.status === 'published' ? 'published' : 'draft', kind: 'article', bookSlug: '',
  pros: '', cons: '', whoShouldBuy: '', verdict: '', revisions: [],
});
const mapReview = (r: Row, bookSlugById: Map<string, string>): Article => ({
  id: r.id, title: s(r.title), slug: s(r.slug), category: s(r.category) || 'Book Reviews',
  featuredImage: s(r.featured_image_url), excerpt: s(r.excerpt),
  content: s(r.content) || [r.introduction, r.overview, r.key_features].filter(Boolean).join('\n\n'),
  relatedBooks: '', relatedArticles: '',
  seoTitle: s(r.seo_title), metaDescription: s(r.meta_description), focusKeyword: s(r.focus_keyword),
  pinTitle: s(r.pin_title), pinDescription: s(r.pin_description), pinImage: s(r.pin_image_url),
  date: dateOnly(r.published_at || r.created_at), author: s(r.author_name) || 'The Coloring Book Edit',
  status: r.status === 'published' ? 'published' : 'draft', kind: 'review',
  bookSlug: s(r.book_slug) || bookSlugById.get(r.book_id) || '',
  pros: s(r.pros), cons: s(r.cons), whoShouldBuy: s(r.who_should_buy), verdict: s(r.verdict),
  revisions: Array.isArray(r.revisions) ? r.revisions : [],
});
const mapLink = (r: Row): AffiliateLink => ({
  id: r.id, bookName: s(r.book_name), asin: s(r.asin), productUrl: s(r.amazon_product_url),
  specialLink: s(r.special_link), trackingId: s(r.tracking_id), bookSlug: s(r.book_slug),
  articleSlug: s(r.article_slug), status: r.status || 'unchecked', lastChecked: dateOnly(r.last_checked_at),
});
const mapPin = (r: Row, boardById: Map<string, string>): Pin => ({
  id: r.id, title: s(r.title), description: s(r.description), imageUrl: s(r.image_url),
  destinationUrl: s(r.destination_url), board: s(r.board_name) || boardById.get(r.board_id) || '',
  articleSlug: s(r.article_slug), bookSlug: s(r.book_slug),
  status: r.status === 'published' ? 'published' : 'draft',
});

// Normalize absolute own-site image proxy URLs (http://host/api/img/...)
// to relative paths so pages never emit mixed-content http image links.
const normalizeImgUrl = (u: string): string => {
  const m = (u || '').match(/^https?:\/\/[^/]+(\/api\/img\/.+)$/i);
  return m ? m[1] : u;
};

const mapMedia = (r: Row): MediaFile => ({
  id: r.id, name: s(r.name), folder: s(r.folder), alt: s(r.alt_text),
  size: Number(r.size_bytes || 0), type: s(r.mime_type), dataUrl: s(r.url || r.storage_path),
  uploadedAt: dateOnly(r.created_at),
});
const mapSubscriber = (r: Row): Subscriber => ({
  id: r.id, email: s(r.email), date: dateOnly(r.created_at), consent: r.consent_status || 'pending',
});
const mapFeedback = (r: Row): Feedback => ({
  id: r.id, name: s(r.name), email: s(r.email), subject: s(r.subject), message: s(r.message),
  date: dateOnly(r.created_at), status: r.status || 'new', kind: s(r.kind) || 'contact',
});
const mapEvent = (r: Row): AnalyticsEvent => ({
  id: r.id, type: r.event_type, path: s(r.path), label: s(r.label), source: s(r.source) || 'Direct',
  date: s(r.created_at),
});

function applySettings(db: DB, rows: Row[]) {
  for (const r of rows) {
    if (r.key === 'settings' && r.value) db.settings = { ...db.settings, ...r.value };
    if (r.key === 'appearance' && r.value) db.appearance = { ...db.appearance, ...r.value };
    if (r.key === 'seo' && r.value) db.seo = { ...db.seo, ...r.value };
    if (r.key === 'maintenance') db.maintenance = Boolean(r.value?.enabled);
    if (r.key === 'supplies' && Array.isArray(r.value)) {
      const cats = SUPPLY_CATEGORY_SLUGS;
      db.supplies = r.value
        .filter((x: Row) => x && typeof x.title === 'string')
        .map((x: Row) => ({
          id: s(x.id), title: s(x.title), description: s(x.description),
          imageUrl: s(x.imageUrl), affiliateLink: s(x.affiliateLink),
          status: x.status === 'published' ? 'published' as const : 'draft' as const,
          sortOrder: Number(x.sortOrder) || 0,
          category: (cats.includes(x.category) ? x.category : 'colored-pencils') as DB['supplies'][number]['category'],
          searchKeywords: s(x.searchKeywords),
        }));
    }
    if ((r.key === 'tshirts' || r.key === 'hoodies') && Array.isArray(r.value)) {
      db[r.key as 'tshirts' | 'hoodies'] = r.value
        .filter((x: Row) => x && typeof x.title === 'string')
        .map((x: Row) => ({
          id: s(x.id), title: s(x.title), description: s(x.description),
          imageUrl: s(x.imageUrl), affiliateLink: s(x.affiliateLink),
          status: x.status === 'published' ? 'published' as const : 'draft' as const,
          sortOrder: Number(x.sortOrder) || 0, audience: x.audience === 'men' || x.audience === 'both' ? x.audience as 'men' | 'both' : 'women' as const,
          searchKeywords: s(x.searchKeywords),
        }));
    }
  }
}

/* ---------------- public fetch (server + client) ----------------
 * Perf fix 2026-12-12 (sir: long loading on mobile; live TTFB 10-36 s).
 * Measured causes: article featured images are ~6.0 MB of base64 in
 * articles.featured_image_url, hoodies ~2.5 MB and supplies ~0.5 MB of
 * base64 inside site_settings JSON — and EVERY page fetched all of it with
 * select('*'), no cache, force-dynamic. The articles/settings queries hit
 * Supabase statement timeouts (57014), so the blog silently showed only
 * seed articles. Light column queries answer in <1 s.
 * Fixes: bulk fetch excludes every base64 image column; pages reference
 * /api/img/... proxy URLs (CDN-cached binary) instead of data URLs;
 * heavy product settings (tshirts/hoodies/supplies) load only on product
 * pages via { products: true }; 30 s in-memory cache + in-flight dedupe
 * (collapses generateMetadata + page double-fetch); stale-on-error so a
 * slow Supabase never blanks the site. Pages use ISR (revalidate=60);
 * anonymous browsers load only fetchPublicChrome() (~6 KB). */
const PUBLIC_COLUMNS = {
  categories: 'id,name,slug,description,image_url,seo_title,seo_description',
  books: 'id,title,slug,author,isbn,description,category_slug,format,page_count,trim_size,amazon_product_url,affiliate_link,editorial_rating,seo_title,meta_description,featured,status,is_demo,created_at',
  articles: 'id,title,slug,category,excerpt,content,related_books,related_articles,seo_title,meta_description,focus_keyword,pin_title,pin_description,author_name,status,published_at,created_at',
  reviews: 'id,book_id,book_slug,title,slug,category,excerpt,content,introduction,overview,key_features,pros,cons,who_should_buy,verdict,seo_title,meta_description,focus_keyword,pin_title,pin_description,author_name,status,published_at,created_at',
  settings: 'key,value',
} as const;
const PRODUCT_SETTING_KEYS = ['tshirts', 'hoodies', 'supplies'];
type PublicVariant = 'base' | 'products';
const publicCaches: Record<PublicVariant, { at: number; db: DB } | null> = { base: null, products: null };
const publicInflight: Record<PublicVariant, Promise<DB> | null> = { base: null, products: null };
const PUBLIC_TTL_MS = 300_000;

export async function fetchPublicContent(opts?: { products?: boolean; fresh?: boolean }): Promise<DB> {
  const variant: PublicVariant = opts?.products ? 'products' : 'base';
  const cached = publicCaches[variant];
  // fresh=true bypasses the TTL cache: used when a slug is missing from
  // cached content so a just-published book/article never 404s because
  // this instance still holds a pre-publish snapshot (2026-12-12).
  if (!opts?.fresh && cached && Date.now() - cached.at < PUBLIC_TTL_MS) return cached.db;
  if (publicInflight[variant]) return publicInflight[variant]!;
  publicInflight[variant] = fetchPublicContentUncached(variant)
    .then((db) => { publicCaches[variant] = { at: Date.now(), db }; return db; })
    .catch((e) => {
      // Reliability v2 2026-12-12: a degraded fetch must never replace a
      // good page with an empty/404 one. With stale data, serve stale;
      // without it, throw so ISR keeps the last good page instead of
      // caching an empty render (the stuck-blank-page bug).
      const staleDb = publicCaches[variant]?.db;
      if (staleDb) return staleDb;
      throw e;
    })
    .finally(() => { publicInflight[variant] = null; });
  return publicInflight[variant]!;
}

/* Reliability fix 2026-12-12: Supabase (Nano) intermittently times out
 * individual queries under concurrent load. Previously one timed-out
 * subquery on a cold cache silently produced empty books/products and
 * 404 book pages for visitors. Each query now retries with backoff, and
 * queries run in two smaller batches to reduce concurrent pressure. */
async function withRetry<T extends { error: unknown }>(run: () => PromiseLike<T>, attempts = 2): Promise<T> {
  // Cap each attempt at 6s so a hung query can never stall page
  // generation or ISR revalidation (build timeouts, 2026-12-12).
  const attempt = (): Promise<T> => Promise.race([
    Promise.resolve(run()),
    new Promise<T>((resolve) => setTimeout(
      () => resolve({ error: { message: 'query timed out after 6s' } } as T), 6000)),
  ]);
  let last = await attempt();
  for (let i = 1; i < attempts && last.error; i++) {
    await new Promise((r) => setTimeout(r, 300 * i));
    last = await attempt();
  }
  return last;
}

async function fetchPublicContentUncached(variant: PublicVariant): Promise<DB> {
  const seed = seedDB();
  // Build-time: never wait on the database. Static pages build from seed
  // instantly; ISR revalidates with real data within a minute of deploy.
  if (process.env.NEXT_PHASE === 'phase-production-build') return seed;
  const sb = getSupabase();
  if (!sb) return seed;
  const stale = publicCaches[variant]?.db;
  try {
    // Reliability v2: the heavy product settings (tshirts/hoodies/supplies
    // JSON with base64 artwork) are fetched one key at a time so a single
    // slow row cannot time out the whole settings query and blank the
    // product pages (observed 2026-12-12 on /t-shirts/women).
    const settingsBaseRun = () => sb.from('site_settings').select(PUBLIC_COLUMNS.settings)
      .eq('is_secret', false).not('key', 'in', `(${PRODUCT_SETTING_KEYS.join(',')})`);
    const [cats, books, settingsBase] = await Promise.all([
      withRetry(() => sb.from('categories').select(PUBLIC_COLUMNS.categories).order('created_at')),
      withRetry(() => sb.from('books').select(PUBLIC_COLUMNS.books).eq('status', 'published').order('created_at', { ascending: false })),
      withRetry(settingsBaseRun),
    ]);
    let settings: { data: Row[] | null; error: unknown } = settingsBase;
    if (variant === 'products') {
      const productRows: Row[] = [];
      let productError: unknown = null;
      // Fetch heavy product rows in parallel (sequential fetches made ISR
      // regeneration slow enough to keep failing under DB memory
      // pressure, 2026-12-12). A single slow key must not blank every
      // product page.
      const productResults = await Promise.all(PRODUCT_SETTING_KEYS.map((key) =>
        withRetry(() => sb.from('site_settings').select(PUBLIC_COLUMNS.settings).eq('key', key).maybeSingle(), 3)));
      for (const r of productResults) {
        if (r.error) productError = r.error;
        else if (r.data) productRows.push(r.data as Row);
      }
      settings = {
        data: [...((settingsBase.data as Row[] | null) || []), ...productRows],
        // Product-row failures are NOT fatal degradation: serve the rows
        // that arrived instead of throwing the whole render (which left
        // freshly deployed product pages stuck on the empty seed state).
        // ISR revalidates within 5 minutes and fills any missing row.
        error: settingsBase.error,
      };
      void productError;
    }
    const [arts, revs, bookImgs, artImgs, revImgs] = await Promise.all([
      withRetry(() => sb.from('articles').select(PUBLIC_COLUMNS.articles).eq('status', 'published').order('created_at', { ascending: false })),
      withRetry(() => sb.from('book_reviews').select(PUBLIC_COLUMNS.reviews).eq('status', 'published').order('created_at', { ascending: false })),
      // Which rows have artwork (slug only — fast, no base64 transfer).
      withRetry(() => sb.from('books').select('slug').eq('status', 'published').not('cover_url', 'is', null).neq('cover_url', '')),
      withRetry(() => sb.from('articles').select('slug').eq('status', 'published').not('featured_image_url', 'is', null).neq('featured_image_url', '')),
      withRetry(() => sb.from('book_reviews').select('slug').eq('status', 'published').not('featured_image_url', 'is', null).neq('featured_image_url', '')),
    ]);
    // Only core queries are fatal: an articles/reviews timeout must not
    // blank product/book pages (2026-12-12: product pages stayed on the
    // empty seed state while search, which tolerates partial data,
    // worked). Missing articles refill on the next ISR cycle.
    const degraded = Boolean(cats.error || books.error || settings.error);
    const isBuild = process.env.NEXT_PHASE === 'phase-production-build';
    if (degraded && !isBuild) {
      if (stale) return stale; // stale beats empty on timeout
      // No good copy in this instance: fail the render so ISR keeps the
      // last good page instead of caching blank pages / false 404s.
      throw new Error('public content degraded: supabase query timeout');
    }
    // During the Vercel build, a slow database must not fail static page
    // generation (60s/page limit, observed 2026-12-12): build with
    // whatever arrived; ISR revalidates with fresh data within a minute.
    const db = seed;
    if (cats.data?.length) db.categories = cats.data.map(mapCategory);
    // Trust the database for books/articles/reviews, even when empty.
    // Safety net: legacy demo-flagged rows never reach public pages.
    const bookImgSlugs = new Set((bookImgs.data || []).map((r: Row) => s(r.slug)));
    db.books = (books.data || []).map(mapBook).filter((b) => !b.demo)
      .map((b) => ({ ...b, coverUrl: bookImgSlugs.has(b.slug) ? `/api/img/book/${b.slug}` : '' }));
    const slugById = new Map(db.books.map((b) => [b.id, b.slug]));
    const artImgSlugs = new Set((artImgs.data || []).map((r: Row) => s(r.slug)));
    const revImgSlugs = new Set((revImgs.data || []).map((r: Row) => s(r.slug)));
    const guides = (arts.data || []).map(mapArticle)
      .map((a) => ({ ...a, featuredImage: artImgSlugs.has(a.slug) ? `/api/img/article/${a.slug}` : '', pinImage: '' }));
    const reviews = (revs.data || []).map((r: Row) => mapReview(r, slugById))
      .filter((a) => !a.slug.startsWith('review-demo-'))
      .map((a) => ({ ...a, featuredImage: revImgSlugs.has(a.slug) ? `/api/img/review/${a.slug}` : '', pinImage: '' }));
    // Merge newly added seed articles that are not in Supabase yet, so they
    // are public immediately after deployment with no SQL. Once imported
    // (marker in site_settings), the database row alone governs the article,
    // so admin unpublish/delete is respected. See header comment.
    const importedRow = (settings.data || []).find((r: Row) => r.key === SEED_IMPORTED_KEY);
    const imported = new Set<string>(Array.isArray(importedRow?.value) ? importedRow.value : []);
    const guideSlugs = new Set(guides.map((a) => a.slug));
    const pendingSeed = seedArticles.filter((a) =>
      a.status === 'published' && PENDING_SEED_ARTICLE_SLUGS.includes(a.slug)
      && !guideSlugs.has(a.slug) && !imported.has(a.slug));
    // Versioned refresh: unedited rows still carrying the previous seed
    // content show the refreshed seed content immediately (read-only).
    const refreshedGuides = guides.map((g) => {
      if (!isPreviousSeedContent(g.slug, g.content)) return g;
      const seedCopy = seedArticles.find((a) => a.slug === g.slug);
      return seedCopy ? { ...g, content: seedCopy.content } : g;
    });
    db.articles = [...refreshedGuides, ...pendingSeed.map((a) => ({ ...a })), ...reviews];
    if (settings.data?.length) applySettings(db, settings.data);
    if (variant === 'products') {
      // Replace base64 artwork with CDN-cached proxy URLs in HTML.
      const proxify = <T extends { id: string; imageUrl: string }>(items: T[], key: string): T[] =>
        items.map((x) => x.imageUrl?.startsWith('data:')
          ? { ...x, imageUrl: `/api/img/setting/${key}/${encodeURIComponent(x.id)}` }
          : { ...x, imageUrl: normalizeImgUrl(x.imageUrl || '') });
      db.tshirts = proxify(db.tshirts, 'tshirts');
      db.hoodies = proxify(db.hoodies, 'hoodies');
      db.supplies = proxify(db.supplies, 'supplies');
    }
    return db;
  } catch (e) {
    if (stale) return stale;
    if (process.env.NEXT_PHASE === 'phase-production-build') return seed;
    throw e;
  }
}

/**
 * Lightweight "chrome" content for anonymous browsers (header/footer/
 * animations only need settings, appearance, maintenance, categories).
 * Previously useDB() re-downloaded the full ~9 MB public content on the
 * visitor's phone after the server had already rendered the page.
 * This is ~6 KB: settings rows excluding the heavy tshirts/hoodies/
 * supplies JSON (base64 artwork), plus category names/slugs.
 * NOTE: books/articles/products are intentionally empty here — never use
 * this DB for admin writes (store.ts guards update() accordingly).
 */
export async function fetchPublicChrome(): Promise<DB> {
  const seed = seedDB();
  const sb = getSupabase();
  if (!sb) return seed;
  try {
    const [cats, settings] = await Promise.all([
      sb.from('categories').select(PUBLIC_COLUMNS.categories).order('created_at'),
      sb.from('site_settings').select(PUBLIC_COLUMNS.settings)
        .eq('is_secret', false).not('key', 'in', '(tshirts,hoodies,supplies)'),
    ]);
    const db = seed;
    db.books = []; db.articles = []; db.tshirts = []; db.hoodies = []; db.supplies = [];
    if (cats.data?.length) db.categories = cats.data.map(mapCategory);
    if (settings.data?.length) applySettings(db, settings.data);
    return db;
  } catch {
    return seed;
  }
}

/* ---------------- admin fetch (authenticated) ---------------- */
export async function fetchAdminDB(): Promise<DB> {
  const sb = getSupabase();
  const seed = seedDB();
  if (!sb) return seed;
  // Admin-path reliability (2026-12-12): cap every query at 8s and run in
  // two batches so a slow database returns a fast, honest error instead
  // of exceeding the serverless time limit (HTTP 504 on sign-in).
  // Admin light-read fix (2026-12-12): bulk select('*') pulled ~9 MB of
  // base64 artwork (articles/media/settings) on every admin load and hit
  // the 8s cap on the Nano instance, so saves could not persist. Bulk
  // reads now exclude image columns; published artwork is referenced via
  // /api/img proxy URLs and draft artwork (few rows) is fetched in one
  // small follow-up query. syncDiff guards /api/img values so a proxy
  // URL can never overwrite stored artwork.
  type AdminResult = { data: Row[] | null; error: { message: string } | null };
  const timed = (run: () => PromiseLike<AdminResult>): Promise<AdminResult> => Promise.race([
    Promise.resolve(run()).catch((e) => ({ data: null, error: { message: String(e) } })),
    new Promise<AdminResult>((resolve) => setTimeout(
      () => resolve({ data: null, error: { message: 'query timed out after 8s' } }), 8000)),
  ]);
  const q = (t: string, cols = '*') => timed(() => sb.from(t).select(cols).order('created_at', { ascending: false }) as PromiseLike<AdminResult>);
  const ADMIN_BOOK_COLS = `${PUBLIC_COLUMNS.books},interior_images`;
  const ADMIN_ARTICLE_COLS = PUBLIC_COLUMNS.articles;
  const ADMIN_REVIEW_COLS = `${PUBLIC_COLUMNS.reviews},revisions`;
  const [cats, books, arts, revs, settingsBase] = await Promise.all([
    timed(() => sb.from('categories').select(PUBLIC_COLUMNS.categories).order('created_at') as PromiseLike<AdminResult>),
    q('books', ADMIN_BOOK_COLS), q('articles', ADMIN_ARTICLE_COLS), q('book_reviews', ADMIN_REVIEW_COLS),
    timed(() => sb.from('site_settings').select(PUBLIC_COLUMNS.settings)
      .not('key', 'in', `(${PRODUCT_SETTING_KEYS.join(',')})`) as PromiseLike<AdminResult>),
  ]);
  // Heavy product settings one key at a time (same as public fetch).
  const productRows: Row[] = [];
  let productError: { message: string } | null = null;
  for (const key of PRODUCT_SETTING_KEYS) {
    const r = await timed(() => sb.from('site_settings').select(PUBLIC_COLUMNS.settings)
      .eq('key', key).maybeSingle() as PromiseLike<AdminResult>);
    if (r.error) productError = r.error;
    else if (r.data) productRows.push(r.data as unknown as Row);
  }
  const settings: AdminResult = {
    data: [...(settingsBase.data || []), ...productRows],
    error: settingsBase.error || productError,
  };
  // Which rows have artwork (slug only — fast), plus draft artwork itself.
  const [bookImgs, artImgs, revImgs, draftBookImgs, draftArtImgs, draftRevImgs] = await Promise.all([
    timed(() => sb.from('books').select('slug').not('cover_url', 'is', null).neq('cover_url', '') as PromiseLike<AdminResult>),
    timed(() => sb.from('articles').select('slug').not('featured_image_url', 'is', null).neq('featured_image_url', '') as PromiseLike<AdminResult>),
    timed(() => sb.from('book_reviews').select('slug').not('featured_image_url', 'is', null).neq('featured_image_url', '') as PromiseLike<AdminResult>),
    timed(() => sb.from('books').select('slug,cover_url').neq('status', 'published') as PromiseLike<AdminResult>),
    timed(() => sb.from('articles').select('slug,featured_image_url,pin_image_url').neq('status', 'published') as PromiseLike<AdminResult>),
    timed(() => sb.from('book_reviews').select('slug,featured_image_url,pin_image_url').neq('status', 'published') as PromiseLike<AdminResult>),
  ]);
  const [links, boards, pins, media, subs, feedback, users, roles, events, activity] =
    await Promise.all([
      q('affiliate_links'), timed(() => sb.from('pinterest_boards').select('*').order('created_at') as PromiseLike<AdminResult>), q('pinterest_pins'),
      q('media_files', 'id,name,folder,alt_text,size_bytes,mime_type,created_at'), q('newsletter_subscribers'), q('feedback'), q('users'),
      timed(() => sb.from('roles').select('*').order('created_at') as PromiseLike<AdminResult>),
      timed(() => sb.from('analytics_events').select('*').order('created_at', { ascending: false }).limit(1000) as PromiseLike<AdminResult>),
      timed(() => sb.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(100) as PromiseLike<AdminResult>),
    ]);
  const firstError = [cats, books, arts, revs, settings].find((r) => r.error);
  if (firstError?.error) throw new Error(`Supabase read failed: ${firstError.error.message}. Has schema.sql been run once in the SQL Editor?`);
  const db = seed;
  if (cats.data?.length) db.categories = cats.data.map(mapCategory);
  const bookImgSlugs = new Set((bookImgs.data || []).map((r: Row) => s(r.slug)));
  const draftBookCover = new Map((draftBookImgs.data || []).map((r: Row) => [s(r.slug), s(r.cover_url)]));
  db.books = (books.data || []).map(mapBook).map((b) => ({
    ...b,
    coverUrl: b.status === 'published'
      ? (bookImgSlugs.has(b.slug) ? `/api/img/book/${b.slug}` : '')
      : (draftBookCover.get(b.slug) || ''),
  }));
  const slugById = new Map((books.data || []).map((b: Row) => [b.id, b.slug]));
  const artImgSlugs = new Set((artImgs.data || []).map((r: Row) => s(r.slug)));
  const revImgSlugs = new Set((revImgs.data || []).map((r: Row) => s(r.slug)));
  const draftArtImg = new Map((draftArtImgs.data || []).map((r: Row) => [s(r.slug), r]));
  const draftRevImg = new Map((draftRevImgs.data || []).map((r: Row) => [s(r.slug), r]));
  db.articles = [
    ...(arts.data || []).map(mapArticle).map((a) => ({
      ...a,
      featuredImage: a.status === 'published'
        ? (artImgSlugs.has(a.slug) ? `/api/img/article/${a.slug}` : '')
        : s(draftArtImg.get(a.slug)?.featured_image_url),
      pinImage: a.status === 'published' ? a.pinImage : s(draftArtImg.get(a.slug)?.pin_image_url),
    })),
    ...(revs.data || []).map((r: Row) => mapReview(r, slugById)).map((a) => ({
      ...a,
      featuredImage: a.status === 'published'
        ? (revImgSlugs.has(a.slug) ? `/api/img/review/${a.slug}` : '')
        : s(draftRevImg.get(a.slug)?.featured_image_url),
      pinImage: a.status === 'published' ? a.pinImage : s(draftRevImg.get(a.slug)?.pin_image_url),
    })),
  ];
  db.affiliateLinks = (links.data || []).map(mapLink);
  if (boards.data?.length) db.boards = boards.data.map((b: Row) => b.name);
  const boardById = new Map((boards.data || []).map((b: Row) => [b.id, b.name]));
  db.pins = (pins.data || []).map((r: Row) => mapPin(r, boardById));
  db.media = (media.data || []).map((r: Row) => ({ ...mapMedia(r), dataUrl: `/api/img/media/${r.id}` }));
  db.subscribers = (subs.data || []).map(mapSubscriber);
  db.feedback = (feedback.data || []).map(mapFeedback);
  const roleById = new Map((roles.data || []).map((r: Row) => [r.id, r.name]));
  db.users = (users.data || []).map((r: Row): AdminUser => ({
    id: r.id, name: s(r.display_name) || s(r.email), email: s(r.email),
    role: (roleById.get(r.role_id) as AdminUser['role']) || 'Author', status: r.status || 'active',
  }));
  db.events = (events.data || []).map(mapEvent).reverse();
  db.activity = (activity.data || []).map((r: Row) => ({ id: r.id, text: s(r.action), date: s(r.created_at) }));
  if (settings.data?.length) applySettings(db, settings.data);
  const proxify = <T extends { id: string; imageUrl: string; status: string }>(items: T[], key: string): T[] =>
    items.map((x) => x.status === 'published' && x.imageUrl?.startsWith('data:')
      ? { ...x, imageUrl: `/api/img/setting/${key}/${encodeURIComponent(x.id)}` }
      : { ...x, imageUrl: normalizeImgUrl(x.imageUrl || '') });
  db.tshirts = proxify(db.tshirts, 'tshirts');
  db.hoodies = proxify(db.hoodies, 'hoodies');
  db.supplies = proxify(db.supplies, 'supplies');
  return db;
}

/* -------- import of missing seed articles (admin login) --------
 * Inserts any seed article whose slug is not yet a Supabase row, so new
 * guides/T-shirt articles become fully admin-editable with no SQL.
 * Existing rows are never overwritten (upsert ignoreDuplicates on slug),
 * so admin edits are preserved. Also records PENDING slugs as imported in
 * site_settings, after which public fetch stops merging the seed copy and
 * the database row (publish/unpublish/delete) fully governs. Returns true
 * when rows were inserted, so the caller refetches admin data. */
export async function ensureSeedContent(db: DB): Promise<boolean> {
  const sb = getSupabase();
  if (!sb) return false;
  const [artRows, markerRow] = await Promise.all([
    sb.from('articles').select('slug, content'),
    sb.from('site_settings').select('value').eq('key', SEED_IMPORTED_KEY).maybeSingle(),
  ]);
  if (artRows.error) throw new Error(`Guide import check failed: ${artRows.error.message}`);
  const existing = new Set((artRows.data || []).map((r: Row) => s(r.slug)));
  // db is a fallback in case the slug query raced a just-created row.
  db.articles.filter((a) => a.kind === 'article').forEach((a) => existing.add(a.slug));
  const missing = seedArticles.filter((a) => !existing.has(a.slug));
  let inserted = false;
  if (missing.length) {
    const { error } = await sb.from('articles')
      .upsert(missing.map((a) => articleToRow(a)), { onConflict: 'slug', ignoreDuplicates: true });
    if (error) throw new Error(`Guide import failed: ${error.message}`);
    inserted = true;
    missing.forEach((a) => existing.add(a.slug));
  }
  // Versioned refresh of unedited rows (see PREVIOUS_SEED_CONTENT_HASH):
  // update only the content column, only where the stored content is
  // still the previous seed version. Owner-edited articles are skipped.
  for (const row of artRows.data || []) {
    const slug = s(row.slug);
    if (!isPreviousSeedContent(slug, s(row.content))) continue;
    const seedCopy = seedArticles.find((a) => a.slug === slug);
    if (!seedCopy) continue;
    const { error } = await sb.from('articles')
      .update({ content: seedCopy.content }).eq('slug', slug);
    if (error) throw new Error(`Guide content refresh failed: ${error.message}`);
    inserted = true;
  }
  const imported = new Set<string>(Array.isArray(markerRow.data?.value) ? markerRow.data.value : []);
  const before = imported.size;
  PENDING_SEED_ARTICLE_SLUGS.forEach((slug) => { if (existing.has(slug)) imported.add(slug); });
  if (imported.size !== before) {
    const { error } = await sb.from('site_settings')
      .upsert({ key: SEED_IMPORTED_KEY, value: [...imported], is_secret: false }, { onConflict: 'key' });
    if (error) throw new Error(`Guide import marker failed: ${error.message}`);
  }
  return inserted;
}

/* ---------------- app -> row mappers ---------------- */
interface Ctx {
  bookIdBySlug?: Map<string, string>; articleIdBySlug?: Map<string, string>;
  categoryIdBySlug?: Map<string, string>; boardIdByName?: Map<string, string>;
  roleIdByName?: Map<string, string>;
}
const withId = (row: Row, id: string) => (isUuid(id) ? { id, ...row } : row);
const numOrNull = (v: string) => { const n = parseFloat(v); return v && !Number.isNaN(n) ? n : null; };
const intOrNull = (v: string) => { const n = parseInt(v, 10); return v && !Number.isNaN(n) ? n : null; };

function categoryToRow(c: Category): Row {
  return withId({ name: c.name, slug: c.slug, description: c.description || null, image_url: c.imageUrl || null,
    seo_title: c.seoTitle || null, seo_description: c.seoDescription || null }, c.id);
}
function bookToRow(b: Book, _ctx: Ctx): Row {
  return withId({
    title: b.title, slug: b.slug, author: b.author, isbn: b.isbn || null, description: b.description || null,
    category_slug: b.categorySlug || null, cover_url: b.coverUrl?.startsWith('/api/img/') ? undefined : (b.coverUrl || null),
    interior_images: b.interiorImages ? b.interiorImages.split(',').map((x) => x.trim()).filter(Boolean) : [],
    format: b.format || null, page_count: intOrNull(b.pageCount), trim_size: b.trimSize || null,
    amazon_product_url: b.amazonUrl || null, affiliate_link: b.affiliateLink || null,
    editorial_rating: numOrNull(b.editorialRating), seo_title: b.seoTitle || null,
    meta_description: b.metaDescription || null, featured: b.featured, is_demo: false, status: b.status,
  }, b.id);
}
function articleToRow(a: Article): Row {
  return withId({
    title: a.title, slug: a.slug, category: a.category || null, featured_image_url: a.featuredImage?.startsWith('/api/img/') ? undefined : (a.featuredImage || null),
    excerpt: a.excerpt || null, content: a.content, related_books: a.relatedBooks || null,
    related_articles: a.relatedArticles || null, seo_title: a.seoTitle || null,
    meta_description: a.metaDescription || null, focus_keyword: a.focusKeyword || null,
    pin_title: a.pinTitle || null, pin_description: a.pinDescription || null, pin_image_url: a.pinImage || null,
    author_name: a.author || null, status: a.status,
    published_at: a.status === 'published' && a.date ? `${a.date}T00:00:00Z` : null,
  }, a.id);
}
function reviewToRow(a: Article, ctx: Ctx): Row {
  return withId({
    book_id: ctx.bookIdBySlug?.get(a.bookSlug) || null, book_slug: a.bookSlug || null,
    title: a.title, slug: a.slug, category: a.category || null, featured_image_url: a.featuredImage?.startsWith('/api/img/') ? undefined : (a.featuredImage || null),
    excerpt: a.excerpt || null, content: a.content, introduction: a.excerpt || null, overview: a.content,
    pros: a.pros || null, cons: a.cons || null, who_should_buy: a.whoShouldBuy || null, verdict: a.verdict || null,
    seo_title: a.seoTitle || null, meta_description: a.metaDescription || null, focus_keyword: a.focusKeyword || null,
    pin_title: a.pinTitle || null, pin_description: a.pinDescription || null, pin_image_url: a.pinImage || null,
    author_name: a.author || null, status: a.status, revisions: a.revisions || [],
    published_at: a.status === 'published' && a.date ? `${a.date}T00:00:00Z` : null,
  }, a.id);
}
function linkToRow(l: AffiliateLink, ctx: Ctx): Row {
  return withId({
    book_name: l.bookName, asin: l.asin || null, amazon_product_url: l.productUrl || null,
    special_link: l.specialLink || null, tracking_id: l.trackingId || null,
    book_id: ctx.bookIdBySlug?.get(l.bookSlug) || null, book_slug: l.bookSlug || null,
    article_id: ctx.articleIdBySlug?.get(l.articleSlug) || null, article_slug: l.articleSlug || null,
    status: l.status, last_checked_at: l.lastChecked ? `${l.lastChecked}T00:00:00Z` : null,
  }, l.id);
}
function pinToRow(p: Pin, ctx: Ctx): Row {
  return withId({
    title: p.title, description: p.description || null, image_url: p.imageUrl || null,
    destination_url: p.destinationUrl, board_id: ctx.boardIdByName?.get(p.board) || null,
    board_name: p.board || null, article_slug: p.articleSlug || null, book_slug: p.bookSlug || null,
    article_id: ctx.articleIdBySlug?.get(p.articleSlug) || null,
    book_id: ctx.bookIdBySlug?.get(p.bookSlug) || null, status: p.status,
    published_at: p.status === 'published' ? new Date().toISOString() : null,
  }, p.id);
}
function mediaToRow(m: MediaFile): Row {
  return withId({ name: m.name, folder: m.folder, storage_path: m.dataUrl?.startsWith('http') ? m.dataUrl : m.name,
    url: m.dataUrl?.startsWith('/api/img/') ? undefined : (m.dataUrl || null), alt_text: m.alt || null, mime_type: m.type || null, size_bytes: m.size || null }, m.id);
}
function subscriberToRow(x: Subscriber): Row {
  return withId({ email: x.email, consent_status: x.consent,
    consent_at: x.consent === 'confirmed' ? new Date().toISOString() : null,
    unsubscribed_at: x.consent === 'unsubscribed' ? new Date().toISOString() : null }, x.id);
}
function feedbackToRow(f: Feedback): Row {
  return withId({ name: f.name, email: f.email, subject: f.subject || null, message: f.message,
    status: f.status, kind: f.kind || 'contact' }, f.id);
}
function userToRow(u: AdminUser, ctx: Ctx): Row {
  return withId({ email: u.email, display_name: u.name, role_id: ctx.roleIdByName?.get(u.role) || null,
    status: u.status }, u.id);
}

/* ---------------- diff sync (admin update -> Supabase) ---------------- */
async function syncCollection<T extends { id: string }>(
  table: string, prev: T[], next: T[], toRow: (item: T) => Row, errors: string[]
) {
  const sb = getSupabase(); if (!sb) return;
  const prevById = new Map(prev.map((x) => [x.id, x]));
  const nextIds = new Set(next.map((x) => x.id));
  for (const item of next) {
    const before = prevById.get(item.id);
    if (before && JSON.stringify(before) === JSON.stringify(item)) continue;
    const row = toRow(item);
    const { error } = isUuid(item.id)
      ? await sb.from(table).upsert(row, { onConflict: 'id' })
      : await sb.from(table).insert(row);
    if (error) errors.push(`${table}: ${error.message}`);
  }
  for (const item of prev) {
    if (nextIds.has(item.id) || !isUuid(item.id)) continue;
    const { error } = await sb.from(table).delete().eq('id', item.id);
    if (error) errors.push(`${table} delete: ${error.message}`);
  }
}

export async function syncDiff(prev: DB, next: DB): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const errors: string[] = [];

  // Lookup maps from current server state (for slug -> uuid foreign keys).
  const [bookRows, artRows, catRows, boardRows, roleRows] = await Promise.all([
    sb.from('books').select('id,slug'), sb.from('articles').select('id,slug'),
    sb.from('categories').select('id,slug'), sb.from('pinterest_boards').select('id,name'),
    sb.from('roles').select('id,name'),
  ]);
  const ctx: Ctx = {
    bookIdBySlug: new Map((bookRows.data || []).map((r: Row) => [r.slug, r.id])),
    articleIdBySlug: new Map((artRows.data || []).map((r: Row) => [r.slug, r.id])),
    categoryIdBySlug: new Map((catRows.data || []).map((r: Row) => [r.slug, r.id])),
    boardIdByName: new Map((boardRows.data || []).map((r: Row) => [r.name, r.id])),
    roleIdByName: new Map((roleRows.data || []).map((r: Row) => [r.name, r.id])),
  };
  // Include not-yet-synced local items so FK lookups succeed after insert order below.
  next.books.forEach((b) => { if (isUuid(b.id)) ctx.bookIdBySlug!.set(b.slug, b.id); });

  await syncCollection('categories', prev.categories, next.categories, categoryToRow, errors);
  await syncCollection('books', prev.books, next.books, (b) => bookToRow(b, ctx), errors);
  // Refresh book ids (new books just inserted) before reviews/links/pins.
  const fresh = await sb.from('books').select('id,slug');
  (fresh.data || []).forEach((r: Row) => ctx.bookIdBySlug!.set(r.slug, r.id));

  const prevGuides = prev.articles.filter((a) => a.kind === 'article');
  const nextGuides = next.articles.filter((a) => a.kind === 'article');
  const prevReviews = prev.articles.filter((a) => a.kind === 'review');
  const nextReviews = next.articles.filter((a) => a.kind === 'review');
  await syncCollection('articles', prevGuides, nextGuides, articleToRow, errors);
  const freshArt = await sb.from('articles').select('id,slug');
  (freshArt.data || []).forEach((r: Row) => ctx.articleIdBySlug!.set(r.slug, r.id));
  await syncCollection('book_reviews', prevReviews, nextReviews, (a) => reviewToRow(a, ctx), errors);

  // Boards are a name list in the app.
  for (const name of next.boards) {
    if (!prev.boards.includes(name)) {
      const { error } = await sb.from('pinterest_boards').upsert({ name }, { onConflict: 'name' });
      if (error) errors.push(`pinterest_boards: ${error.message}`);
    }
  }
  for (const name of prev.boards) {
    if (!next.boards.includes(name)) {
      const { error } = await sb.from('pinterest_boards').delete().eq('name', name);
      if (error) errors.push(`pinterest_boards delete: ${error.message}`);
    }
  }
  const freshBoards = await sb.from('pinterest_boards').select('id,name');
  (freshBoards.data || []).forEach((r: Row) => ctx.boardIdByName!.set(r.name, r.id));

  await syncCollection('pinterest_pins', prev.pins, next.pins, (p) => pinToRow(p, ctx), errors);
  await syncCollection('affiliate_links', prev.affiliateLinks, next.affiliateLinks, (l) => linkToRow(l, ctx), errors);
  await syncCollection('media_files', prev.media, next.media, mediaToRow, errors);
  await syncCollection('newsletter_subscribers', prev.subscribers, next.subscribers, subscriberToRow, errors);
  await syncCollection('feedback', prev.feedback, next.feedback, feedbackToRow, errors);
  await syncCollection('users', prev.users, next.users, (u) => userToRow(u, ctx), errors);

  // Book <-> category join rows for books that exist server-side.
  const freshCats = await sb.from('categories').select('id,slug');
  (freshCats.data || []).forEach((r: Row) => ctx.categoryIdBySlug!.set(r.slug, r.id));
  for (const b of next.books) {
    const bookId = ctx.bookIdBySlug!.get(b.slug);
    const catId = ctx.categoryIdBySlug!.get(b.categorySlug);
    if (bookId && catId) {
      await sb.from('book_categories').upsert(
        { book_id: bookId, category_id: catId }, { onConflict: 'book_id,category_id' });
    }
  }

  // Settings / appearance / SEO / maintenance as key-value rows.
  const settingRows: Row[] = [];
  if (JSON.stringify(prev.settings) !== JSON.stringify(next.settings))
    settingRows.push({ key: 'settings', value: next.settings, is_secret: false });
  if (JSON.stringify(prev.appearance) !== JSON.stringify(next.appearance))
    settingRows.push({ key: 'appearance', value: next.appearance, is_secret: false });
  if (JSON.stringify(prev.seo) !== JSON.stringify(next.seo))
    settingRows.push({ key: 'seo', value: next.seo, is_secret: false });
  if (prev.maintenance !== next.maintenance)
    settingRows.push({ key: 'maintenance', value: { enabled: next.maintenance }, is_secret: false });
  // Admin light-read guard: proxified /api/img artwork URLs must never
  // overwrite stored base64 artwork in the settings JSON. Restore the
  // stored imageUrl for any item still carrying a proxy URL.
  const restoreArtwork = async <T extends { id: string; imageUrl: string }>(key: string, items: T[]): Promise<T[]> => {
    if (!items.some((x) => x.imageUrl?.startsWith('/api/img/'))) return items;
    const { data, error } = await sb.from('site_settings').select('value').eq('key', key).maybeSingle();
    // Never persist a proxy URL or an empty imageUrl over stored
    // artwork: if the stored artwork cannot be read back, abort the
    // save instead of silently destroying images (2026-12-12: six
    // supplies items lost their artwork this way).
    if (error) throw new Error(`artwork restore failed for ${key}: ${error.message}`);
    const stored = new Map<string, string>(
      (Array.isArray(data?.value) ? data.value : []).map((x: Row) => [s(x.id), s(x.imageUrl)]));
    const out: T[] = [];
    for (const x of items) {
      if (!x.imageUrl?.startsWith('/api/img/')) { out.push(x); continue; }
      // A Media Library reference resolves to the real stored artwork:
      // persist the artwork itself, never the proxy URL (2026-12-12:
      // six supplies items stored their own proxy URL and 404'd).
      const mediaRef = x.imageUrl.match(/^\/api\/img\/media\/([0-9a-f-]{36})$/i);
      if (mediaRef) {
        const { data: m, error: mErr } = await sb.from('media_files').select('url').eq('id', mediaRef[1]).maybeSingle();
        if (mErr) throw new Error(`artwork restore failed for ${key} item ${x.id}: ${mErr.message}`);
        const mediaUrl = s((m as Row | null)?.url);
        if (!mediaUrl || mediaUrl.startsWith('/api/img/'))
          throw new Error(`artwork restore failed for ${key} item ${x.id}: media artwork missing`);
        out.push({ ...x, imageUrl: mediaUrl });
        continue;
      }
      const restored = stored.get(x.id) || '';
      if (!restored || restored.startsWith('/api/img/'))
        throw new Error(`artwork restore failed for ${key} item ${x.id}: stored image missing`);
      out.push({ ...x, imageUrl: restored });
    }
    return out;
  };
  if (JSON.stringify(prev.tshirts) !== JSON.stringify(next.tshirts))
    settingRows.push({ key: 'tshirts', value: (await restoreArtwork('tshirts', next.tshirts)).slice(0, 60) /* 30 Women + 30 Men */, is_secret: false });
  if (JSON.stringify(prev.hoodies) !== JSON.stringify(next.hoodies))
    settingRows.push({ key: 'hoodies', value: (await restoreArtwork('hoodies', next.hoodies)).slice(0, 30), is_secret: false });
  if (JSON.stringify(prev.supplies) !== JSON.stringify(next.supplies))
    settingRows.push({ key: 'supplies', value: (await restoreArtwork('supplies', next.supplies)).slice(0, 120) /* 30 per subcategory x 4 */, is_secret: false });
  if (settingRows.length) {
    const { error } = await sb.from('site_settings').upsert(settingRows, { onConflict: 'key' });
    if (error) errors.push(`site_settings: ${error.message}`);
  }

  // New activity entries only.
  const prevActivity = new Set(prev.activity.map((a) => a.id));
  const newActivity = next.activity.filter((a) => !prevActivity.has(a.id));
  if (newActivity.length) {
    const { error } = await sb.from('activity_logs').insert(
      newActivity.map((a) => ({ action: a.text, resource: 'admin' })));
    if (error) errors.push(`activity_logs: ${error.message}`);
  }

  if (errors.length) throw new Error(errors.join(' · '));
}

/* ---------------- public inserts ---------------- */
export async function insertAnalyticsEvent(type: 'pageview' | 'amazon_click', label: string, path: string, source: string) {
  const sb = getSupabase(); if (!sb) return;
  await sb.from('analytics_events').insert({ event_type: type, label, path, source });
}
export async function insertSubscriber(email: string): Promise<'ok' | 'duplicate' | 'error'> {
  const sb = getSupabase(); if (!sb) return 'error';
  const { error } = await sb.from('newsletter_subscribers')
    .insert({ email: email.toLowerCase(), consent_status: 'pending', consent_at: new Date().toISOString() });
  if (!error) return 'ok';
  return error.code === '23505' ? 'duplicate' : 'error';
}
export async function insertFeedback(f: { name: string; email: string; subject: string; message: string }) {
  const sb = getSupabase(); if (!sb) return false;
  const { error } = await sb.from('feedback').insert({ ...f, status: 'new', kind: 'contact' });
  return !error;
}

export { supabaseConfigured };
