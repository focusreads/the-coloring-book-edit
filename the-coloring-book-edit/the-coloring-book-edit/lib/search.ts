import { hiddenCategorySlugs, type DB } from './types';

/**
 * Site-wide search index.
 *
 * Indexes every real, published item on the website — books, T-shirts,
 * hoodies, coloring supplies, blog articles/reviews — plus every
 * category/section page, so a section keyword (e.g. "supplies",
 * "tote bag", "kids") returns that section page even before any item
 * is published in it. Results always link to pages on this site only;
 * no affiliate links are shown in search results. No demo/fake entries:
 * section entries describe real pages, item entries come from the DB.
 */

export type SearchGroup =
  | 'Sections & Categories'
  | 'Books'
  | 'T-Shirts'
  | 'Hoodies'
  | 'Coloring Supplies'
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
  capybara: ['capybara', 'capybaras', 'animal', 'cozy'],
  animal: ['animal', 'animals', 'cat', 'cats', 'capybara'],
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
  return raw.length ? raw.slice(0, 10) : ['floral', 'mandala', 'hoodie', 'tote bag', 'markers', 'cozy', 'kids'];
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
    if (variants.some((v) => t.includes(` ${v} `) || t.includes(` ${v}`))) score += 3;
    else if (variants.some((v) => b.includes(` ${v} `) || b.includes(` ${v}s `))) score += 1;
    else return 0;
  }
  return score;
}

interface SectionDef { title: string; href: string; description: string; keywords: string; tag: string }

const STATIC_SECTIONS: SectionDef[] = [
  { title: 'Capybara Corner', href: '/capybara', tag: 'Collection', description: 'Cozy capybara coloring books, cute capybara T-shirts and hoodies for women and men, tote bags, gel pens and coloring supplies, mugs and capybara gift ideas.', keywords: 'capybara capybaras cute cozy animal coloring book shirt hoodie tote bag gel pens supplies mug mugs coffee gifts instagram' },
  { title: 'T-Shirts', href: '/t-shirts', tag: 'Section', description: 'Floral, wildflower, cozy book lover and cat lover T-shirts for women and men.', keywords: 't shirt tshirt tee shirts women men wildflower floral cozy book lover cat lover' },
  { title: 'Women T-Shirts', href: '/t-shirts/women', tag: 'Section', description: 'Women T-shirts with wildflower, floral, cozy book lover and cat designs.', keywords: 'women woman ladies t shirt tshirt tee floral wildflower cozy cat book lover' },
  { title: 'Men T-Shirts', href: '/t-shirts/men', tag: 'Section', description: 'Men T-shirts with floral, nature, book lover and cozy designs.', keywords: 'men man male t shirt tshirt tee floral nature book lover cozy' },
  { title: 'Hoodies', href: '/hoodies', tag: 'Section', description: 'Cozy floral and wildflower hoodies for women and men.', keywords: 'hoodie hoodies sweatshirt women men floral wildflower cozy' },
  { title: 'Women Hoodies', href: '/hoodies/women', tag: 'Section', description: 'Women floral hoodies — vintage wildflower and boho garden pullovers.', keywords: 'women woman ladies hoodie hoodies floral wildflower boho cozy sweatshirt' },
  { title: 'Men Hoodies', href: '/hoodies/men', tag: 'Section', description: 'Men hoodies with floral, nature and cozy designs.', keywords: 'men man male hoodie hoodies floral nature cozy sweatshirt' },
  { title: 'Coloring Supplies', href: '/coloring-supplies', tag: 'Section', description: 'Coloring supplies and cozy tools: tote bags, mugs, colored pencils, markers and gel pens for adult coloring books.', keywords: 'coloring supplies supply tools tote bag bags mug mugs coffee colored pencils markers gel pens' },
  { title: 'Tote Bags', href: '/coloring-supplies/tote-bags', tag: 'Coloring Supplies', description: 'Floral and book lover tote bags to carry coloring books and supplies.', keywords: 'tote bag bags floral book lover supplies carry' },
  { title: 'Mugs', href: '/coloring-supplies/mugs', tag: 'Coloring Supplies', description: 'Cozy floral and capybara mugs for coloring breaks and book lovers.', keywords: 'mug mugs coffee tea cup capybara floral cozy book lover supplies gifts' },
  { title: 'Colored Pencils', href: '/coloring-supplies/colored-pencils', tag: 'Coloring Supplies', description: 'Colored pencils for adult coloring books, floral pages and soft shading.', keywords: 'colored pencils pencil supplies adult coloring floral' },
  { title: 'Markers', href: '/coloring-supplies/markers', tag: 'Coloring Supplies', description: 'Markers for bold, easy and cozy coloring pages.', keywords: 'markers marker alcohol markers supplies bold easy cozy coloring' },
  { title: 'Gel Pens', href: '/coloring-supplies/gel-pens', tag: 'Coloring Supplies', description: 'Gel pens for mandala details, highlights and intricate coloring pages.', keywords: 'gel pens pen supplies mandala details coloring' },
  { title: 'Blog — Reviews & Guides', href: '/blog', tag: 'Section', description: 'Coloring book guides, reviews, T-shirt and hoodie articles with honest editorial notes.', keywords: 'blog articles guides reviews coloring books t shirts hoodies supplies' },
  { title: 'Book Reviews', href: '/reviews', tag: 'Section', description: 'Honest editorial reviews of adult, floral, cozy, mandala and kids coloring books.', keywords: 'reviews review coloring books adult floral mandala cozy kids' },
  { title: 'Best Book Collections', href: '/collections', tag: 'Section', description: 'Curated coloring book collections by theme: floral, garden, mandala, cozy and more.', keywords: 'collections best coloring books floral garden mandala cozy gifts' },
  { title: 'Book Comparisons', href: '/comparisons', tag: 'Section', description: 'Side-by-side coloring book comparisons to help you choose.', keywords: 'comparisons compare vs coloring books pencils markers' },
];

const SUPPLY_LABEL: Record<string, string> = {
  'tote-bags': 'Tote Bags', 'colored-pencils': 'Colored Pencils',
  markers: 'Markers', 'gel-pens': 'Gel Pens', mugs: 'Mugs',
};

export function searchSite(db: DB, q: string): SearchResult[] {
  const query = q.trim();
  if (!query) return [];
  const results: SearchResult[] = [];
  const extra = parseAdminSynonyms(db.seo.searchSynonyms);
  const add = (r: Omit<SearchResult, 'score'>, body: string) => {
    const score = matchScore(query, r.title, body, extra);
    if (score > 0) results.push({ ...r, score });
  };

  // Category pages (Adult, Floral, Cozy, Mandala, Kids, Animal, …)
  const hiddenCats = new Set(hiddenCategorySlugs(db.settings));
  for (const c of db.categories) {
    if (hiddenCats.has(c.slug)) continue;
    add(
      { group: 'Sections & Categories', title: c.name, description: c.description, href: `/category/${c.slug}`, imageUrl: c.imageUrl || '', tag: 'Category' },
      `${c.slug} ${c.description} ${c.seoTitle} ${c.seoDescription} coloring books`,
    );
  }
  // Static section pages — returned even when the section has no items yet.
  for (const s of STATIC_SECTIONS) {
    add(
      { group: 'Sections & Categories', title: s.title, description: s.description, href: s.href, imageUrl: '', tag: s.tag },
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
  // T-shirts & Hoodies (link to their audience page on this site)
  const apparel = (items: DB['tshirts'], group: SearchGroup, base: string, noun: string) => {
    for (const x of items) {
      if (x.status !== 'published') continue;
      const audience = x.audience === 'men' ? 'men' : 'women';
      add(
        { group, title: x.title, description: x.description, href: `${base}/${audience}`, imageUrl: x.imageUrl || '', tag: `${noun} · ${audience === 'men' ? 'Men' : 'Women'}` },
        `${x.description} ${x.searchKeywords || ''} ${audience} ${noun.toLowerCase()} floral wildflower cozy`,
      );
    }
  };
  apparel(db.tshirts, 'T-Shirts', '/t-shirts', 'T-Shirt');
  apparel(db.hoodies, 'Hoodies', '/hoodies', 'Hoodie');
  // Coloring supplies (link to subcategory page)
  for (const x of db.supplies) {
    if (x.status !== 'published') continue;
    add(
      { group: 'Coloring Supplies', title: x.title, description: x.description, href: `/coloring-supplies/${x.category}`, imageUrl: x.imageUrl || '', tag: SUPPLY_LABEL[x.category] || 'Coloring Supplies' },
      `${x.description} ${x.searchKeywords || ''} ${x.category} ${SUPPLY_LABEL[x.category] || ''} coloring supplies`,
    );
  }
  // Articles & reviews
  for (const a of db.articles) {
    if (a.status !== 'published') continue;
    add(
      { group: 'Reviews & Guides', title: a.title, description: a.excerpt, href: a.kind === 'review' ? `/reviews/${a.slug}` : `/articles/${a.slug}`, imageUrl: a.featuredImage || '', tag: a.category },
      `${a.excerpt} ${a.category} ${a.focusKeyword} ${a.seoTitle} ${a.metaDescription}`,
    );
  }

  const groupOrder: SearchGroup[] = ['Sections & Categories', 'Books', 'T-Shirts', 'Hoodies', 'Coloring Supplies', 'Reviews & Guides'];
  return results.sort((a, b) =>
    groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group) || b.score - a.score || a.title.localeCompare(b.title));
}

export const SEARCH_GROUPS: SearchGroup[] = [
  'Sections & Categories', 'Books', 'T-Shirts', 'Hoodies', 'Coloring Supplies', 'Reviews & Guides',
];
