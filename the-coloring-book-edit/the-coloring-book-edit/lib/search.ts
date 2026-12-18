import { hiddenCategorySlugs, type DB } from './types';
import { capybaraKindLabel } from './capybara-products';
import { displayArticleCategory } from './article-category';

/**
 * Site-wide search index.
 *
 * Indexes every real, published item on the website — books, Capybara
 * Collection products, blog articles/reviews — plus every
 * category/section page, so a section keyword (e.g. "capybara mug",
 * "kids") returns that section page even before any item is
 * published in it. (T-Shirts/Hoodies/Supplies sections were removed
 * 2026-12-12; T-Shirts search lands on the owner's external shop.) Results always link to pages on this site only;
 * no affiliate links are shown in search results. No demo/fake entries:
 * section entries describe real pages, item entries come from the DB.
 */

export type SearchGroup =
  | 'Sections & Categories'
  | 'Books'
  | 'Capybara Collection'
  | 'Coloring Game'
  | 'Reviews & Guides';

export interface SearchResult {
  group: SearchGroup;
  title: string;
  description: string;
  href: string;
  imageUrl: string;
  tag: string;
  score: number;
}

const SYNONYMS: Record<string, string[]> = {
  hoodie: ['hoodie', 'hoodies', 'sweatshirt'],
  hoodies: ['hoodie', 'hoodies', 'sweatshirt'],
  tshirt: ['t shirt', 'tshirt', 'tee', 'tees', 'shirt'],
  tee: ['t shirt', 'tshirt', 'tee', 'tees', 'shirt'],
  shirt: ['shirt', 't shirt', 'tshirt', 'tee'],
  bag: ['bag', 'bags', 'tote'],
  tote: ['tote', 'bag', 'bags'],
  marker: ['marker', 'markers'],
  markers: ['marker', 'markers'],
  pencil: ['pencil', 'pencils', 'colored pencil'],
  pencils: ['pencil', 'pencils', 'colored pencil'],
  pen: ['pen', 'pens', 'gel pen'],
  pens: ['pen', 'pens', 'gel pen'],
  gel: ['gel', 'gel pen'],
  mandala: ['mandala', 'mandalas'],
  floral: ['floral', 'flower', 'flowers', 'wildflower', 'wildflowers', 'botanical'],
  flower: ['flower', 'flowers', 'floral', 'wildflower', 'botanical'],
  wildflower: ['wildflower', 'wildflowers', 'floral', 'flower', 'botanical'],
  garden: ['garden', 'gardens', 'floral', 'botanical'],
  cozy: ['cozy', 'cosy', 'hygge'],
  cosy: ['cozy', 'cosy', 'hygge'],
  kids: ['kids', 'kid', 'children', 'child'],
  kid: ['kids', 'kid', 'children', 'child'],
  children: ['children', 'kids', 'kid'],
  capybara: ['capybara', 'capybaras'],
  animal: ['animal', 'animals', 'cat', 'cats'],
  animals: ['animal', 'animals', 'cat', 'cats'],
  cat: ['cat', 'cats', 'animal'],
  supplies: ['supplies', 'supply', 'tools', 'coloring supplies'],
  supply: ['supplies', 'supply', 'tools'],
  women: ['women', 'woman', 'ladies', 'female'],
  woman: ['women', 'woman', 'ladies'],
  men: ['men', 'man', 'male'],
  man: ['men', 'man', 'male'],
  book: ['book', 'books', 'coloring book'],
  books: ['book', 'books', 'coloring book'],
  adult: ['adult', 'adults', 'grown up'],
  adults: ['adult', 'adults', 'grown up'],
};

export const normalize = (s: string) =>
  ` ${s.toLowerCase().replace(/[-_/]+/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;

/** Query tokens, with "t shirt" kept together so tee synonyms apply. */
export function queryTokens(q: string): string[] {
  const raw = q.toLowerCase().replace(/[-_/]+/g, ' ').replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/).filter(Boolean);
  const tokens: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === 't' && raw[i + 1] === 'shirt') { tokens.push('tshirt'); i++; }
    else tokens.push(raw[i]);
  }
  return tokens;
}

const expand = (token: string, extra?: Record<string, string[]>): string[] =>
  [...(SYNONYMS[token] || [token]), ...(extra?.[token] || [])];

/** Admin-managed synonyms from SEO Manager (db.seo.searchSynonyms),
 *  one per line: "word = synonym1, synonym2". Stored in site_settings. */
export function parseAdminSynonyms(raw?: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const line of (raw || '').split(/\n|;/)) {
    const [word, rest] = line.split('=').map((x) => (x || '').trim().toLowerCase());
    if (!word || !rest) continue;
    out[word.replace(/[- ]+/g, '')] = rest.split(',').map((x) => x.trim()).filter(Boolean);
    out[word] = out[word.replace(/[- ]+/g, '')];
  }
  return out;
}

/** Admin-managed popular searches (db.seo.popularSearches, comma separated). */
export function popularSearches(db: DB): string[] {
  const raw = (db.seo.popularSearches || '').split(',').map((x) => x.trim()).filter(Boolean);
  return raw.length ? raw.slice(0, 10) : ['floral', 'mandala', 'capybara', 'capybara mug', 'kids'];
}

/** Score >0 when every query token (or a synonym) appears; title hits weigh more. */
export function matchScore(q: string, title: string, body: string, extra?: Record<string, string[]>): number {
  const tokens = queryTokens(q);
  if (!tokens.length) return 0;
  const t = normalize(title);
  const b = normalize(`${title} ${body}`);
  let score = 0;
  for (const token of tokens) {
    const variants = expand(token, extra);
    if (variants.some((v) => t.includes(` ${v} `) || t.includes(` ${v}s `))) score += 3;
    else if (variants.some((v) => b.includes(` ${v} `) || b.includes(` ${v}s `))) score += 1;
    else return 0;
  }
  return score;
}

interface SectionDef { title: string; href: string; description: string; keywords: string; tag: string }

const STATIC_SECTIONS: SectionDef[] = [
  { title: 'Capybara Collection', href: '/capybara', tag: 'Collection', description: 'Cozy capybara plush, hoodies and wearable blankets, mugs and gift ideas for capybara lovers.', keywords: 'capybara capybaras cute cozy animal plush hoodie wearable blanket mug mugs coffee gifts gift set instagram' },
  { title: 'T-Shirts', href: 'https://wildwayprints.com/', tag: 'Our T-Shirt Shop', description: 'Floral, wildflower, cozy book lover and cat lover T-shirts for women and men — on our T-shirt shop, WildWay Prints.', keywords: 't shirt tshirt tee shirts women men wildflower floral cozy book lover cat lover wildway prints shop' },
  { title: 'Blog — Reviews & Guides', href: '/blog', tag: 'Section', description: 'Coloring book guides, reviews and cozy gift articles with honest editorial notes.', keywords: 'blog articles guides reviews' },
  { title: 'Book Reviews', href: '/reviews', tag: 'Section', description: 'Honest editorial reviews of adult, floral, mandala and kids coloring books.', keywords: 'reviews review coloring books adult floral' },
  { title: 'Best Book Collections', href: '/collections', tag: 'Section', description: 'Curated coloring book collections by theme: floral, garden, mandala, animal and more.', keywords: 'collections best coloring books floral garden gifts' },
  { title: 'Book Comparisons', href: '/comparisons', tag: 'Section', description: 'Side-by-side coloring book comparisons to help you choose.', keywords: 'comparisons compare vs coloring books' },
];

export function searchSite(db: DB, q: string): SearchResult[] {
  const query = q.trim();
  if (!query) return [];
  const results: SearchResult[] = [];
  const extra = parseAdminSynonyms(db.seo.searchSynonyms);
  const add = (r: Omit<SearchResult, 'score'>, body: string) => {
    const score = matchScore(query, r.title, body, extra);
    if (score > 0) results.push({ ...r, score });
  };

  // Category pages (Adult, Floral, Mandala, Kids, Animal, …)
  // Section cards borrow a real cover/product image instead of the 🎨
  // placeholder (QA 2026-12-14): category → its first published book
  // cover; static sections → a representative live image.
  const hiddenCats = new Set(hiddenCategorySlugs(db.settings));
  const publishedBooks = db.books.filter((b) => b.status === 'published' && !b.demo);
  const firstCover = publishedBooks.find((b) => b.coverUrl)?.coverUrl || '';
  const firstProductImage = db.capybaraProducts.find((x) => x.status === 'published' && x.imageUrl)?.imageUrl || '';
  const firstArticleImage = db.articles.find((a) => a.status === 'published' && a.featuredImage)?.featuredImage || '';
  const sectionImage = (href: string): string => {
    if (href === '/capybara') return firstProductImage || firstCover;
    if (href === '/blog' || href === '/reviews') return firstArticleImage || firstCover;
    if (href.startsWith('http')) return '';
    return firstCover;
  };
  for (const c of db.categories) {
    if (hiddenCats.has(c.slug)) continue;
    const catCover = publishedBooks.find((b) => b.categorySlug === c.slug && b.coverUrl)?.coverUrl || '';
    add(
      { group: 'Sections & Categories', title: c.name, description: c.description, href: `/category/${c.slug}`, imageUrl: c.imageUrl || catCover, tag: 'Category' },
      `${c.slug} ${c.description} ${c.seoTitle} ${c.seoDescription}`,
    );
  }
  // Static section pages — returned even when the section has no items yet.
  for (const s of STATIC_SECTIONS) {
    add(
      { group: 'Sections & Categories', title: s.title, description: s.description, href: s.href, imageUrl: sectionImage(s.href), tag: s.tag },
      s.keywords,
    );
  }
  // Books
  const catName = (slug: string) => db.categories.find((c) => c.slug === slug)?.name || slug.replace(/-/g, ' ');
  for (const b of db.books) {
    if (b.status !== 'published' || b.demo) continue;
    add(
      { group: 'Books', title: b.title, description: b.description, href: `/books/${b.slug}`, imageUrl: b.coverUrl || '', tag: catName(b.categorySlug) },
      `${b.author} ${b.categorySlug} ${catName(b.categorySlug)} ${b.description} ${b.format} ${b.seoTitle} ${b.metaDescription} coloring book`,
    );
  }
  // Capybara Collection products (link to the collection page)
  for (const x of db.capybaraProducts) {
    if (x.status !== 'published') continue;
    add(
      { group: 'Capybara Collection', title: x.name, description: x.description, href: '/capybara', imageUrl: x.imageUrl || '', tag: capybaraKindLabel(x.kind) },
      `${x.description} ${x.searchKeywords || ''} capybara ${x.kind} ${capybaraKindLabel(x.kind)}`,
    );
  }
  // Coloring game pictures (Play & Color, 2026-12-18): published
  // pictures in published categories, linking to the game page.
  if (db.gameSettings?.enabled !== false) {
    const gameCatName = (slug: string) => db.gameCategories.find((c) => c.slug === slug)?.name || slug.replace(/-/g, ' ');
    const liveCats = new Set(db.gameCategories.filter((c) => c.status === 'published').map((c) => c.slug));
    add(
      { group: 'Coloring Game', title: 'Play & Color — Free Kids Coloring Game', description: 'Tap-to-color game for kids: capybaras, animals, flowers, Christmas, letters and numbers. No downloads, no sign-up.', href: '/play', imageUrl: '', tag: 'Kids Game' },
      'coloring game kids coloring pages play color free online game children capybara coloring',
    );
    for (const p of db.gamePages) {
      if (p.status !== 'published' || !liveCats.has(p.categorySlug)) continue;
      add(
        { group: 'Coloring Game', title: `${p.title} — Coloring Page`, description: `Color “${p.title}” in our free kids coloring game. Ages ${p.ageBand}, ${p.regionCount} parts to color.`, href: '/play', imageUrl: p.thumbUrl || '', tag: gameCatName(p.categorySlug) },
        `${gameCatName(p.categorySlug)} coloring page kids game ages ${p.ageBand} ${p.focusKeyword} ${p.seoTitle} ${p.metaDescription}`,
      );
    }
  }
  // Articles & reviews
  for (const a of db.articles) {
    if (a.status !== 'published') continue;
    add(
      { group: 'Reviews & Guides', title: a.title, description: a.excerpt, href: a.kind === 'review' ? `/reviews/${a.slug}` : `/articles/${a.slug}`, imageUrl: a.featuredImage || '', tag: displayArticleCategory(a.category) },
      `${a.excerpt} ${a.category} ${a.focusKeyword} ${a.seoTitle} ${a.metaDescription}`,
    );
  }

  const groupOrder: SearchGroup[] = ['Sections & Categories', 'Books', 'Capybara Collection', 'Coloring Game', 'Reviews & Guides'];
  return results.sort((a, b) =>
    groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group) || b.score - a.score || a.title.localeCompare(b.title));
}

export const SEARCH_GROUPS: SearchGroup[] = [
  'Sections & Categories', 'Books', 'Capybara Collection', 'Coloring Game', 'Reviews & Guides',
];
