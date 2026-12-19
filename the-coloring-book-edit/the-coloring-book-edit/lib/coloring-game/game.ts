import data from './pages.json';

/**
 * Kids coloring game ("Play & Color") — core data + pure logic.
 *
 * Architecture (sir's permanent rule, 2026-12-14): coloring-page SVG
 * files live in Supabase Storage (bucket `site-media`, prefix `game/`);
 * the database holds only the Storage URL/reference plus metadata.
 * The bundled starter set below (pages.json) is the last-known-good
 * fallback: if the database or Storage is slow/unavailable, the game
 * still renders the 45 starter pages instead of a blank/broken page.
 * Admin edits (Admin → Coloring Game) govern once the game SQL has
 * been run; until then the public game serves the starter set.
 */

export type GameStatus = 'draft' | 'published' | 'hidden';
export type AgeBand = '3-5' | '6-8' | '9-12';

export interface GameCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  status: GameStatus;
  sortOrder: number;
  seoTitle: string;
  seoDescription: string;
}

export interface GamePage {
  id: string;
  slug: string;
  title: string;
  categorySlug: string;
  ageBand: AgeBand;
  /** Supabase Storage URL of the SVG line-art file (reference only). */
  svgUrl: string;
  /** Optional Storage thumbnail URL; empty = render the SVG itself. */
  thumbUrl: string;
  regionCount: number;
  /** Color-by-number available (ages 6-8 learning mode). */
  colorByNumber: boolean;
  /** Bonus picture: unlocks after this many stickers (0 = always open). */
  unlockStickers: number;
  status: GameStatus;
  sortOrder: number;
  seoTitle: string;
  metaDescription: string;
  focusKeyword: string;
  /** Bundled/local SVG markup. Starter fallback + local-mode uploads
   *  only; in Supabase mode the file lives in Storage and this stays
   *  empty (the DB never stores the artwork). */
  svgInline?: string;
}

export type ParentLinkKind = 'book' | 'internal' | 'amazon';

export interface GameParentLink {
  id: string;
  label: string;
  href: string;
  kind: ParentLinkKind;
  /** For kind 'book': the site book slug the link opens. */
  bookSlug: string;
  status: GameStatus;
  sortOrder: number;
}

export interface GameSettings {
  enabled: boolean;
  pageTitle: string;
  pageHeading: string;
  pageIntro: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  parentsHeading: string;
  parentsIntro: string;
  /** Color Twin mode switch (Admin → Coloring Game → Color Twin). */
  colorTwinEnabled: boolean;
  /** Picture slugs the owner switched off in Color Twin. */
  colorTwinDisabledSlugs: string[];
  /** Per-picture Generate variations left on (slug -> variant indices; missing = all). */
  colorTwinVariants: Record<string, number[]>;
  /** Age-based progressive reveal switch (Admin → Coloring Game → Game Settings). */
  revealEnabled: boolean;
  /** How many pictures start open in each age band when reveal is on. */
  revealStartCounts: Record<AgeBand, number>;
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  enabled: true,
  pageTitle: 'Play & Color',
  pageHeading: 'Play & Color',
  pageIntro: 'Tap a picture, tap a color, tap the picture to fill it. {count} original coloring pages — capybaras, animals, flowers, Christmas, letters and numbers. No downloads, no sign-up, just coloring.',
  seoTitle: 'Coloring Game for Kids — Free Online Coloring Pages',
  seoDescription: 'Play our free kids coloring game: tap to color capybaras, animals, flowers, Christmas pictures, letters and numbers. 45 original coloring pages, no downloads, no sign-up.',
  seoKeywords: 'coloring game, kids coloring, coloring pages, capybara coloring, coloring game kids, free coloring, animal coloring, christmas coloring',
  parentsHeading: 'For parents',
  parentsIntro: 'Keep the coloring going offline with real books and supplies.',
  colorTwinEnabled: true,
  colorTwinDisabledSlugs: [],
  colorTwinVariants: {},
  revealEnabled: true,
  revealStartCounts: { '3-5': 3, '6-8': 4, '9-12': 6 },
};

/** Public Storage URL pattern for game SVG files (bucket site-media). */
export const GAME_STORAGE_BASE =
  'https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/game';
export const gameSvgStorageUrl = (slug: string) => `${GAME_STORAGE_BASE}/${slug}.svg`;

/* ---------------- bundled starter set (last-known-good fallback) ---------------- */

interface StarterPage { slug: string; title: string; category: string; age: string; regions: number; svg: string }

const starterRaw = data.pages as StarterPage[];
const starterCategoryNames = data.categories as string[];

export const starterCategorySlug = (name: string) =>
  name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const STARTER_GAME_CATEGORIES: GameCategory[] = starterCategoryNames.map((name, i) => ({
  id: `starter-cat-${starterCategorySlug(name)}`,
  name,
  slug: starterCategorySlug(name),
  description: '',
  status: 'published',
  sortOrder: i + 1,
  seoTitle: '',
  seoDescription: '',
}));

export const STARTER_GAME_PAGES: GamePage[] = starterRaw.map((p, i) => ({
  id: `starter-${p.slug}`,
  slug: p.slug,
  title: p.title,
  categorySlug: starterCategorySlug(p.category),
  ageBand: (['3-5', '6-8', '9-12'].includes(p.age) ? p.age : '6-8') as AgeBand,
  svgUrl: gameSvgStorageUrl(p.slug),
  thumbUrl: '',
  regionCount: p.regions,
  colorByNumber: p.age === '6-8',
  unlockStickers: 0,
  status: 'published',
  sortOrder: i + 1,
  seoTitle: '',
  metaDescription: '',
  focusKeyword: '',
  svgInline: p.svg,
}));

/** Bundled SVG markup by slug — the offline/DB-down fallback artwork. */
export const STARTER_SVG_BY_SLUG: Record<string, string> = Object.fromEntries(
  starterRaw.map((p) => [p.slug, p.svg]),
);

/**
 * Parent-shelf starter links. Book links use the site's real live kids
 * book pages (verified against the live sitemap 2026-12-18). Amazon
 * links are tagged search links (no invented ASINs) — sir replaces
 * them with SiteStripe Special Links in Admin when ready.
 */
export const STARTER_PARENT_LINKS: GameParentLink[] = [
  { id: 'starter-pl-1', label: 'Capy Days — Capybara Coloring Book', href: '/books/capybara-coloring-book-capy-days-51-unique-images-and-animal-fun-facts', kind: 'book', bookSlug: 'capybara-coloring-book-capy-days-51-unique-images-and-animal-fun-facts', status: 'published', sortOrder: 1 },
  { id: 'starter-pl-2', label: 'Capybara in a Tiara Coloring Book', href: '/books/capybara-in-a-tiara-coloring-book-for-kids-and-adults-50-cute-adventures-and-fun-capybara-facts', kind: 'book', bookSlug: 'capybara-in-a-tiara-coloring-book-for-kids-and-adults-50-cute-adventures-and-fun-capybara-facts', status: 'published', sortOrder: 2 },
  { id: 'starter-pl-3', label: '47 Cute & Cozy Capybara Coloring Book', href: '/books/capybara-coloring-book-47-cute-cozy-bold-easy-coloring-pages', kind: 'book', bookSlug: 'capybara-coloring-book-47-cute-cozy-bold-easy-coloring-pages', status: 'published', sortOrder: 3 },
  { id: 'starter-pl-4', label: 'Marshmallow Hearts Coloring Book', href: '/books/marshmallow-hearts-valentine-s-coloring-book-with-capybaras-kittens-and-squishy-friends', kind: 'book', bookSlug: 'marshmallow-hearts-valentine-s-coloring-book-with-capybaras-kittens-and-squishy-friends', status: 'published', sortOrder: 4 },
  { id: 'starter-pl-5', label: 'Capybara Vibes Activity Book', href: '/books/capybara-vibes-activity-book-color-learn-laugh', kind: 'book', bookSlug: 'capybara-vibes-activity-book-color-learn-laugh', status: 'published', sortOrder: 5 },
  { id: 'starter-pl-6', label: 'Kids coloring books', href: '/category/kids-coloring-books', kind: 'internal', bookSlug: '', status: 'published', sortOrder: 6 },
  { id: 'starter-pl-7', label: 'All coloring book collections', href: '/collections', kind: 'internal', bookSlug: '', status: 'published', sortOrder: 7 },
  { id: 'starter-pl-8', label: 'Capybara Collection', href: '/capybara', kind: 'internal', bookSlug: '', status: 'published', sortOrder: 8 },
  { id: 'starter-pl-9', label: 'Colored pencils for kids on Amazon', href: 'https://www.amazon.com/s?k=colored+pencils+for+kids&tag=thecoloring00-20', kind: 'amazon', bookSlug: '', status: 'published', sortOrder: 9 },
  { id: 'starter-pl-10', label: 'Washable markers for kids on Amazon', href: 'https://www.amazon.com/s?k=washable+markers+for+kids&tag=thecoloring00-20', kind: 'amazon', bookSlug: '', status: 'published', sortOrder: 10 },
  { id: 'starter-pl-11', label: 'Kids coloring books on Amazon', href: 'https://www.amazon.com/s?k=kids+coloring+books&tag=thecoloring00-20', kind: 'amazon', bookSlug: '', status: 'published', sortOrder: 11 },
];

/* ---------------- colors ---------------- */

/** 20 kid-friendly colors (bright + pastel + neutrals). */
export const GAME_COLORS: { hex: string; name: string }[] = [
  { hex: '#ff595e', name: 'Red' },
  { hex: '#ff8c42', name: 'Orange' },
  { hex: '#ffd93d', name: 'Yellow' },
  { hex: '#8ac926', name: 'Green' },
  { hex: '#2ec4b6', name: 'Teal' },
  { hex: '#1982c4', name: 'Blue' },
  { hex: '#6a4c93', name: 'Purple' },
  { hex: '#ff5d8f', name: 'Pink' },
  { hex: '#ffb3c1', name: 'Light pink' },
  { hex: '#a7e8bd', name: 'Mint' },
  { hex: '#87ceeb', name: 'Sky blue' },
  { hex: '#cdb4db', name: 'Lavender' },
  { hex: '#ffc8a2', name: 'Peach' },
  { hex: '#b08968', name: 'Tan' },
  { hex: '#6f4e37', name: 'Brown' },
  { hex: '#495057', name: 'Gray' },
  { hex: '#ffffff', name: 'White' },
  { hex: '#000000', name: 'Black' },
  { hex: '#f4e04d', name: 'Lemon' },
  { hex: '#70d6ff', name: 'Light blue' },
];

export const BLANK_FILL = '#ffffff';

/** Pattern fills (detail mode, ages 9-12): applied over the chosen color. */
export type FillPattern = 'solid' | 'dots' | 'stripes' | 'stars';
export const FILL_PATTERNS: { id: FillPattern; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'dots', label: 'Dots' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'stars', label: 'Stars' },
];

/** SVG <pattern> defs for pattern fills, tinted per color at render time. */
export function patternDefs(color: string): string {
  return [
    `<pattern id="cg-pat-dots" width="26" height="26" patternUnits="userSpaceOnUse"><rect width="26" height="26" fill="${color}"/><circle cx="7" cy="7" r="4" fill="#ffffff" opacity="0.55"/><circle cx="20" cy="20" r="4" fill="#ffffff" opacity="0.55"/></pattern>`,
    `<pattern id="cg-pat-stripes" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="24" height="24" fill="${color}"/><rect width="9" height="24" fill="#ffffff" opacity="0.45"/></pattern>`,
    `<pattern id="cg-pat-stars" width="34" height="34" patternUnits="userSpaceOnUse"><rect width="34" height="34" fill="${color}"/><path d="M17 6l3.2 7.2 7.8.8-5.8 5.3 1.6 7.7L17 23.2 10.2 27l1.6-7.7-5.8-5.3 7.8-.8z" fill="#ffffff" opacity="0.6"/></pattern>`,
  ].join('');
}

export const patternFillValue = (pattern: FillPattern, color: string): string =>
  pattern === 'solid' ? color : `url(#cg-pat-${pattern})`;

/* ---------------- SVG safety: sanitize + validate ---------------- */

const UNSAFE_SVG = /<script|<foreignObject|<iframe|<object|<embed|<link|<meta|<base|<form|<input|<animate|<set\b|<use\b|href\s*=|xlink:href|url\s*\(|@import|javascript:|data:text|on\w+\s*=/i;

/**
 * Strip anything active from an SVG before it is injected into the
 * page. Game SVGs are our own originals, but Admin uploads and
 * Storage files are treated as untrusted input (defense in depth —
 * the same lesson as the 2026-12-18 legacy-SVG-route audit finding).
 * Returns '' when the markup is not a plausible coloring page.
 */
export function sanitizeSvg(svg: string): string {
  if (!svg || typeof svg !== 'string') return '';
  let out = svg.trim();
  // Accept a full <svg> document or bare inner markup (starter format).
  const doc = out.match(/<svg[\s\S]*?>([\s\S]*)<\/svg>/i);
  if (doc) out = doc[1];
  out = out
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<(foreignObject|iframe|object|embed|link|meta|base|form|input|animate|set|use|image|a)\b[^>]*>(\s*<\/\1>)?/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|xlink:href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/url\s*\([^)]*\)/gi, 'none');
  return out;
}

export interface SvgCheck { ok: boolean; regions: number; errors: string[]; warnings: string[] }

/** Validate a coloring-page SVG for Admin save (region contract). */
export function validateColoringSvg(svg: string): SvgCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!svg || !svg.trim()) return { ok: false, regions: 0, errors: ['The SVG file is empty.'], warnings };
  if (svg.length > 600_000) errors.push('SVG is larger than 600 KB — please simplify the artwork.');
  if (/<script/i.test(svg)) errors.push('SVG contains a <script> tag. Scripts are never allowed in game artwork.');
  if (/\son\w+\s*=/i.test(svg)) errors.push('SVG contains an event handler (on…=). Remove it and upload again.');
  if (/href\s*=|xlink:href/i.test(svg)) errors.push('SVG contains a link/reference (href). Game artwork must be self-contained.');
  if (/url\s*\(/i.test(svg)) errors.push('SVG contains a url(…) reference. Game artwork must be self-contained.');
  if (/<image\b/i.test(svg)) errors.push('SVG embeds an <image>. Use vector shapes only.');
  const clean = sanitizeSvg(svg);
  const regions = (clean.match(/class="region"/g) || []).length;
  if (regions === 0) errors.push('No fillable regions found. Every colorable area needs class="region".');
  if (regions > 0 && regions < 8) warnings.push(`Only ${regions} regions — very simple page (best for ages 3-5).`);
  if (regions > 80) warnings.push(`${regions} regions is a lot of tiny taps; consider simplifying for kids.`);
  const nonBlank = (clean.match(/class="region"[^>]*fill="(?!#ffffff")[^"]+"/gi) || []).length;
  if (nonBlank > 0) warnings.push(`${nonBlank} region(s) do not start blank (fill="#ffffff"); they will be reset to blank in the game.`);
  return { ok: errors.length === 0, regions, errors, warnings };
}

/* ---------------- color-by-number (ages 6-8) ---------------- */

/** Numbered palette for color-by-number: 8 bright, distinct colors. */
export const NUMBER_COLORS: { n: number; hex: string; name: string }[] = [
  { n: 1, hex: '#ff595e', name: 'Red' },
  { n: 2, hex: '#ff8c42', name: 'Orange' },
  { n: 3, hex: '#ffd93d', name: 'Yellow' },
  { n: 4, hex: '#8ac926', name: 'Green' },
  { n: 5, hex: '#1982c4', name: 'Blue' },
  { n: 6, hex: '#6a4c93', name: 'Purple' },
  { n: 7, hex: '#ff5d8f', name: 'Pink' },
  { n: 8, hex: '#6f4e37', name: 'Brown' },
];

/**
 * Deterministic number assignment for a page's regions: a stable
 * pseudo-random walk from the slug so the same page always shows the
 * same numbers, neighboring regions rarely share a number.
 */
export function numberMapFor(slug: string, regions: number): number[] {
  let seed = 0x9e3779b9;
  for (let i = 0; i < slug.length; i++) seed = (seed ^ slug.charCodeAt(i)) >>> 0;
  const next = () => {
    // xorshift32 — well-distributed high bits (an LCG's low bits
    // degenerate into a 1,2,1,2 cycle, caught by tests 2026-12-18).
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >> 17;
    seed ^= seed << 5; seed >>>= 0;
    return seed;
  };
  const out: number[] = [];
  let prev = 0;
  for (let i = 0; i < regions; i++) {
    let n = ((next() >>> 16) % NUMBER_COLORS.length) + 1;
    if (n === prev) n = (n % NUMBER_COLORS.length) + 1;
    out.push(n);
    prev = n;
  }
  return out;
}

/* ---------------- progression: stars, stickers, gallery ----------------
 * Stored only on the child's device (localStorage) — no accounts, no
 * server, no personal data (COPPA-safe by design). */

export interface GalleryItem {
  slug: string;
  title: string;
  finishedAt: string;
  stars: number;
  /** Small PNG thumbnail (data URL) of the finished picture. */
  thumb: string;
  /** Region fills so the picture can be reopened and recolored. */
  fills: Record<number, string>;
}

/**
 * Progressive-reveal progress (shared by Play & Color and Color
 * Twin): how many pictures of each age band are revealed so far,
 * which finished pictures already advanced the reveal, and the age
 * band the child last picked. Logic lives in reveal.ts.
 */
export interface RevealState {
  /** Age band -> revealed prefix length (0 = use the Admin start count). */
  revealed: Record<AgeBand, number>;
  /** Slugs whose first finish already advanced the reveal. */
  counted: string[];
  /** Age band shown first on the next visit. */
  lastBand: AgeBand;
}

export const emptyReveal = (): RevealState => ({
  revealed: { '3-5': 0, '6-8': 0, '9-12': 0 },
  counted: [],
  lastBand: '6-8',
});

export interface ProgressState {
  /** slug -> best stars earned (1-3). */
  stars: Record<string, number>;
  /** slug -> sticker earned (finished at least once). */
  stickers: Record<string, boolean>;
  gallery: GalleryItem[];
  /** Age-based progressive reveal progress (reveal.ts). */
  reveal: RevealState;
}

export const emptyProgress = (): ProgressState => ({ stars: {}, stickers: {}, gallery: [], reveal: emptyReveal() });

export const stickerCount = (p: ProgressState): number =>
  Object.values(p.stickers).filter(Boolean).length;

export const totalStars = (p: ProgressState): number =>
  Object.values(p.stars).reduce((a, b) => a + b, 0);

/**
 * Stars for a finished picture: 1 for finishing, +1 for finishing
 * without Surprise colors, +1 for matching numbers well in
 * color-by-number mode (or for a first finish of a 9-12 page).
 */
export function starsForFinish(opts: { usedSurprise: boolean; numbersMatched: number; numbersTotal: number; ageBand: AgeBand }): number {
  let stars = 1;
  if (!opts.usedSurprise) stars += 1;
  if (opts.numbersTotal > 0 && opts.numbersMatched / opts.numbersTotal >= 0.8) stars += 1;
  else if (opts.numbersTotal === 0 && opts.ageBand === '9-12' && !opts.usedSurprise) stars += 1;
  return Math.min(3, stars);
}

/** Bonus palette unlocks by sticker count (kept gentle: colors only). */
export const PALETTE_UNLOCKS: { stickers: number; label: string; colors: { hex: string; name: string }[] }[] = [
  {
    stickers: 5, label: 'Pastel Party colors',
    colors: [
      { hex: '#ffd6e0', name: 'Baby pink' }, { hex: '#c1f0f6', name: 'Baby blue' },
      { hex: '#fef9c3', name: 'Cream' }, { hex: '#d9f99d', name: 'Lime cream' },
      { hex: '#e9d5ff', name: 'Lilac' }, { hex: '#fed7aa', name: 'Apricot' },
    ],
  },
  {
    stickers: 10, label: 'Neon Pop colors',
    colors: [
      { hex: '#39ff14', name: 'Neon green' }, { hex: '#ff10f0', name: 'Neon pink' },
      { hex: '#00e5ff', name: 'Neon cyan' }, { hex: '#ffe600', name: 'Neon yellow' },
      { hex: '#ff6d00', name: 'Neon orange' }, { hex: '#7c4dff', name: 'Neon violet' },
    ],
  },
  {
    stickers: 20, label: 'Rainbow Surprise',
    colors: [],
  },
];

export const unlockedPalettes = (stickers: number) =>
  PALETTE_UNLOCKS.filter((u) => stickers >= u.stickers);

export const nextUnlock = (stickers: number) =>
  PALETTE_UNLOCKS.find((u) => stickers < u.stickers) || null;

/** Is a page open for this child (bonus lock by stickers)? */
export const pageUnlocked = (page: GamePage, stickers: number): boolean =>
  (page.unlockStickers || 0) <= stickers;

/* ---------------- parent-link validation (Admin) ---------------- */

export function validateParentLink(link: { label: string; href: string; kind: ParentLinkKind; bookSlug: string }): string {
  if (!link.label.trim()) return 'A label is required.';
  const href = link.href.trim();
  if (!href) return 'A link address is required.';
  if (link.kind === 'amazon') {
    let ok = false;
    try {
      const u = new URL(href);
      ok = u.protocol === 'https:' && /(^|\.)amazon\.com$/i.test(u.hostname) && u.searchParams.has('tag');
    } catch { ok = false; }
    return ok ? '' : 'Amazon links must be full https://www.amazon.com links containing tag= (your Associates ID).';
  }
  if (link.kind === 'book') {
    if (!link.bookSlug.trim()) return 'Choose the book this link opens.';
    return href === `/books/${link.bookSlug.trim()}` ? '' : 'Book links must open the chosen book page.';
  }
  if (!href.startsWith('/') && !/^https:\/\//i.test(href)) return 'Internal links start with / (e.g. /capybara).';
  return '';
}

/* ---------------- display helpers ---------------- */

export const AGE_BANDS: { id: AgeBand; label: string }[] = [
  { id: '3-5', label: 'Ages 3-5' },
  { id: '6-8', label: 'Ages 6-8' },
  { id: '9-12', label: 'Ages 9-12' },
];

export const sortGamePages = (pages: GamePage[]): GamePage[] =>
  [...pages].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.title.localeCompare(b.title));

export const sortGameCategories = (cats: GameCategory[]): GameCategory[] =>
  [...cats].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name));

export const sortParentLinks = (links: GameParentLink[]): GameParentLink[] =>
  [...links].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.label.localeCompare(b.label));

/** Public view: published pages in published categories, in order. */
export function publicGameView(pages: GamePage[], categories: GameCategory[], links: GameParentLink[]) {
  const cats = sortGameCategories(categories.filter((c) => c.status === 'published'));
  const catSlugs = new Set(cats.map((c) => c.slug));
  return {
    categories: cats,
    pages: sortGamePages(pages.filter((p) => p.status === 'published' && catSlugs.has(p.categorySlug))),
    parentLinks: sortParentLinks(links.filter((l) => l.status === 'published')),
  };
}
