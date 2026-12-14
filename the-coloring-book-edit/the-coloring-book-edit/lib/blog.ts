import type { Article } from './types';

/** Articles shown on each /blog page (Page 1, Page 2, …). */
export const ARTICLES_PER_PAGE = 10;

/** Display date for cards/article headers: "2026-12-14" -> "Dec 14, 2026". */
export function formatDisplayDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || '');
  if (!m) return date || '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** Published blog guides only — draft/hidden articles never reach readers. */
export const publishedGuides = (articles: Article[]): Article[] =>
  articles.filter((a) => a.kind === 'article' && a.status === 'published');

/**
 * Article sorting for book-only shelves (fix 2026-12-12): the homepage
 * "Latest Book Reviews" and "Coloring Guides" sections must never show
 * T-shirt, hoodie, mug, plush or supplies articles. Product articles are
 * recognised by their category/slug/title, so new product posts are kept
 * out of the book shelves automatically.
 */
const PRODUCT_PATTERN = /t-?shirt|hoodie|wearable blanket|plush|slipper|mug|gel pen|tote bag|gift[- ]set|crochet|body pillow|squish|keychain/i;
const GUIDE_SLUG_PATTERN = /^(how-to|what-makes|colored-pencils-vs|how-to-start|beginner)/i;

export const isProductArticle = (a: Article): boolean =>
  PRODUCT_PATTERN.test(`${a.category} ${a.slug} ${a.title}`);

export const isGuideArticle = (a: Article): boolean => {
  if (isProductArticle(a)) return false;
  if (GUIDE_SLUG_PATTERN.test(a.slug)) return true;
  // Some book articles were saved with the default 'Guides' category; a
  // coloring-book article is a book piece, not a how-to guide.
  const looksLikeBook = /coloring[- ]book/i.test(`${a.slug} ${a.title}`);
  return (a.category || '').trim().toLowerCase() === 'guides' && !looksLikeBook;
};

/** Editorial articles about actual coloring books (not products, not how-to guides). */
export const isBookArticle = (a: Article): boolean =>
  a.kind === 'article' && a.status === 'published' && !isProductArticle(a) && !isGuideArticle(a);

/**
 * Book Reviews shelf (owner decision 2026-12-14): our published
 * editorial book guides are the reviews — each one is an original
 * write-up of a real book with verified details, and the page states
 * plainly that we never copy Amazon customer reviews, invent ratings,
 * or claim hands-on testing that did not happen. Real review entries
 * (kind 'review') are included too; product articles and how-to
 * guides stay out (isBookArticle already excludes both).
 */
export const reviewShelf = (articles: Article[]): Article[] =>
  articles.filter(
    (a) => (a.kind === 'review' && a.status === 'published') || isBookArticle(a),
  );

/** Coloring Guides shelf: genuine coloring guides only, no product articles. */
export const coloringGuidesOnly = (articles: Article[]): Article[] =>
  articles.filter((a) => a.kind === 'article' && a.status === 'published' && isGuideArticle(a));

/** Parse ?page= — returns null for anything that is not a positive integer. */
export function parseBlogPage(raw: string | string[] | undefined): number | null {
  if (raw === undefined) return 1;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!/^\d+$/.test(value)) return null;
  const page = Number(value);
  return page >= 1 ? page : null;
}

export interface BlogPage<T> {
  items: T[];
  page: number;
  totalPages: number;
  totalItems: number;
  /** 0-based index of the first item on this page (for ItemList positions). */
  startIndex: number;
}

/** Slice one page; returns null when the page does not exist. */
export function paginateBlog<T>(items: T[], page: number, perPage = ARTICLES_PER_PAGE): BlogPage<T> | null {
  const totalPages = Math.max(1, Math.ceil(items.length / perPage));
  if (page < 1 || page > totalPages) return null;
  const startIndex = (page - 1) * perPage;
  return {
    items: items.slice(startIndex, startIndex + perPage),
    page,
    totalPages,
    totalItems: items.length,
    startIndex,
  };
}

/** Canonical blog URL: page 1 is plain /blog, later pages keep ?page=n. */
export const blogPageHref = (page: number): string => (page <= 1 ? '/blog' : `/blog?page=${page}`);

/**
 * Neighbours in blog-list order (newest first, as fetchPublicContent returns
 * them): "previous" is the article listed before this one, "next" the one
 * listed after it — the same order readers meet on the paginated /blog.
 */
export function articleNeighbors(guides: Article[], slug: string): { previous: Article | null; next: Article | null } {
  const index = guides.findIndex((a) => a.slug === slug);
  if (index === -1) return { previous: null, next: null };
  return {
    previous: index > 0 ? guides[index - 1] : null,
    next: index < guides.length - 1 ? guides[index + 1] : null,
  };
}

const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'your', 'you', 'how', 'what', 'best', 'book', 'books', 'coloring', 'colouring']);
const tokens = (text: string): Set<string> =>
  new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w)));

/**
 * Related published guides for the end of an article: admin-set
 * relatedArticles first, then same category, then shared focus-keyword /
 * title words. Remaining slots fill with the newest other guides so the
 * reader always has a next page to open. Hidden/draft articles are
 * excluded because callers pass publishedGuides() output.
 */
export function relatedArticles(guides: Article[], current: Article, limit = 3, excludeSlugs: string[] = []): Article[] {
  const excluded = new Set([current.slug, ...excludeSlugs]);
  const adminPicked = new Set(
    (current.relatedArticles || '').split(/[\s,]+/).map((s) => s.trim()).filter(Boolean),
  );
  const currentTokens = tokens(`${current.category} ${current.focusKeyword} ${current.title}`);
  const scored = guides
    .filter((a) => !excluded.has(a.slug))
    .map((a, order) => {
      let score = 0;
      if (adminPicked.has(a.slug)) score += 100;
      if (a.category && current.category && a.category.toLowerCase() === current.category.toLowerCase()) score += 10;
      if (a.focusKeyword && current.focusKeyword
        && a.focusKeyword.toLowerCase() === current.focusKeyword.toLowerCase()) score += 8;
      const shared = [...tokens(`${a.category} ${a.focusKeyword} ${a.title}`)]
        .filter((w) => currentTokens.has(w)).length;
      score += Math.min(shared, 6);
      return { a, order, score };
    })
    .sort((x, y) => y.score - x.score || x.order - y.order);
  return scored.slice(0, limit).map((s) => s.a);
}
