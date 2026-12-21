/**
 * Wildway Prints design ads (owner's own shop) on THE COLORING BOOK
 * EDIT — Admin -> Wildway Ads. Stored as JSON in site_settings key
 * 'wildwayAds' (see lib/data.ts) — no SQL/schema change needed.
 * Mirrors the Capybara Collection pattern (lib/capybara-products.ts).
 *
 * Owner rules (2026-12-20/21): only our own Wildway ads on this site
 * (no third-party ads); design exact, never cropped (contain-fit
 * 4/5 cards); whole card clickable to that design's exact
 * wildwayprints.com campaign page; real Wildway logo +
 * wildwayprints.com on every card; no prices, ratings or fake
 * badges on cards. Placement plan:
 * hidden_files/wildway-ads-placement-plan-2026-12-20/PLACEMENT-PLAN.md
 *
 * Fallback: until the first Admin save writes the 'wildwayAds' key,
 * parseWildwayAds() serves DEFAULT_WILWAY_ADS (the three owner-
 * approved mockups), so the /capybara shelf works from deploy day
 * with zero Admin steps. The first Admin save persists the key and
 * the defaults are never used again (deleting every ad then keeps
 * the shelf empty, as the owner intends).
 */

export type WildwayAdStatus = 'published' | 'draft' | 'hidden';

export interface WildwayAd {
  id: string;
  /** Design name shown on the card, e.g. "We Ride at Dawn — Raccoon & Capybara". */
  name: string;
  /** Short slug used for UTM campaign attribution. */
  slug: string;
  /** Exact Wildway Prints campaign/product URL (host-validated). */
  url: string;
  /** Mockup image (1200x1500 master; /images/... path, Storage URL, or media ref). */
  imageUrl: string;
  /** Descriptive alt text (required; honest, no keyword stuffing). */
  alt: string;
  /** One short honest line under the name. */
  line: string;
  /** Small card tag, e.g. "Hoodie & Tee". */
  tag: string;
  /** Theme slugs (WILWAY_THEMES). */
  themes: string[];
  /** Placement slot ids (WILWAY_PLACEMENTS). */
  placements: string[];
  status: WildwayAdStatus;
  /** Display order within a slot (1 = first). */
  sortOrder: number;
  /** Optional CTA text override; empty = default. */
  ctaText: string;
}

export const MAX_WILWAY_ADS = 120;
export const WILWAY_LOGO_URL = '/images/wildway/wildway-prints-logo.png';
export const WILWAY_DEFAULT_CTA = 'See it on Wildway Prints →';
export const WILWAY_DEFAULT_LABEL = 'From our shop · Wildway Prints';
export const WILWAY_SHOP_NOTE = 'Wildway Prints is our own shop — designs are printed to order; prices, sizes and colors are on each product page.';

export const WILWAY_THEMES: string[] = [
  'capybara', 'floral', 'wildflower', 'animal', 'cat', 'dog', 'kids',
  'valentine', 'christmas-winter', 'book-lover', 'cozy', 'mandala', 'general',
];

/** Placement slot ids from the placement plan (§2.14). */
export const WILWAY_PLACEMENTS: string[] = [
  'P1', 'A1', 'H1', 'B1', 'K1', 'C1', 'L1', 'R1', 'R2', 'T1', 'M1', 'G1',
];

/** Slots wired into pages. Round 1 (2026-12-21): P1. Round 2
 *  (2026-12-21, owner-approved): every remaining plan slot except
 *  G1 (play/color-twin parent gate — separate owner decision). */
export const WILWAY_ACTIVE_PLACEMENTS: string[] = [
  'P1', 'A1', 'H1', 'B1', 'K1', 'C1', 'L1', 'R1', 'R2', 'T1', 'M1',
];

/** The three owner-approved mockups (sample accepted 2026-12-21). */
export const DEFAULT_WILWAY_ADS: WildwayAd[] = [
  {
    id: 'wildway-we-ride-at-dawn',
    name: 'We Ride at Dawn — Raccoon & Capybara',
    slug: 'we-ride-at-dawn',
    url: 'https://wildwayprints.com/campaign/cuteraccooncapybara',
    imageUrl: '/images/wildway/we-ride-at-dawn-hoodie.jpg',
    alt: 'Charcoal hoodie mockup with a raccoon knight riding a capybara under a dawn sun — Wildway Prints design',
    line: 'A brave little raccoon knight riding his capybara at sunrise. Printed to order in our own shop.',
    tag: 'Hoodie & Tee',
    themes: ['capybara', 'animal', 'valentine', 'general'],
    placements: ['P1', 'A1', 'H1', 'B1', 'K1', 'C1', 'L1', 'R1', 'R2', 'T1', 'M1'],
    status: 'published',
    sortOrder: 1,
    ctaText: '',
  },
  {
    id: 'wildway-capybara-valentine',
    name: "Capybara Heart — Happy Valentine's Day",
    slug: 'capybara-valentine',
    url: 'https://wildwayprints.com/campaign/capybaravalentineshir',
    imageUrl: '/images/wildway/capybara-valentine-hoodie.jpg',
    alt: "Cream hoodie mockup with eleven capybaras arranged in a heart and Happy Valentine's Day text — Wildway Prints design",
    line: 'Eleven little capybaras in a heart, with bows, scarves and a gift box. Printed to order in our own shop.',
    tag: 'Hoodie & Tee',
    themes: ['capybara', 'valentine', 'general'],
    placements: ['P1', 'A1', 'H1', 'B1', 'K1', 'C1', 'L1', 'R1', 'R2', 'T1', 'M1'],
    status: 'published',
    sortOrder: 2,
    ctaText: '',
  },
  {
    id: 'wildway-proud-corgi-dad',
    name: 'Proud Corgi Dad',
    slug: 'proud-corgi-dad',
    url: 'https://wildwayprints.com/campaign/proudcorgidadshirt',
    imageUrl: '/images/wildway/proud-corgi-dad-hoodie.jpg',
    alt: 'Navy hoodie mockup with a cowboy walking a corgi and Proud Corgi Dad text — Wildway Prints design',
    line: 'For the dad whose best friend has four short legs. Printed to order in our own shop.',
    tag: 'Hoodie & Tee',
    themes: ['animal', 'dog', 'general'],
    // Every wired slot except P1: the Capybara page shelf is
    // capybara designs only (plan §2.7).
    placements: ['A1', 'H1', 'B1', 'K1', 'C1', 'L1', 'R1', 'R2', 'T1', 'M1'],
    status: 'published',
    sortOrder: 3,
    ctaText: '',
  },
];

/** Only our own store may ever be linked from an ad card. */
export function isWildwayUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /(^|\.)wildwayprints\.com$/i.test(u.hostname);
  } catch {
    return false;
  }
}

type Row = Record<string, unknown>;
const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

function asArray(value: unknown): Row[] {
  let v = value;
  if (typeof v === 'string') {
    try { v = JSON.parse(v); } catch { return []; }
  }
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is Row => Boolean(x) && typeof x === 'object');
}

const normStatus = (v: unknown): WildwayAdStatus =>
  v === 'published' ? 'published' : v === 'hidden' ? 'hidden' : 'draft';

const normList = (v: unknown, allowed: string[]): string[] => {
  const raw = Array.isArray(v) ? v.map(s) : s(v).split(',');
  const out: string[] = [];
  for (const x of raw) {
    const t = x.trim().toLowerCase();
    if (t && allowed.includes(t) && !out.includes(t)) out.push(t);
  }
  return out;
};

const slugifyAd = (v: string): string =>
  v.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function mapAd(x: Row): WildwayAd | null {
  const name = s(x.name || x.title).trim();
  if (!name) return null;
  const slug = slugifyAd(s(x.slug)) || slugifyAd(name);
  return {
    id: s(x.id) || `wildway-${slug}`,
    name,
    slug,
    url: s(x.url).trim(),
    imageUrl: s(x.imageUrl),
    alt: s(x.alt).trim(),
    line: s(x.line || x.description).trim(),
    tag: s(x.tag).trim(),
    themes: normList(x.themes, WILWAY_THEMES),
    placements: normList(x.placements, WILWAY_PLACEMENTS.map((p) => p.toLowerCase())).map((p) => p.toUpperCase()),
    status: normStatus(x.status),
    sortOrder: Number(x.sortOrder) || 0,
    ctaText: s(x.ctaText).trim(),
  };
}

/**
 * Parse the Wildway Ads list from raw site_settings values. When the
 * 'wildwayAds' key exists it is authoritative (an empty array means
 * the owner removed every ad — slots stay empty). While the key is
 * absent, the approved defaults are served.
 */
export function parseWildwayAds(values: Record<string, unknown>): WildwayAd[] {
  if (values.wildwayAds !== undefined && values.wildwayAds !== null) {
    return asArray(values.wildwayAds)
      .map(mapAd)
      .filter((x): x is WildwayAd => x !== null);
  }
  return DEFAULT_WILWAY_ADS.map((a) => ({ ...a, themes: [...a.themes], placements: [...a.placements] }));
}

/** Master switch (Admin → Wildway Ads). ''/'on' = on, 'off' = off. */
export const wildwayAdsEnabled = (settings: Record<string, string>): boolean =>
  (settings.wildwayAdsEnabled || 'on').trim().toLowerCase() !== 'off';

/** Per-placement switch. Only wired slots can ever show; the Admin
 *  toggle (wildwayPlacement<P1> etc.) defaults to on for wired slots. */
export const wildwayPlacementEnabled = (settings: Record<string, string>, placement: string): boolean =>
  WILWAY_ACTIVE_PLACEMENTS.includes(placement)
  && (settings[`wildwayPlacement${placement}`] || 'on').trim().toLowerCase() !== 'off';

export const wildwayLabel = (settings: Record<string, string>): string =>
  (settings.wildwayLabel || '').trim() || WILWAY_DEFAULT_LABEL;

/** Append first-party attribution at render time (never stored). */
export function withWildwayUtm(url: string, ad: WildwayAd, placement: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set('utm_source', 'thecoloringbookedit');
    u.searchParams.set('utm_medium', 'wildway-ad');
    u.searchParams.set('utm_campaign', ad.slug || 'wildway');
    u.searchParams.set('utm_content', placement.toLowerCase());
    return u.toString();
  } catch {
    return url;
  }
}

export interface PickOptions {
  /** When no themed ad matches, fall back to 'general' ads
   *  (homepage/blog only per plan §6.7; themed slots hide). */
  allowGeneralFallback?: boolean;
  /** Design slugs to exclude (e.g. an article's own design). */
  excludeSlugs?: string[];
}

/**
 * Resolve the ads for one slot: master + placement switches on,
 * published only, host-validated URL, image present, placement
 * assigned, theme-matched (empty themes = any), sorted by
 * sortOrder then name, one card per design, capped at max.
 */
export function pickWildwayAds(
  ads: WildwayAd[],
  settings: Record<string, string>,
  placement: string,
  themes: string[],
  max: number,
  options: PickOptions = {},
): WildwayAd[] {
  if (!wildwayAdsEnabled(settings) || !wildwayPlacementEnabled(settings, placement)) return [];
  const wanted = themes.map((t) => t.toLowerCase()).filter((t) => WILWAY_THEMES.includes(t));
  const excluded = new Set((options.excludeSlugs || []).map((x) => x.toLowerCase()));
  const eligible = ads.filter((a) =>
    a.status === 'published'
    && isWildwayUrl(a.url)
    && Boolean(a.imageUrl)
    && a.placements.includes(placement)
    && !excluded.has(a.slug.toLowerCase()));
  const themed = wanted.length
    ? eligible.filter((a) => a.themes.some((t) => wanted.includes(t)))
    : eligible;
  const pool = themed.length || !options.allowGeneralFallback
    ? themed
    : eligible.filter((a) => a.themes.includes('general'));
  const seen = new Set<string>();
  return [...pool]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name))
    .filter((a) => {
      if (seen.has(a.slug)) return false;
      seen.add(a.slug);
      return true;
    })
    .slice(0, Math.max(0, max));
}

/* ---------- theme resolvers (plan §2.3.1; used by later rounds) ---------- */

export function themesForBookCategory(categorySlug: string): string[] {
  switch ((categorySlug || '').toLowerCase()) {
    case 'floral-coloring-books': return ['floral', 'wildflower'];
    case 'animal-coloring-books': return ['animal', 'cat', 'dog'];
    case 'kids-coloring-books': return ['capybara', 'kids'];
    case 'mandala-coloring-books': return ['mandala', 'book-lover', 'cozy'];
    case 'adult-coloring-books': return ['book-lover', 'cozy'];
    default: return ['general'];
  }
}

export function themesForArticle(article: { category?: string; slug?: string; title?: string }): string[] {
  const hay = `${article.category || ''} ${article.slug || ''} ${article.title || ''}`.toLowerCase();
  if (hay.includes('valentine')) return ['valentine', 'capybara'];
  if (hay.includes('capybara')) return ['capybara'];
  if (/(floral|flower|garden|botanical)/.test(hay)) return ['floral', 'wildflower'];
  if (/(animal|cat|dog|corgi|frog|raccoon)/.test(hay)) return ['animal', 'cat', 'dog'];
  if (/(kids|children|child)/.test(hay)) return ['capybara', 'kids'];
  if (/(mandala|stress|calm|adult)/.test(hay)) return ['mandala', 'book-lover', 'cozy'];
  if (/(christmas|winter)/.test(hay)) return ['christmas-winter', 'cozy'];
  return ['general'];
}

/** Heading for the category-page strip (plan §2.5 "Wear the {theme}"). */
export function wearHeadingForBookCategory(categorySlug: string): string {
  switch ((categorySlug || '').toLowerCase()) {
    case 'floral-coloring-books': return 'Wear the Flowers';
    case 'animal-coloring-books': return 'Wear the Animals';
    case 'kids-coloring-books': return 'Wear the Capybaras';
    case 'mandala-coloring-books': return 'Wear the Calm';
    case 'adult-coloring-books': return 'Wear the Cozy';
    default: return 'Wear the Calm';
  }
}

/**
 * Design slugs an article must NOT re-show in its A1 block: a
 * dedicated Wildway design article already links its own design in
 * the body, so the end block shows other designs instead (plan
 * §2.3). Detected by campaign URL in the body, with slug-keyword
 * backstops for the known design articles.
 */
export function ownDesignSlugsForArticle(
  article: { slug?: string; content?: string },
  ads: WildwayAd[],
): string[] {
  const slug = (article.slug || '').toLowerCase();
  const content = article.content || '';
  const out = new Set<string>();
  for (const ad of ads) {
    if (ad.url && content.includes(ad.url)) out.add(ad.slug);
  }
  if (slug.includes('corgi')) out.add('proud-corgi-dad');
  if (slug.includes('raccoon')) out.add('we-ride-at-dawn');
  if (slug.includes('capybara') && /(t-shirt|shirt|hoodie)/.test(slug)) out.add('capybara-valentine');
  return [...out];
}

/**
 * Blog in-feed card (slot B1): one general design, rotating by
 * page number so deeper pages show different designs (plan §2.2).
 * Returns null when the slot is off or nothing qualifies.
 */
export function blogWildwayAd(
  ads: WildwayAd[],
  settings: Record<string, string>,
  page: number,
): WildwayAd | null {
  const picks = pickWildwayAds(ads, settings, 'B1', ['general'], MAX_WILWAY_ADS, { allowGeneralFallback: true });
  if (!picks.length) return null;
  const p = Math.max(1, Math.floor(page) || 1);
  return picks[(p - 1) % picks.length];
}
