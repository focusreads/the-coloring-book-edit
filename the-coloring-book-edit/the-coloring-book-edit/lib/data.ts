import { getSupabase, supabaseConfigured } from './supabase';
import { seedDB, articles as seedArticles } from './seed';
import {
  DB, Book, Article, Category, MediaFile,
  AdminUser, AnalyticsEvent, EmailSubscriber, Feedback,
} from './types';
import { parseCapybaraProducts } from './capybara-products';
import { parseWildwayAds, MAX_WILWAY_ADS } from './wildway-ads';
import { parseDashboardPanels } from './dashboard-panels';
import { fetchAdminGame, fetchGameContent, gameSliceChanged, syncGameDiff } from './coloring-game/data';
// Production-stability primitives (2026-12-13): structured failure
// logging + safeSegment() per-query isolation. Plain ESM so the same
// code is exercised by `npm test` (tests/data-resilience.test.mjs).
// Last-Good Cache (2026-12-13): per-segment last-good registry +
// segmentWithLastGood() so a failed segment serves its own last
// successful snapshot and can never poison the fallback.
import { safeSegment, logQueryFailure, createLastGoodRegistry, segmentWithLastGood, logSegmentStatus } from './data-resilience.mjs';
// Route A survival layer (2026-12-21 preview): bundled public snapshot
// + repo-static media. A Supabase segment that FAILS with no last-good
// copy serves its snapshot rows through the same assembly below, so
// public pages keep rendering during a Supabase restriction window
// (402s). Successful live segments are never replaced, and Admin
// never reads the snapshot. Storage/proxy media URLs render as
// /media/... (staged files only); database values stay untouched.
// Server-only: the browser keeps its last-good/seed chrome behavior
// and never downloads the snapshot bundle.
import { rewriteMediaUrl, rewriteMediaText } from './media-rewrite.mjs';
import {
  snapshotCategories, snapshotBooks, snapshotArticles, snapshotReviews,
  snapshotSettingsBase, snapshotSettingsRow, snapshotImageSlugs,
  snapshotExternalImages, snapshotArticleBySlug, snapshotGame,
} from './snapshot/snapshot.mjs';
import { mapGameCategory, mapGamePage, mapGameParentLink, parseGameSettings } from './coloring-game/data';

type SnapshotBundle = { snapshot: any; mediaIndex: any };
let snapshotBundle: SnapshotBundle | null = null;
let snapshotBundleTried = false;
async function loadSnapshotBundle(): Promise<SnapshotBundle | null> {
  if (typeof window !== 'undefined') return null;
  if (snapshotBundleTried) return snapshotBundle;
  snapshotBundleTried = true;
  try {
    const [snap, idx] = await Promise.all([
      import('./snapshot/public-snapshot.json'),
      import('./snapshot/media-index.json'),
    ]);
    snapshotBundle = {
      snapshot: (snap as any).default ?? snap,
      mediaIndex: (idx as any).default ?? idx,
    };
  } catch {
    snapshotBundle = null;
  }
  return snapshotBundle;
}
const rw = (bundle: SnapshotBundle | null, url: string): string =>
  (bundle ? rewriteMediaUrl(url, bundle.mediaIndex) : url);
const rwText = (bundle: SnapshotBundle | null, text: string): string =>
  (bundle ? rewriteMediaText(text, bundle.mediaIndex) : text);
const isSnapshotSource = (r: { source: string }) => (r.source as string) === 'snapshot';

/**
 * Supabase data layer.
 *
 * Two modes, decided purely by env vars:
 *  - Supabase mode (NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY
 *    set): public pages read published rows; admin CRUD writes to the tables;
 *    analytics / contact insert into their tables.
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
function applySettings(db: DB, rows: Row[]) {
  const productValues: Record<string, unknown> = {};
  for (const r of rows) {
    if (r.key === 'settings' && r.value) db.settings = { ...db.settings, ...r.value };
    if (r.key === 'appearance' && r.value) db.appearance = { ...db.appearance, ...r.value };
    if (r.key === 'seo' && r.value) db.seo = { ...db.seo, ...r.value };
    if (r.key === 'maintenance') db.maintenance = Boolean(r.value?.enabled);
    // Capybara Collection products. 'capybaraProducts' is the current
    // key; legacy 'hoodies'/'supplies' rows are still read so the
    // in-memory migration (lib/capybara-products.ts) can surface the
    // capybara designs until the first admin save persists the new
    // key and deletes the legacy ones (owner decision 2026-12-12).
    if (r.key === 'capybaraProducts' || r.key === 'hoodies' || r.key === 'supplies')
      productValues[r.key] = r.value;
    // Wildway Prints ads (our own shop). Small JSON row (image URLs
    // only in practice); absent key = owner-approved defaults.
    if (r.key === 'wildwayAds') productValues.wildwayAds = r.value;
  }
  db.capybaraProducts = parseCapybaraProducts(productValues);
  db.wildwayAds = parseWildwayAds(productValues);
  const panelsRow = rows.find((r) => r.key === 'dashboardPanels');
  db.dashboardPanels = parseDashboardPanels(panelsRow?.value);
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
  // Light list fetch (2026-12-13): article bodies (`content`) are NOT
  // loaded for the whole list — ~40 bodies made this query time out
  // under free-tier memory pressure and article pages took 23–42s.
  // The article page fetches its own body via fetchArticleContent().
  articles: 'id,title,slug,category,excerpt,related_books,related_articles,seo_title,meta_description,focus_keyword,pin_title,pin_description,pin_image_url,author_name,status,published_at,created_at',
  reviews: 'id,book_id,book_slug,title,slug,category,excerpt,content,introduction,overview,key_features,pros,cons,who_should_buy,verdict,seo_title,meta_description,focus_keyword,pin_title,pin_description,pin_image_url,author_name,status,published_at,created_at',
  settings: 'key,value',
} as const;
// Heavy product settings fetched one key at a time. 'hoodies' and
// 'supplies' are legacy migration sources only (see applySettings);
// they stop being fetched once the first admin save deletes them.
const PRODUCT_SETTING_KEYS = ['capybaraProducts', 'hoodies', 'supplies'];
type PublicVariant = 'base' | 'products';
const publicCaches: Record<PublicVariant, { at: number; db: DB } | null> = { base: null, products: null };
const publicInflight: Record<PublicVariant, Promise<DB> | null> = { base: null, products: null };
// Last-Good Cache (2026-12-13): in-module TTL reuse removed
// (300 s → 0). A page rendered from a TTL hit executes no tagged
// fetches, so its ISR route entry carries no tags and
// /api/revalidate cannot refresh it promptly (preview finding:
// homepage lagged behind category/book pages after recovery, at
// both 300 s and 60 s TTL, because the regeneration landed
// inside the TTL window). With no TTL reuse every render runs
// the segment fetches — absorbed by the 900 s tagged Data Cache
// (no extra database load; inflight dedupe still collapses
// parallel metadata+page calls) — so route entries always carry
// tags and admin edits surface on the next request. The stored
// copy remains as the stale fallback for degraded cycles.
const PUBLIC_TTL_MS = 0;

// Last-Good Cache (2026-12-13): one per-segment registry shared by
// both public variants on this instance. Each segment keeps its own
// last successful snapshot; failed segments serve that snapshot and
// never overwrite it. The durable cross-instance layer is the
// tagged Next.js Data Cache in lib/supabase.ts (books/articles
// 900 s), which also warms this registry after cold starts.
const lastGood = createLastGoodRegistry();

/** Segment freshness snapshot for observability (admin card / logs). */
export function contentFreshness(): Record<string, { startedAt: number; seq: number; ageMs: number | null }> {
  const snap = lastGood.snapshot();
  const out: Record<string, { startedAt: number; seq: number; ageMs: number | null }> = {};
  for (const [name, entry] of Object.entries(snap)) out[name] = { ...entry, ageMs: lastGood.ageMs(name) };
  return out;
}

// Last completed cycle's per-segment outcome (Last-Good Cache,
// 2026-12-13). Detail pages consult this before declaring 404: a
// missing book/category/article while its segment is degraded
// (failed this cycle, even if last-good data was served) must
// throw — preserving the previous good page / a retryable error —
// never produce or cache a false 404 for existing content.
const lastCycleStatus: Record<string, { failed: boolean; source: string; at: number }> = {};

export function segmentDegraded(name: string): boolean {
  return Boolean(lastCycleStatus[name]?.failed);
}

export async function fetchPublicContent(opts?: { products?: boolean; fresh?: boolean }): Promise<DB> {
  const variant: PublicVariant = opts?.products ? 'products' : 'base';
  const cached = publicCaches[variant];
  // fresh=true bypasses the TTL cache: used when a slug is missing from
  // cached content so a just-published book/article never 404s because
  // this instance still holds a pre-publish snapshot (2026-12-12).
  if (!opts?.fresh && cached && Date.now() - cached.at < PUBLIC_TTL_MS) return cached.db;
  if (publicInflight[variant]) return publicInflight[variant]!;
  publicInflight[variant] = fetchPublicContentUncached(variant)
    .then(({ db, complete }) => {
      // Last-Good Cache quality guard (2026-12-13): only a cycle in
      // which every segment succeeded earns a fresh TTL timestamp.
      // A degraded cycle (some segment served from last-good) is
      // stored with at=0: it remains available as the stale
      // fallback, but the next request retries the database
      // immediately instead of serving the degraded copy for
      // another 300 s. Per-segment copies live in the registry, so
      // a partial result can no longer poison the fallback.
      publicCaches[variant] = { at: complete ? Date.now() : 0, db };
      return db;
    })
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

/**
 * Single-article body fetch (2026-12-13). The public list fetch no
 * longer selects `content` for every article (that bulk query timed
 * out under free-tier memory pressure and made article pages take
 * 23–42s), so the article page loads its own body with one small
 * query. Returns the body text, or null when Supabase is not
 * configured or no published row exists (seed-only articles already
 * carry their content from the seed merge). A query error after
 * retries throws, matching fetchPublicContent's degraded behavior:
 * ISR then keeps the last good page instead of caching an empty body.
 */
export async function fetchArticleContent(slug: string): Promise<string | null> {
  const bundle = await loadSnapshotBundle();
  const snapshotContent = () => {
    const row = bundle ? snapshotArticleBySlug(bundle.snapshot, slug) : null;
    return row ? rwText(bundle, s(row.content)) : null;
  };
  const sb = getSupabase();
  if (!sb) return snapshotContent();
  const r = await safeSegment('article-content', 'article', (signal) => sb.from('articles')
    .select('content,featured_image_url')
    .eq('slug', slug).eq('status', 'published').abortSignal(signal).maybeSingle(), null);
  if (r.failed) {
    // Route A: serve the bundled body during a Supabase outage; only
    // a slug the snapshot does not know keeps the retryable throw.
    const fromSnapshot = snapshotContent();
    if (fromSnapshot !== null) return fromSnapshot;
    throw new Error('article content fetch degraded: supabase query timeout');
  }
  if (!r.data) return null;
  const content = s((r.data as Row).content);
  // Preserve the versioned seed refresh: an unedited row still carrying
  // the previous seed body shows the refreshed seed copy (read-only).
  if (isPreviousSeedContent(slug, content)) {
    const seedCopy = seedArticles.find((a) => a.slug === slug);
    if (seedCopy) return rwText(bundle, seedCopy.content);
  }
  return rwText(bundle, content);
}

/**
 * Single-article fetch by slug (2026-12-14). Article pages used to
 * find their article inside the bulk public list fetch; under
 * free-tier database distress that list segment timed out and
 * existing articles 500'd on cold instances (the whole render
 * waited on every segment, then threw). This one-row query (light
 * columns + body + artwork flag) answers fast, rides the same
 * tagged Data Cache as the list, and lets the article page render
 * even when the list segment is degraded. Returns failed=true only
 * when the query itself failed after retries, so the page can tell
 * "database unavailable" apart from "no such article".
 */
export async function fetchArticleBySlug(slug: string): Promise<{ article: Article | null; failed: boolean }> {
  const seedCopy = seedArticles.find((a) => a.slug === slug);
  const bundle = await loadSnapshotBundle();
  // Route A article mapping shared by the live and snapshot paths:
  // staged Storage/proxy artwork renders as /media/... (see
  // lib/media-rewrite.mjs); unstaged values keep their live behavior.
  const finish = (row: Row): Article => {
    const mapped = mapArticle(row);
    const fiu = s(row.featured_image_url);
    if (fiu && /^https?:\/\//i.test(fiu)) mapped.featuredImage = rw(bundle, fiu);
    else if (fiu) mapped.featuredImage = rw(bundle, `/api/img/article/${mapped.slug}`);
    mapped.pinImage = rw(bundle, normalizeImgUrl(mapped.pinImage));
    // Preserve the versioned seed refresh, as in fetchArticleContent.
    // The hash check runs on the raw stored body, before rewriting.
    if (isPreviousSeedContent(slug, mapped.content) && seedCopy) mapped.content = seedCopy.content;
    mapped.content = rwText(bundle, mapped.content);
    return mapped;
  };
  const fromSnapshot = (): Article | null => {
    const row = bundle ? snapshotArticleBySlug(bundle.snapshot, slug) : null;
    return row ? finish(row) : null;
  };
  const sb = getSupabase();
  if (!sb) return { article: fromSnapshot() ?? seedCopy ?? null, failed: false };
  const r = await safeSegment('article-by-slug', 'article', (signal) => sb.from('articles')
    .select(`${PUBLIC_COLUMNS.articles},content,featured_image_url`)
    .eq('slug', slug).eq('status', 'published').abortSignal(signal).maybeSingle(), null,
    { attempts: 3, timeoutMs: 8000 });
  if (r.failed) {
    // Route A: the bundled snapshot answers during a Supabase outage.
    // A slug the snapshot does not know stays failed=true so the page
    // keeps its retryable behavior instead of caching a false 404.
    const snapArticle = fromSnapshot();
    return snapArticle ? { article: snapArticle, failed: false } : { article: null, failed: true };
  }
  if (!r.data) return {
    article: seedCopy ? { ...seedCopy, featuredImage: rw(bundle, seedCopy.featuredImage), pinImage: rw(bundle, seedCopy.pinImage), content: rwText(bundle, seedCopy.content) } : null,
    failed: false,
  };
  return { article: finish(r.data as Row), failed: false };
}

/**
 * Light sitemap entries (Fix Bundle A, 2026-12-13). The sitemap used
 * to reuse fetchPublicContent(), whose bulk fetch timed out under
 * free-tier memory pressure and silently produced a 23-URL sitemap
 * with no book pages. This dedicated query selects only slug +
 * timestamps per table; each segment is independent, so one failing
 * query cannot kill the others, and on total failure it falls back
 * to the seed-static entries so the sitemap never 500s. At build
 * time the real segments are attempted first with tight caps
 * (2026-12-13) so the deployed sitemap starts from live rows.
 * lastModified is the
 * row's real updated_at (touch trigger), then created_at, then a
 * fixed launch date only when both are missing.
 */
export interface SitemapEntry { path: string; lastModified: Date; }

const SITEMAP_FALLBACK_DATE = new Date('2026-12-11');

function sitemapDate(r: Row): Date {
  const raw = s(r.updated_at) || s(r.created_at);
  const d = raw ? new Date(raw) : null;
  return d && !Number.isNaN(d.getTime()) ? d : SITEMAP_FALLBACK_DATE;
}

function seedSitemapEntries(): SitemapEntry[] {
  const seed = seedDB();
  const entries: SitemapEntry[] = [];
  for (const c of seed.categories) entries.push({ path: `/category/${c.slug}`, lastModified: SITEMAP_FALLBACK_DATE });
  for (const b of seed.books) {
    if (b.status === 'published' && !b.demo) entries.push({ path: `/books/${b.slug}`, lastModified: SITEMAP_FALLBACK_DATE });
  }
  for (const a of seed.articles) {
    if (a.status !== 'published') continue;
    const d = a.date ? new Date(a.date) : null;
    entries.push({
      path: a.kind === 'review' ? `/reviews/${a.slug}` : `/articles/${a.slug}`,
      lastModified: d && !Number.isNaN(d.getTime()) ? d : SITEMAP_FALLBACK_DATE,
    });
  }
  return entries;
}

export async function fetchSitemapEntries(): Promise<SitemapEntry[]> {
  // Build-time (2026-12-13): attempt the real segments with tight
  // caps (1 attempt, 8s) so the deployed sitemap starts from live
  // rows instead of the seed list; seed-static entries remain the
  // fallback when the database is unreachable, so the build and the
  // sitemap never fail on a slow database.
  const bundle = await loadSnapshotBundle();
  // Route A: a failed sitemap segment falls back to its bundled
  // snapshot group, so the sitemap keeps every live URL during a
  // Supabase outage instead of shrinking to the seed list.
  const snapshotGroup = (name: string): SitemapEntry[] | null => {
    if (!bundle) return null;
    const snap = bundle.snapshot;
    const toEntries = (rows: Row[], toPath: (slug: string) => string, skipDemo = false) => rows
      .filter((row) => s(row.slug) && row.status === 'published' && !(skipDemo && Boolean(row.is_demo)))
      .map((row) => ({ path: toPath(s(row.slug)), lastModified: sitemapDate(row) }));
    if (name === 'sitemap:categories') return (snap.tables.categories || [])
      .filter((row: Row) => s(row.slug))
      .map((row: Row) => ({ path: `/category/${s(row.slug)}`, lastModified: sitemapDate(row) }));
    if (name === 'sitemap:books') return toEntries(snap.tables.books || [], (slug) => `/books/${slug}`, true);
    if (name === 'sitemap:articles') return toEntries(snap.tables.articles || [], (slug) => `/articles/${slug}`);
    if (name === 'sitemap:reviews') return toEntries(snap.tables.book_reviews || [], (slug) => `/reviews/${slug}`);
    return null;
  };
  const sb = getSupabase();
  if (!sb) {
    if (process.env.NODE_ENV === 'production')
      logQueryFailure({ query: 'supabase-client', route: 'sitemap', error: { code: 'CONFIG', message: 'Supabase env vars missing' } });
    const fromSnapshot = ['sitemap:categories', 'sitemap:books', 'sitemap:articles', 'sitemap:reviews']
      .flatMap((name) => snapshotGroup(name) ?? []);
    return fromSnapshot.length ? fromSnapshot : seedSitemapEntries();
  }
  // Each segment is independent and logs its own failure (route=
  // sitemap): one failed query never removes the other URL groups.
  const segmentOpts = process.env.NEXT_PHASE === 'phase-production-build'
    ? { attempts: 1, timeoutMs: 8000 }
    : {};
  const segment = async (
    name: string,
    run: (signal: AbortSignal) => PromiseLike<{ data: unknown; error: unknown }>,
    toPath: (slug: string) => string,
    skipDemo = false,
  ): Promise<SitemapEntry[] | null> => {
    const r = await safeSegment(name, 'sitemap', run, null, segmentOpts);
    if (r.failed) return snapshotGroup(name);
    return ((r.data || []) as Row[])
      .filter((row) => s(row.slug) && !(skipDemo && Boolean(row.is_demo)))
      .map((row) => ({ path: toPath(s(row.slug)), lastModified: sitemapDate(row) }));
  };
  const [cats, books, arts, revs] = await Promise.all([
    segment('sitemap:categories', (signal) => sb.from('categories').select('slug,updated_at,created_at').abortSignal(signal), (slug) => `/category/${slug}`),
    segment('sitemap:books', (signal) => sb.from('books').select('slug,updated_at,created_at,is_demo').eq('status', 'published').abortSignal(signal), (slug) => `/books/${slug}`, true),
    segment('sitemap:articles', (signal) => sb.from('articles').select('slug,updated_at,created_at').eq('status', 'published').abortSignal(signal), (slug) => `/articles/${slug}`),
    segment('sitemap:reviews', (signal) => sb.from('book_reviews').select('slug,updated_at,created_at').eq('status', 'published').abortSignal(signal), (slug) => `/reviews/${slug}`),
  ]);
  const parts = [cats, books, arts, revs];
  // Total failure: seed-static entries keep the sitemap valid.
  if (parts.every((p) => p === null)) return seedSitemapEntries();
  return parts.flatMap((p) => p ?? []);
}

/**
 * Route A whole-DB snapshot build (2026-12-21 preview). Used only
 * when Supabase is not configured at all, or as the build-time last
 * resort: the same mappers/settings/game parsing as the live
 * assembly, fed by bundled snapshot rows. The normal outage path
 * substitutes snapshot rows per failed segment inside
 * fetchPublicContentUncached instead, so live segments keep winning.
 */
function buildSnapshotDB(bundle: SnapshotBundle, variant: PublicVariant): DB {
  const snap = bundle.snapshot;
  const db = seedDB();
  db.categories = snapshotCategories(snap).map(mapCategory)
    .map((c) => ({ ...c, imageUrl: rw(bundle, c.imageUrl) }));
  const bookImgSlugs = new Set(snapshotImageSlugs(snap, 'books', 'cover_url').map((r: Row) => s(r.slug)));
  const artImgSlugs = new Set(snapshotImageSlugs(snap, 'articles', 'featured_image_url').map((r: Row) => s(r.slug)));
  const revImgSlugs = new Set(snapshotImageSlugs(snap, 'book_reviews', 'featured_image_url').map((r: Row) => s(r.slug)));
  const extMap = (rows: Row[], field: string) => new Map(rows
    .map((r: Row) => [s(r.slug), rw(bundle, s(r[field]))] as const)
    .filter(([, u]) => Boolean(u)));
  const bookExtMap = extMap(snapshotExternalImages(snap, 'books', 'cover_url'), 'cover_url');
  const artExtMap = extMap(snapshotExternalImages(snap, 'articles', 'featured_image_url'), 'featured_image_url');
  const revExtMap = extMap(snapshotExternalImages(snap, 'book_reviews', 'featured_image_url'), 'featured_image_url');
  db.books = snapshotBooks(snap).map(mapBook).filter((b) => !b.demo)
    .map((b) => ({ ...b, coverUrl: bookExtMap.get(b.slug) ?? (bookImgSlugs.has(b.slug) ? rw(bundle, `/api/img/book/${b.slug}`) : '') }));
  const slugById = new Map(db.books.map((b) => [b.id, b.slug]));
  const guides = snapshotArticles(snap).map(mapArticle)
    .map((a) => ({ ...a, featuredImage: artExtMap.get(a.slug) ?? (artImgSlugs.has(a.slug) ? rw(bundle, `/api/img/article/${a.slug}`) : ''), pinImage: rw(bundle, normalizeImgUrl(a.pinImage)) }));
  const reviews = snapshotReviews(snap).map((r: Row) => mapReview(r, slugById))
    .filter((a) => !a.slug.startsWith('review-demo-'))
    .map((a) => ({ ...a, featuredImage: revExtMap.get(a.slug) ?? (revImgSlugs.has(a.slug) ? rw(bundle, `/api/img/review/${a.slug}`) : ''), pinImage: rw(bundle, normalizeImgUrl(a.pinImage)) }));
  db.articles = [...guides, ...reviews];
  const settingsRows = [...snapshotSettingsBase(snap, PRODUCT_SETTING_KEYS)];
  if (variant === 'products') {
    for (const key of PRODUCT_SETTING_KEYS) {
      const row = snapshotSettingsRow(snap, key);
      if (row) settingsRows.push(row);
    }
  }
  if (settingsRows.length) applySettings(db, settingsRows);
  db.wildwayAds = db.wildwayAds.map((a) => a.imageUrl?.startsWith('data:')
    ? { ...a, imageUrl: rw(bundle, `/api/img/setting/wildwayAds/${encodeURIComponent(a.id)}`) }
    : { ...a, imageUrl: rw(bundle, normalizeImgUrl(a.imageUrl || '')) });
  if (variant === 'products') {
    db.capybaraProducts = db.capybaraProducts.map((x) => x.imageUrl?.startsWith('data:')
      ? { ...x, imageUrl: rw(bundle, `/api/img/setting/capybaraProducts/${encodeURIComponent(x.id)}`) }
      : { ...x, imageUrl: rw(bundle, normalizeImgUrl(x.imageUrl || '')) });
  }
  const game = snapshotGame(snap);
  db.gamePages = game.pages.map(mapGamePage)
    .map((p) => ({ ...p, svgUrl: rw(bundle, p.svgUrl), thumbUrl: rw(bundle, p.thumbUrl) }));
  db.gameCategories = game.categories.map(mapGameCategory);
  db.gameParentLinks = game.parentLinks.map(mapGameParentLink);
  db.gameSettings = parseGameSettings(game.settingsValue);
  return db;
}

/* Reliability fix 2026-12-12: Supabase (Nano) intermittently times out
 * individual queries under concurrent load. Previously one timed-out
 * subquery on a cold cache silently produced empty books/products and
 * 404 book pages for visitors. Each query now retries with backoff, and
 * queries run in two smaller batches to reduce concurrent pressure.
 * Production-stability hardening 2026-12-13: every segment runs via
 * safeSegment() (lib/data-resilience.mjs) — failures are logged with a
 * category and degrade only their own segment, never the whole page. */

async function fetchPublicContentUncached(variant: PublicVariant): Promise<{ db: DB; complete: boolean }> {
  const seed = seedDB();
  // Build-time real-data fetch (2026-12-13): the build used to return
  // seed immediately, so every deploy started from empty HTML and
  // depended on ISR regeneration succeeding against a timeout-prone
  // free-tier database (in-memory caches do not survive deploys, so
  // there was no last-good copy to fall back on). The build now
  // attempts the real fetch with tight caps — 1 attempt, 8s per
  // query, same per-segment partial serving as runtime — and never
  // throws: segments that fail fall back to seed, so deployed pages
  // start populated whenever the database answers at build time.
  // Worst case is bounded (~8s per parallel batch) and the result
  // is shared via publicCaches/inflight dedupe across pages in the
  // same build process, keeping generation well under 60s/page.
  const isBuild = process.env.NEXT_PHASE === 'phase-production-build';
  // Build attempts (2026-12-14): 2×20s so a slow-but-alive database
  // still prerenders full shelves; segments run in parallel inside
  // the 60s page budget. If both attempts fail, the build fail-safe
  // above stops the deploy instead of shipping empty shelves.
  const buildOpts = { attempts: 2, timeoutMs: 20000 };
  // Route A (2026-12-21 preview): bundled snapshot bundle for the
  // per-segment substitution below + media rewriting. Null in the
  // browser, where behavior stays exactly as before.
  const bundle = await loadSnapshotBundle();
  const snapSub = <T extends { failed: boolean; source: string; data: unknown }>(r: T, rows: unknown): T =>
    (bundle && r.failed && r.source === 'none' && rows
      ? { ...r, data: rows, source: 'snapshot' }
      : r) as T;
  const sb = getSupabase();
  if (!sb) {
    if (process.env.NODE_ENV === 'production')
      logQueryFailure({ query: 'supabase-client', route: variant, error: { code: 'CONFIG', message: 'Supabase env vars missing' } });
    return { db: bundle ? buildSnapshotDB(bundle, variant) : seed, complete: false };
  }
  const stale = publicCaches[variant]?.db;
  try {
    // Reliability v2: the heavy product settings (tshirts/hoodies/supplies
    // JSON with base64 artwork) are fetched one key at a time so a single
    // slow row cannot time out the whole settings query and blank the
    // product pages (observed 2026-12-12 on /t-shirts/women).
    const settingsBaseRun = (signal: AbortSignal) => sb.from('site_settings').select(PUBLIC_COLUMNS.settings)
      .eq('is_secret', false).not('key', 'in', `(${PRODUCT_SETTING_KEYS.join(',')})`).abortSignal(signal);
    // Last-Good Cache preview hooks (2026-12-13), OFF unless the
    // env vars are set (never set in production): simulate a books
    // segment database failure/slowness so the last-good + render
    // guard behavior can be proven end-to-end. FAIL returns a
    // statement-timeout error without touching the network (also
    // bypasses the Data Cache, exercising the guard); DELAY_MS
    // stalls the real query past the attempt cap (exercising
    // abort + Data Cache stale serving).
    const booksRun = (signal: AbortSignal) => {
      if (process.env.TCBE_SIMULATE_BOOKS_FAIL === '1')
        return Promise.resolve({ data: null, error: { code: '57014', message: 'simulated statement timeout (TCBE_SIMULATE_BOOKS_FAIL)' } });
      const q = sb.from('books').select(PUBLIC_COLUMNS.books).eq('status', 'published')
        .order('created_at', { ascending: false }).abortSignal(signal);
      const delayMs = Number(process.env.TCBE_SIMULATE_BOOKS_DELAY_MS || 0);
      if (delayMs > 0) return (async () => { await new Promise((r) => setTimeout(r, delayMs)); return q; })();
      return q;
    };
    const [catsRaw, booksRaw, settingsBaseRaw] = await Promise.all([
      segmentWithLastGood(lastGood, 'categories', variant, (signal) => sb.from('categories').select(PUBLIC_COLUMNS.categories).order('created_at').abortSignal(signal), [] as Row[], isBuild ? buildOpts : {}),
      // Last-Good Cache (2026-12-13): core attempts 3 → 2 with
      // abort-on-timeout (no zombie queries) + jittered backoff.
      // The last-good layers, not extra retries, now carry a
      // distressed regeneration. Build caps unchanged.
      segmentWithLastGood(lastGood, 'books', variant, booksRun, [] as Row[], isBuild ? buildOpts : { attempts: 2 }),
      segmentWithLastGood(lastGood, 'settings-base', variant, settingsBaseRun, [] as Row[], isBuild ? buildOpts : {}),
    ]);
    // Route A substitution: a segment that failed with no last-good
    // copy anywhere serves its bundled snapshot rows (source
    // 'snapshot', failed stays true so the cycle never earns the
    // fresh TTL and the next request retries the database).
    const cats = snapSub(catsRaw, bundle ? snapshotCategories(bundle.snapshot) : null);
    const books = snapSub(booksRaw, bundle ? snapshotBooks(bundle.snapshot) : null);
    const settingsBase = snapSub(settingsBaseRaw, bundle ? snapshotSettingsBase(bundle.snapshot, PRODUCT_SETTING_KEYS) : null);
    let settings: { data: Row[] | null; error: unknown } = { data: settingsBase.data, error: settingsBase.failed && settingsBase.source === 'none' ? settingsBase.error : null };
    let capybaraRowFailed = false;
    let capybaraRowArrived = false;
    if (variant === 'products') {
      const productRows: Row[] = [];
      let productError: unknown = null;
      // Fetch heavy product rows in parallel (sequential fetches made ISR
      // regeneration slow enough to keep failing under DB memory
      // pressure, 2026-12-12). The capybaraProducts row carries MBs of
      // base64 artwork; under the free-tier distress of 2026-12-14 the
      // row fetch exceeded 60s, so the 10s cap (and the 8s build cap)
      // could never succeed: the build prerendered an empty Capybara
      // page and every regeneration failed the guard, pinning the
      // empty page. Product rows now get one 45s attempt at build
      // (shared/deduped across pages, inside the 60s page budget) and
      // 2×30s at runtime so a cold instance can actually obtain its
      // first good copy; last-good serving carries later distress.
      // Durable cure remains slimming the row (media URLs instead of
      // inline base64), tracked separately.
      const productResults = (await Promise.all(PRODUCT_SETTING_KEYS.map((key) =>
        segmentWithLastGood(lastGood, `settings:${key}`, variant, (signal) => sb.from('site_settings').select(PUBLIC_COLUMNS.settings).eq('key', key).abortSignal(signal).maybeSingle(), null as Row | null, isBuild ? { attempts: 2, timeoutMs: 30000 } : { attempts: 2, timeoutMs: 30000 }))))
        .map((r, i) => snapSub(r, bundle ? snapshotSettingsRow(bundle.snapshot, PRODUCT_SETTING_KEYS[i]) : null));
      productResults.forEach((r, i) => {
        // A row served from last-good counts as arrived (2026-12-13):
        // only a failure with no copy anywhere is degradation.
        if (r.failed && r.source === 'none') {
          productError = r.error;
          if (PRODUCT_SETTING_KEYS[i] === 'capybaraProducts') capybaraRowFailed = true;
        } else if (r.data) productRows.push(r.data as Row);
      });
      capybaraRowArrived = productRows.some((r) => r.key === 'capybaraProducts');
      settings = {
        data: [...((settingsBase.data as Row[] | null) || []), ...productRows],
        // A failed capybaraProducts fetch IS degradation (2026-12-12
        // night): treating it as "no products" cached an empty
        // Capybara Picks shelf. It stays fatal via productsDown below.
        // A settingsBase failure alone is NOT fatal (2026-12-13):
        // seed settings merged with any arrived rows serve instead,
        // so a fresh post-deploy instance no longer throws and pins
        // ISR to the empty seed page. Legacy-key failures stay
        // non-fatal (migration sources only).
        error: capybaraRowFailed && !capybaraRowArrived ? productError : null,
      };
    }
    const [artsRaw, revsRaw, bookImgsRaw, artImgsRaw, revImgsRaw, bookExtRaw, artExtRaw, revExtRaw] = await Promise.all([
      segmentWithLastGood(lastGood, 'articles', variant, (signal) => sb.from('articles').select(PUBLIC_COLUMNS.articles).eq('status', 'published').order('created_at', { ascending: false }).abortSignal(signal), [] as Row[], isBuild ? buildOpts : { attempts: 2 }),
      segmentWithLastGood(lastGood, 'reviews', variant, (signal) => sb.from('book_reviews').select(PUBLIC_COLUMNS.reviews).eq('status', 'published').order('created_at', { ascending: false }).abortSignal(signal), [] as Row[], isBuild ? buildOpts : {}),
      // Which rows have artwork (slug only — fast, no base64 transfer).
      segmentWithLastGood(lastGood, 'book-images', variant, (signal) => sb.from('books').select('slug').eq('status', 'published').not('cover_url', 'is', null).neq('cover_url', '').abortSignal(signal), [] as Row[], isBuild ? buildOpts : {}),
      segmentWithLastGood(lastGood, 'article-images', variant, (signal) => sb.from('articles').select('slug').eq('status', 'published').not('featured_image_url', 'is', null).neq('featured_image_url', '').abortSignal(signal), [] as Row[], isBuild ? buildOpts : {}),
      segmentWithLastGood(lastGood, 'review-images', variant, (signal) => sb.from('book_reviews').select('slug').eq('status', 'published').not('featured_image_url', 'is', null).neq('featured_image_url', '').abortSignal(signal), [] as Row[], isBuild ? buildOpts : {}),
      // Storage phase 2: rows whose artwork already lives at an
      // external URL (Supabase Storage) — slug + URL only, light.
      // These URLs are served directly; only database-served
      // artwork goes through the /api/img proxy.
      segmentWithLastGood(lastGood, 'book-images-external', variant, (signal) => sb.from('books').select('slug,cover_url').eq('status', 'published').like('cover_url', 'http%').abortSignal(signal), [] as Row[], isBuild ? buildOpts : {}),
      segmentWithLastGood(lastGood, 'article-images-external', variant, (signal) => sb.from('articles').select('slug,featured_image_url').eq('status', 'published').like('featured_image_url', 'http%').abortSignal(signal), [] as Row[], isBuild ? buildOpts : {}),
      segmentWithLastGood(lastGood, 'review-images-external', variant, (signal) => sb.from('book_reviews').select('slug,featured_image_url').eq('status', 'published').like('featured_image_url', 'http%').abortSignal(signal), [] as Row[], isBuild ? buildOpts : {}),
    ]);
    const arts = snapSub(artsRaw, bundle ? snapshotArticles(bundle.snapshot) : null);
    const revs = snapSub(revsRaw, bundle ? snapshotReviews(bundle.snapshot) : null);
    const bookImgs = snapSub(bookImgsRaw, bundle ? snapshotImageSlugs(bundle.snapshot, 'books', 'cover_url') : null);
    const artImgs = snapSub(artImgsRaw, bundle ? snapshotImageSlugs(bundle.snapshot, 'articles', 'featured_image_url') : null);
    const revImgs = snapSub(revImgsRaw, bundle ? snapshotImageSlugs(bundle.snapshot, 'book_reviews', 'featured_image_url') : null);
    const bookExt = snapSub(bookExtRaw, bundle ? snapshotExternalImages(bundle.snapshot, 'books', 'cover_url') : null);
    const artExt = snapSub(artExtRaw, bundle ? snapshotExternalImages(bundle.snapshot, 'articles', 'featured_image_url') : null);
    const revExt = snapSub(revExtRaw, bundle ? snapshotExternalImages(bundle.snapshot, 'book_reviews', 'featured_image_url') : null);
    // Record this cycle's segment outcomes for detail-page 404
    // protection (segmentDegraded) before any return path below.
    for (const [name, r] of [['books', books], ['articles', arts], ['categories', cats], ['reviews', revs]] as const)
      lastCycleStatus[name] = { failed: r.failed, source: r.source, at: Date.now() };
    // Partial serving (2026-12-13): build the DB from whatever
    // queries succeeded. The old rule threw whenever categories,
    // books, OR settings errored; on a fresh post-deploy instance
    // (no stale copy) that pinned ISR to the empty build-time seed
    // page for many minutes while regeneration kept failing.
    //
    // Last-Good Cache render guard (2026-12-13): a segment counts
    // as "down" only when it FAILED and no last-good copy exists in
    // any layer (registry snapshot, or a stale whole-DB copy that
    // actually contains that segment). A successful-but-empty
    // result is NOT down — a genuinely empty catalog renders empty
    // legitimately and no fake content is substituted.
    //  - books down → throw: an empty "Latest Coloring Books"
    //    shelf must never be rendered or ISR-cached while the
    //    database holds books (the 2026-12-13 empty-shelf bug:
    //    books timed out, articles succeeded, the partial render
    //    cached an empty shelf for 300 s).
    //  - books AND articles both down → throw (materially empty).
    //  - products variant lost its capybaraProducts row with no
    //    copy anywhere → throw (empty Capybara shelf protection).
    // Throwing makes ISR keep serving the previous good page; the
    // next regeneration retries against a recovering database.
    // Route A: a snapshot-served segment counts as having a good
    // copy (the bundled rows are real published content), so the
    // render guard below throws only when no layer — live,
    // last-good, stale, or snapshot — can supply the segment. At
    // build time this also lets a Route A deploy prerender real
    // shelves from the snapshot instead of failing the build.
    const booksHasGood = !books.failed || books.source === 'last-good' || isSnapshotSource(books) || Boolean(stale?.books?.length);
    const artsHasGood = !arts.failed || arts.source === 'last-good' || isSnapshotSource(arts) || Boolean(stale?.articles?.length);
    const catsHasGood = !cats.failed || cats.source === 'last-good' || isSnapshotSource(cats) || Boolean(stale?.categories?.length);
    const booksDown = books.failed && !booksHasGood;
    // Categories down with no copy anywhere would make every
    // category page 404 (QA finding 2026-12-13: all 5 category
    // pages stuck empty/404-prone during DB distress). Throw so
    // ISR preserves the previous good category pages instead.
    const catsDown = cats.failed && !catsHasGood;
    const coreDown = booksDown || catsDown || (books.failed && arts.failed && !artsHasGood);
    const productsDown = variant === 'products' && capybaraRowFailed && !capybaraRowArrived
      && !stale?.capybaraProducts?.length;
    // Build fail-safe (2026-12-14): at build time a down core or
    // products segment must FAIL the build instead of prerendering
    // empty shelves from seed — the QA-fix deploy shipped an empty
    // Capybara page that way while the database was distressed, and
    // ISR then preserved the empty page. A failed build keeps the
    // previous good deployment live; redeploy once the database
    // answers again.
    if (coreDown || productsDown) {
      // A stale whole-DB copy is usable only if it actually covers
      // the down segments (never serve a books-empty stale copy).
      const staleUsable = Boolean(stale
        && (!booksDown || stale.books?.length)
        && (!productsDown || stale.capybaraProducts?.length));
      if (staleUsable && !isBuild) return { db: stale!, complete: false };
      // No good copy anywhere: fail the render so ISR keeps the
      // last good page instead of caching an empty shelf / false
      // 404s. Marked so the catch below rethrows instead of
      // returning an unusable stale copy.
      const guardError = new Error('public content degraded: supabase query timeout') as Error & { lastGoodGuard?: boolean };
      guardError.lastGoodGuard = true;
      throw guardError;
    }
    // Shelf observability: which layer supplied the books on this
    // regeneration, and how old that copy is.
    logSegmentStatus({
      segment: 'shelf:books',
      status: books.failed ? 'fallback' : 'ok',
      source: (books.failed ? (isSnapshotSource(books) ? 'last-good' : books.source === 'last-good' ? 'last-good' : 'none') : 'db') as 'db' | 'last-good' | 'none',
      cacheAgeMs: books.cacheAgeMs,
      route: variant,
    });
    // During the Vercel build, non-core segments build with whatever
    // arrived (60s/page limit, observed 2026-12-12) and ISR
    // revalidates with fresh data within a minute; core/products
    // segments are guarded above and fail the build when down.
    const db = seed;
    // Per-segment fallback (Last-Good Cache, 2026-12-13): segment
    // data is already the fresh rows on success or the segment's
    // own last-good rows on failure (segmentWithLastGood). The
    // stale whole-DB copy remains a final fallback for segments
    // with no registry copy yet.
    if ((!cats.failed || cats.source === 'last-good' || isSnapshotSource(cats)) && cats.data?.length)
      db.categories = cats.data.map(mapCategory).map((c) => ({ ...c, imageUrl: rw(bundle, c.imageUrl) }));
    else if (cats.failed && stale) db.categories = stale.categories;
    // Trust the database for books/articles/reviews, even when empty.
    // Safety net: legacy demo-flagged rows never reach public pages.
    const bookImgSlugs = new Set((bookImgs.data || []).map((r: Row) => s(r.slug)));
    // Comparisons-thumbnails root cause (QA 2026-12-13): coverUrl
    // is gated on the book-images slug segment; when that segment
    // failed, every cover blanked to a placeholder box even though
    // the books segment succeeded. The registry now serves the
    // last-good slug set; if no copy exists anywhere, fall back to
    // the optimistic proxy URL — the image route serves the real
    // cover when one exists and CardImage placeholders only on a
    // genuine 404, so real covers are never blanked by a timeout.
    const bookImgUnknown = bookImgs.failed && bookImgs.source === 'none';
    // External artwork URLs (Storage phase 2) win over the proxy.
    // Route A: staged Storage URLs render as /media/... and staged
    // proxy references resolve to their static file, so public
    // pages stop depending on Supabase Storage/DB for artwork.
    const extMap = (rows: Row[] | null | undefined, field: string) => new Map((rows || [])
      .map((r: Row) => [s(r.slug), rw(bundle, s(r[field]))] as const)
      .filter(([, u]) => /^https?:\/\//i.test(u) || u.startsWith('/media/')));
    const bookExtMap = extMap(bookExt.data, 'cover_url');
    const artExtMap = extMap(artExt.data, 'featured_image_url');
    const revExtMap = extMap(revExt.data, 'featured_image_url');
    if (!books.failed || books.source === 'last-good' || isSnapshotSource(books)) {
      db.books = (books.data || []).map(mapBook).filter((b) => !b.demo)
        .map((b) => ({ ...b, coverUrl: bookExtMap.get(b.slug) ?? (bookImgUnknown || bookImgSlugs.has(b.slug) ? rw(bundle, `/api/img/book/${b.slug}`) : '') }));
    } else if (stale) {
      db.books = stale.books;
    }
    const slugById = new Map(db.books.map((b) => [b.id, b.slug]));
    const artImgSlugs = new Set((artImgs.data || []).map((r: Row) => s(r.slug)));
    const revImgSlugs = new Set((revImgs.data || []).map((r: Row) => s(r.slug)));
    const artImgUnknown = artImgs.failed && artImgs.source === 'none';
    const revImgUnknown = revImgs.failed && revImgs.source === 'none';
    const guides = (arts.data || []).map(mapArticle)
      .map((a) => ({ ...a, featuredImage: artExtMap.get(a.slug) ?? (artImgUnknown || artImgSlugs.has(a.slug) ? rw(bundle, `/api/img/article/${a.slug}`) : ''), pinImage: normalizeImgUrl(a.pinImage) }))
      .map((a) => ({ ...a, pinImage: rw(bundle, a.pinImage) }));
    const reviews = (revs.data || []).map((r: Row) => mapReview(r, slugById))
      .filter((a) => !a.slug.startsWith('review-demo-'))
      .map((a) => ({ ...a, featuredImage: revExtMap.get(a.slug) ?? (revImgUnknown || revImgSlugs.has(a.slug) ? rw(bundle, `/api/img/review/${a.slug}`) : ''), pinImage: normalizeImgUrl(a.pinImage) }))
      .map((a) => ({ ...a, pinImage: rw(bundle, a.pinImage) }));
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
    db.articles = [...refreshedGuides, ...pendingSeed.map((a) => ({ ...a, featuredImage: rw(bundle, a.featuredImage), pinImage: rw(bundle, a.pinImage), content: rwText(bundle, a.content) })), ...reviews];
    // Articles failed with no registry copy (partial serving): a
    // stale article list beats an empty blog until the next cycle.
    // When the registry supplied last-good rows, guides above
    // already carry them.
    if (arts.failed && arts.source === 'none' && stale) db.articles = stale.articles;
    // Settings: applySettings merges arrived rows over the seed
    // settings already in db, so a settingsBase failure serves seed
    // settings plus any product rows that did arrive.
    if (settings.data?.length) applySettings(db, settings.data);
    // Wildway ad artwork: inline base64 (if an Admin upload ever
    // stored one) becomes a CDN-cached proxy URL in HTML, exactly
    // like capybara artwork; /images/... and Storage URLs pass
    // through normalized.
    db.wildwayAds = db.wildwayAds.map((a) => a.imageUrl?.startsWith('data:')
      ? { ...a, imageUrl: rw(bundle, `/api/img/setting/wildwayAds/${encodeURIComponent(a.id)}`) }
      : { ...a, imageUrl: rw(bundle, normalizeImgUrl(a.imageUrl || '')) });
    // Coloring game (Play & Color, 2026-12-18): light tables, own
    // last-good + bundled starter fallback — a game-table failure
    // (including "SQL not run yet") never degrades the rest of the
    // site, and the game never renders blank (lib/coloring-game/data.ts).
    const game = await fetchGameContent();
    db.gamePages = game.pages;
    db.gameCategories = game.categories;
    db.gameParentLinks = game.parentLinks;
    db.gameSettings = game.settings;
    if (variant === 'products') {
      // Replace base64 artwork with CDN-cached proxy URLs in HTML.
      const proxify = <T extends { id: string; imageUrl: string }>(items: T[], key: string): T[] =>
        items.map((x) => x.imageUrl?.startsWith('data:')
          ? { ...x, imageUrl: rw(bundle, `/api/img/setting/${key}/${encodeURIComponent(x.id)}`) }
          : { ...x, imageUrl: rw(bundle, normalizeImgUrl(x.imageUrl || '')) });
      db.capybaraProducts = proxify(db.capybaraProducts, 'capybaraProducts');
    }
    // complete = every segment answered fresh this cycle; only a
    // complete cycle earns the whole-DB TTL timestamp (see
    // fetchPublicContent quality guard).
    const complete = [cats, books, settingsBase, arts, revs, bookImgs, artImgs, revImgs, bookExt, artExt, revExt]
      .every((r) => !r.failed) && !capybaraRowFailed;
    return { db, complete };
  } catch (e) {
    // Render-guard throws must reach ISR (previous good page is
    // preserved) and must fail the build (previous good deployment
    // is preserved); never mask them with an unusable stale copy
    // or the seed fallback.
    if ((e as { lastGoodGuard?: boolean })?.lastGoodGuard) throw e;
    if (stale) return { db: stale, complete: false };
    // Route A: at build time the bundled snapshot beats the seed
    // fallback, so a deploy built during a Supabase outage still
    // prerenders the real catalog.
    if (process.env.NEXT_PHASE === 'phase-production-build')
      return { db: bundle ? buildSnapshotDB(bundle, variant) : seed, complete: false };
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
// Chrome resilience (Fix Bundle A, 2026-12-13): the header/footer
// fetch used to run once with no retry, so a single Supabase timeout
// under free-tier pressure silently dropped the footer social links
// and category names. Both queries now retry (2 attempts, 6s cap),
// and the last good chrome is cached in-module: on error the stale
// copy is served, and seed is used only when nothing was ever
// fetched successfully.
let chromeCache: { at: number; db: DB } | null = null;

export async function fetchPublicChrome(): Promise<DB> {
  const seed = seedDB();
  seed.books = []; seed.articles = []; seed.capybaraProducts = [];
  // Route A: server-side chrome falls back to snapshot categories +
  // settings during an outage; in the browser bundle is null and the
  // last-good/seed behavior below is unchanged.
  const bundle = await loadSnapshotBundle();
  const snapshotChrome = (): DB | null => {
    if (!bundle) return null;
    const db = seedDB();
    db.books = []; db.articles = []; db.capybaraProducts = [];
    db.categories = snapshotCategories(bundle.snapshot).map(mapCategory)
      .map((c) => ({ ...c, imageUrl: rw(bundle, c.imageUrl) }));
    const rows = snapshotSettingsBase(bundle.snapshot, PRODUCT_SETTING_KEYS)
      .filter((r: Row) => r.key !== 'dashboardPanels' && r.key !== 'wildwayAds');
    if (rows.length) applySettings(db, rows);
    return db;
  };
  const sb = getSupabase();
  if (!sb) return chromeCache?.db ?? snapshotChrome() ?? seed;
  if (chromeCache && Date.now() - chromeCache.at < PUBLIC_TTL_MS) return chromeCache.db;
  try {
    const [cats, settings] = await Promise.all([
      safeSegment('categories', 'chrome', (signal) => sb.from('categories').select(PUBLIC_COLUMNS.categories).order('created_at').abortSignal(signal), [] as Row[]),
      safeSegment('settings', 'chrome', (signal) => sb.from('site_settings').select(PUBLIC_COLUMNS.settings)
        .eq('is_secret', false).not('key', 'in', '(capybaraProducts,hoodies,supplies,dashboardPanels,wildwayAds)').abortSignal(signal), [] as Row[]),
    ]);
    // Settings carry the footer social links: if that query failed,
    // stale chrome beats a seed footer with no links.
    if (settings.failed && chromeCache) return chromeCache.db;
    const db = seed;
    if (!cats.failed && cats.data?.length) db.categories = cats.data.map(mapCategory)
      .map((c) => ({ ...c, imageUrl: rw(bundle, c.imageUrl) }));
    else if (cats.failed && chromeCache) db.categories = chromeCache.db.categories;
    else if (cats.failed && bundle) db.categories = snapshotCategories(bundle.snapshot).map(mapCategory)
      .map((c) => ({ ...c, imageUrl: rw(bundle, c.imageUrl) }));
    if (!settings.failed && settings.data?.length) applySettings(db, settings.data);
    else if (settings.failed && bundle) {
      const rows = snapshotSettingsBase(bundle.snapshot, PRODUCT_SETTING_KEYS)
        .filter((r: Row) => r.key !== 'dashboardPanels' && r.key !== 'wildwayAds');
      if (rows.length) applySettings(db, rows);
    }
    if (!settings.failed) chromeCache = { at: Date.now(), db };
    return db;
  } catch {
    return chromeCache?.db ?? snapshotChrome() ?? seed;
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
  // 2026-12-14: the 8s cap with no retry made the dashboard show false
  // zero counts whenever the Nano instance had a slow moment (QA D10).
  // Admin reads run in the browser, so a 20s cap with one retry on
  // timeout/error is safe and lands in a fast window almost always.
  const timedOnce = (run: () => PromiseLike<AdminResult>): Promise<AdminResult> => Promise.race([
    Promise.resolve(run()).catch((e) => ({ data: null, error: { message: String(e) } })),
    new Promise<AdminResult>((resolve) => setTimeout(
      () => resolve({ data: null, error: { message: 'query timed out after 20s' } }), 20000)),
  ]);
  const timed = async (run: () => PromiseLike<AdminResult>): Promise<AdminResult> => {
    const first = await timedOnce(run);
    if (!first.error) return first;
    await new Promise((r) => setTimeout(r, 600));
    return timedOnce(run);
  };
  const q = (t: string, cols = '*') => timed(() => sb.from(t).select(cols).order('created_at', { ascending: false }) as PromiseLike<AdminResult>);
  const ADMIN_BOOK_COLS = `${PUBLIC_COLUMNS.books},interior_images`;
  // Admin keeps the full body: the editor edits `content` and syncDiff
  // writes it back, so the admin read must not use the light public set.
  const ADMIN_ARTICLE_COLS = `${PUBLIC_COLUMNS.articles},content`;
  // Removed admin sections (owner decision 2026-12-12): Book Reviews,
  // Affiliate Links, Pinterest Manager, Newsletter and Comments are no
  // longer loaded into the admin, keeping admin reads light. The public
  // fetch still reads published reviews for the /reviews page.
  const [cats, books, arts, settingsBase] = await Promise.all([
    timed(() => sb.from('categories').select(PUBLIC_COLUMNS.categories).order('created_at') as PromiseLike<AdminResult>),
    q('books', ADMIN_BOOK_COLS), q('articles', ADMIN_ARTICLE_COLS),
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
  const [bookImgs, artImgs, bookExtImgs, artExtImgs, draftBookImgs, draftArtImgs] = await Promise.all([
    timed(() => sb.from('books').select('slug').not('cover_url', 'is', null).neq('cover_url', '') as PromiseLike<AdminResult>),
    timed(() => sb.from('articles').select('slug').not('featured_image_url', 'is', null).neq('featured_image_url', '') as PromiseLike<AdminResult>),
    // Storage phase 2: external artwork URLs must survive the admin
    // load verbatim, or re-opening Edit would show (and a later save
    // could persist) the /api/img proxy path instead of Storage.
    timed(() => sb.from('books').select('slug,cover_url').like('cover_url', 'http%') as PromiseLike<AdminResult>),
    timed(() => sb.from('articles').select('slug,featured_image_url').like('featured_image_url', 'http%') as PromiseLike<AdminResult>),
    timed(() => sb.from('books').select('slug,cover_url').neq('status', 'published') as PromiseLike<AdminResult>),
    timed(() => sb.from('articles').select('slug,featured_image_url,pin_image_url').neq('status', 'published') as PromiseLike<AdminResult>),
  ]);
  // Improvement 11: analytics are aggregated server-side via the
  // analytics_summary RPC (lib/analytics.ts) — the admin content load no
  // longer downloads raw events (the old latest-1000 window is gone).
  const [media, users, roles, activity] =
    await Promise.all([
      q('media_files', 'id,name,folder,alt_text,size_bytes,mime_type,created_at'), q('users'),
      timed(() => sb.from('roles').select('*').order('created_at') as PromiseLike<AdminResult>),
      timed(() => sb.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(100) as PromiseLike<AdminResult>),
    ]);
  const firstError = [cats, books, arts, settings].find((r) => r.error);
  if (firstError?.error) throw new Error(`Supabase read failed: ${firstError.error.message}. Has schema.sql been run once in the SQL Editor?`);
  const db = seed;
  if (cats.data?.length) db.categories = cats.data.map(mapCategory);
  const bookImgSlugs = new Set((bookImgs.data || []).map((r: Row) => s(r.slug)));
  const bookExtMap = new Map((bookExtImgs.data || []).map((r: Row) => [s(r.slug), s(r.cover_url)] as const).filter(([, u]) => /^https?:\/\//i.test(u)));
  const artExtMap = new Map((artExtImgs.data || []).map((r: Row) => [s(r.slug), s(r.featured_image_url)] as const).filter(([, u]) => /^https?:\/\//i.test(u)));
  const draftBookCover = new Map((draftBookImgs.data || []).map((r: Row) => [s(r.slug), s(r.cover_url)]));
  db.books = (books.data || []).map(mapBook).map((b) => ({
    ...b,
    coverUrl: b.status === 'published'
      ? (bookExtMap.get(b.slug) ?? (bookImgSlugs.has(b.slug) ? `/api/img/book/${b.slug}` : ''))
      : (draftBookCover.get(b.slug) || ''),
  }));
  const artImgSlugs = new Set((artImgs.data || []).map((r: Row) => s(r.slug)));
  const draftArtImg = new Map((draftArtImgs.data || []).map((r: Row) => [s(r.slug), r]));
  db.articles = (arts.data || []).map(mapArticle).map((a) => ({
    ...a,
    featuredImage: a.status === 'published'
      ? (artExtMap.get(a.slug) ?? (artImgSlugs.has(a.slug) ? `/api/img/article/${a.slug}` : ''))
      : s(draftArtImg.get(a.slug)?.featured_image_url),
    pinImage: a.status === 'published' ? a.pinImage : s(draftArtImg.get(a.slug)?.pin_image_url),
  }));
  db.media = (media.data || []).map((r: Row) => ({ ...mapMedia(r), dataUrl: `/api/img/media/${r.id}` }));
  const roleById = new Map((roles.data || []).map((r: Row) => [r.id, r.name]));
  db.users = (users.data || []).map((r: Row): AdminUser => ({
    id: r.id, name: s(r.display_name) || s(r.email), email: s(r.email),
    role: (roleById.get(r.role_id) as AdminUser['role']) || 'Author', status: r.status || 'active',
  }));
  db.events = []; // Supabase mode: analytics come from analytics_summary RPC
  db.activity = (activity.data || []).map((r: Row) => ({ id: r.id, text: s(r.action), date: s(r.created_at) }));
  if (settings.data?.length) applySettings(db, settings.data);
  const proxify = <T extends { id: string; imageUrl: string; status: string }>(items: T[], key: string): T[] =>
    items.map((x) => x.status === 'published' && x.imageUrl?.startsWith('data:')
      ? { ...x, imageUrl: `/api/img/setting/${key}/${encodeURIComponent(x.id)}` }
      : { ...x, imageUrl: normalizeImgUrl(x.imageUrl || '') });
  db.capybaraProducts = proxify(db.capybaraProducts, 'capybaraProducts');
  db.wildwayAds = proxify(db.wildwayAds, 'wildwayAds');
  // Coloring game admin data (2026-12-18): tolerant load — when the
  // game SQL has not been run yet, Admin shows the starter set with
  // an honest "SQL not run" notice instead of failing the panel.
  const game = await fetchAdminGame();
  db.gamePages = game.pages;
  db.gameCategories = game.categories;
  db.gameParentLinks = game.parentLinks;
  db.gameSettings = game.settings;
  db.gameSqlMissing = game.sqlMissing;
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
  categoryIdBySlug?: Map<string, string>;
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
function mediaToRow(m: MediaFile): Row {
  return withId({ name: m.name, folder: m.folder, storage_path: m.dataUrl?.startsWith('http') ? m.dataUrl : m.name,
    url: m.dataUrl?.startsWith('/api/img/') ? undefined : (m.dataUrl || null), alt_text: m.alt || null, mime_type: m.type || null, size_bytes: m.size || null }, m.id);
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
  const [bookRows, artRows, catRows, roleRows] = await Promise.all([
    sb.from('books').select('id,slug'), sb.from('articles').select('id,slug'),
    sb.from('categories').select('id,slug'),
    sb.from('roles').select('id,name'),
  ]);
  const ctx: Ctx = {
    bookIdBySlug: new Map((bookRows.data || []).map((r: Row) => [r.slug, r.id])),
    articleIdBySlug: new Map((artRows.data || []).map((r: Row) => [r.slug, r.id])),
    categoryIdBySlug: new Map((catRows.data || []).map((r: Row) => [r.slug, r.id])),
    roleIdByName: new Map((roleRows.data || []).map((r: Row) => [r.name, r.id])),
  };
  // Include not-yet-synced local items so FK lookups succeed after insert order below.
  next.books.forEach((b) => { if (isUuid(b.id)) ctx.bookIdBySlug!.set(b.slug, b.id); });

  await syncCollection('categories', prev.categories, next.categories, categoryToRow, errors);
  await syncCollection('books', prev.books, next.books, (b) => bookToRow(b, ctx), errors);
  // Refresh book ids (new books just inserted) before reviews/links/pins.
  const fresh = await sb.from('books').select('id,slug');
  (fresh.data || []).forEach((r: Row) => ctx.bookIdBySlug!.set(r.slug, r.id));

  // Only blog articles sync from the admin. The removed sections'
  // tables (book_reviews, affiliate_links, pinterest_*, newsletter_*,
  // feedback) are never written by admin saves, so their existing rows
  // are left untouched (owner decision 2026-12-12).
  const prevGuides = prev.articles.filter((a) => a.kind === 'article');
  const nextGuides = next.articles.filter((a) => a.kind === 'article');
  await syncCollection('articles', prevGuides, nextGuides, articleToRow, errors);
  const freshArt = await sb.from('articles').select('id,slug');
  (freshArt.data || []).forEach((r: Row) => ctx.articleIdBySlug!.set(r.slug, r.id));

  await syncCollection('media_files', prev.media, next.media, mediaToRow, errors);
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
    // Pre-migration, capybara artwork still lives under the legacy
    // 'hoodies'/'supplies' keys; read those rows too so a proxified
    // imageUrl restores to the real stored artwork on first save.
    const readKeys = key === 'capybaraProducts' ? ['capybaraProducts', 'hoodies', 'supplies'] : [key];
    const { data, error } = await sb.from('site_settings').select('key,value').in('key', readKeys);
    // Never persist a proxy URL or an empty imageUrl over stored
    // artwork: if the stored artwork cannot be read back, abort the
    // save instead of silently destroying images (2026-12-12: six
    // supplies items lost their artwork this way).
    if (error) throw new Error(`artwork restore failed for ${key}: ${error.message}`);
    const stored = new Map<string, string>();
    for (const row of (data || []) as Row[]) {
      if (!Array.isArray(row.value)) continue;
      for (const x of row.value as Row[]) stored.set(s(x.id), s(x.imageUrl));
    }
    const out: T[] = [];
    for (const x of items) {
      if (!x.imageUrl?.startsWith('/api/img/')) { out.push(x); continue; }
      // A Media Library reference is a durable stored value: persist
      // the reference itself, never the inline artwork (2026-12-14
      // slimming: inlining base64 into the settings row made the
      // row MBs heavy, so fetches timed out under free-tier
      // distress and the Capybara page rendered empty/slow). The
      // media row must exist and hold real artwork; a dangling
      // reference aborts the save instead of persisting a 404.
      // (The 2026-12-12 supplies loss came from setting-proxy URLs
      // stored as artwork; those still restore from stored data
      // below, and /api/img/setting refs are never persisted.)
      const mediaRef = x.imageUrl.match(/^\/api\/img\/media\/([0-9a-f-]{36})$/i);
      if (mediaRef) {
        const { data: m, error: mErr } = await sb.from('media_files').select('url').eq('id', mediaRef[1]).maybeSingle();
        if (mErr) throw new Error(`artwork restore failed for ${key} item ${x.id}: ${mErr.message}`);
        const mediaUrl = s((m as Row | null)?.url);
        if (!mediaUrl || mediaUrl.startsWith('/api/img/'))
          throw new Error(`artwork restore failed for ${key} item ${x.id}: media artwork missing`);
        out.push({ ...x, imageUrl: `/api/img/media/${mediaRef[1]}` });
        continue;
      }
      const restored = stored.get(x.id) || '';
      if (!restored || restored.startsWith('/api/img/'))
        throw new Error(`artwork restore failed for ${key} item ${x.id}: stored image missing`);
      out.push({ ...x, imageUrl: restored });
    }
    return out;
  };
  const panelsChanged = JSON.stringify(prev.dashboardPanels) !== JSON.stringify(next.dashboardPanels);
  if (panelsChanged)
    settingRows.push({ key: 'dashboardPanels', value: next.dashboardPanels, is_secret: false });
  const capybaraChanged = JSON.stringify(prev.capybaraProducts) !== JSON.stringify(next.capybaraProducts);
  if (capybaraChanged)
    settingRows.push({ key: 'capybaraProducts', value: (await restoreArtwork('capybaraProducts', next.capybaraProducts)).slice(0, 240) /* 30 per kind x 8 kinds */, is_secret: false });
  const wildwayChanged = JSON.stringify(prev.wildwayAds) !== JSON.stringify(next.wildwayAds);
  if (wildwayChanged)
    settingRows.push({ key: 'wildwayAds', value: (await restoreArtwork('wildwayAds', next.wildwayAds)).slice(0, MAX_WILWAY_ADS), is_secret: false });
  if (settingRows.length) {
    const { error } = await sb.from('site_settings').upsert(settingRows, { onConflict: 'key' });
    if (error) errors.push(`site_settings: ${error.message}`);
  }
  // Section-removal cleanup (owner decision 2026-12-12): once the
  // Capybara Collection list is persisted under 'capybaraProducts',
  // the legacy T-Shirts/Hoodies/Supplies settings rows are deleted so
  // the removed sections leave no data behind. Best-effort: a failed
  // delete is ignored (the rows are simply never read again once
  // 'capybaraProducts' exists) and retried on the next product save.
  if (capybaraChanged && !errors.length) {
    await sb.from('site_settings').delete().in('key', ['tshirts', 'hoodies', 'supplies']);
  }

  // Coloring game (2026-12-18): sync only when a game slice changed,
  // so ordinary book/article saves never touch the game tables (and
  // pre-SQL saves stay clean). Game SVG files live in Storage; rows
  // carry URLs only (lib/coloring-game/data.ts).
  if (gameSliceChanged(prev, next)) await syncGameDiff(prev, next, errors);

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
export async function insertAnalyticsEvent(
  type: 'pageview' | 'amazon_click', label: string, path: string,
  visitorId: string | null, sessionId: string | null, referrerHost: string,
) {
  const sb = getSupabase(); if (!sb) return;
  // Improvement 11: validated server-side insert; source is derived in the
  // RPC from the referrer host. Direct table inserts are closed by RLS.
  await sb.rpc('insert_event', {
    p_type: type, p_label: label, p_path: path,
    p_visitor: visitorId, p_session: sessionId, p_ref_host: referrerHost,
  });
}
export async function insertFeedback(f: { name: string; email: string; subject: string; message: string }) {
  const sb = getSupabase(); if (!sb) return false;
  const { error } = await sb.from('feedback').insert({ ...f, status: 'new', kind: 'contact' });
  return !error;
}

// Improvement 06 (2026-12-13): admin Feedback inbox. Contact messages
// were being saved with no admin viewer, so the owner could not read
// them. Reads run under the signed-in admin's RLS policies; status
// updates only change the status column (records are never deleted here).
export async function fetchFeedback(): Promise<{ ok: boolean; rows: Feedback[] }> {
  const sb = getSupabase(); if (!sb) return { ok: false, rows: [] };
  const { data, error } = await sb.from('feedback').select('*').order('created_at', { ascending: false }).limit(200);
  if (error || !data) return { ok: false, rows: [] };
  return {
    ok: true,
    rows: (data as Record<string, unknown>[]).map((r) => ({
      id: String(r.id), name: s(r.name), email: s(r.email), subject: s(r.subject),
      message: s(r.message), date: s(r.created_at).slice(0, 10),
      status: (r.status === 'read' || r.status === 'replied' ? r.status : 'new') as Feedback['status'],
      kind: s(r.kind) || 'contact',
    })),
  };
}

export async function setFeedbackStatus(id: string, status: Feedback['status']): Promise<boolean> {
  const sb = getSupabase(); if (!sb) return false;
  const { error } = await sb.from('feedback').update({ status }).eq('id', id);
  return !error;
}

// Email list (2026-12-19): subscribers join through POST
// /api/subscribe -> subscribe_email RPC; the table itself is
// closed to anon reads, so this admin read runs under the
// signed-in admin's RLS policy (same pattern as fetchFeedback).
export async function fetchSubscribers(): Promise<{ ok: boolean; rows: EmailSubscriber[] }> {
  const sb = getSupabase(); if (!sb) return { ok: false, rows: [] };
  const { data, error } = await sb.from('email_subscribers')
    .select('id,email,source,status,created_at')
    .order('created_at', { ascending: false }).limit(1000);
  if (error || !data) return { ok: false, rows: [] };
  return {
    ok: true,
    rows: (data as Record<string, unknown>[]).map((r) => ({
      id: String(r.id), email: s(r.email), source: s(r.source) || 'site',
      status: (r.status === 'unsubscribed' ? 'unsubscribed' : 'subscribed') as EmailSubscriber['status'],
      date: s(r.created_at).slice(0, 10),
    })),
  };
}

export { supabaseConfigured };

/* Commercial License public settings live in
 * lib/license-settings.server.ts (2026-12-19): the license backend
 * is server-only (node:crypto), and this module is shared with
 * client components, so the helper must not be imported from here.
 * Server components import fetchLicenseSettings from that file;
 * browser code uses GET /api/license/settings. */
