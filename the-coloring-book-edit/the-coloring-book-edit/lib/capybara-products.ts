/**
 * Capybara Collection products sold via Amazon affiliate links, managed
 * in Admin -> Capybara Collection. Stored as JSON in site_settings key
 * 'capybaraProducts' (see lib/data.ts) — no SQL/schema change needed.
 *
 * Owner decision 2026-12-12: the T-Shirts, Hoodies and Supplies
 * sections were removed everywhere. Capybara designs that lived in
 * Hoodies/Supplies moved into the Capybara Collection under this one
 * product list; non-capybara items (e.g. the Sulayesh floral hoodie)
 * were dropped, and T-shirt data was not migrated (T-Shirts now live
 * on the owner's external shop, wildwayprints.com).
 *
 * Migration fallback: until the first admin save writes the
 * 'capybaraProducts' key, parseCapybaraProducts() derives the list
 * from the legacy 'hoodies'/'supplies' settings (capybara items only).
 * The first save persists 'capybaraProducts' and best-effort deletes
 * the legacy keys, after which this fallback is never used again.
 *
 * Real items only, legitimate SiteStripe Special Links with tag=,
 * original artwork only — never copied Amazon images/prices/ratings.
 */

export type CapybaraProductStatus = 'published' | 'draft' | 'hidden';

export interface CapybaraProduct {
  id: string;
  name: string;
  /** One of CAPYBARA_KINDS slugs. */
  kind: string;
  /** Legitimate Amazon Special Link from SiteStripe (must contain tag=). */
  amazonUrl: string;
  /** Original/authorized artwork only — never a copied Amazon image. */
  imageUrl: string;
  description: string;
  status: CapybaraProductStatus;
  /** Display order within the kind shelf (1 = first). */
  sortOrder?: number;
  /** Admin-managed extra words customers may search for this item. */
  searchKeywords?: string;
}

export const MAX_CAPYBARA_PER_KIND = 30;

export interface CapybaraKind { slug: string; label: string; cta: string; eyebrow: string }

export const CAPYBARA_KINDS: CapybaraKind[] = [
  { slug: 'hoodie', label: 'Hoodies & Wearable Blankets', cta: 'Check This Hoodie on Amazon', eyebrow: 'Cozy layers' },
  { slug: 'mug', label: 'Mugs', cta: 'Check This Mug on Amazon', eyebrow: 'Sip the calm' },
  { slug: 'plush', label: 'Plush & Cozy Gifts', cta: 'Check This Plush on Amazon', eyebrow: 'Cuddle the calm' },
  { slug: 'gift', label: 'Gift Sets', cta: 'Check This Gift Set on Amazon', eyebrow: 'Ready to give' },
  { slug: 'gel-pens', label: 'Gel Pens & Writing', cta: 'Check These Gel Pens on Amazon', eyebrow: 'Write & color calmly' },
  { slug: 'tote-bag', label: 'Tote Bags', cta: 'Check This Bag on Amazon', eyebrow: 'Carry the calm' },
  { slug: 'tshirt', label: 'T-Shirts', cta: 'Check This T-Shirt on Amazon', eyebrow: 'Wear the calm' },
  { slug: 'other', label: 'More Capybara Finds', cta: 'Check This on Amazon', eyebrow: 'More calm' },
];

export const CAPYBARA_KIND_SLUGS: string[] = CAPYBARA_KINDS.map((k) => k.slug);

export const capybaraKind = (slug: string): CapybaraKind =>
  CAPYBARA_KINDS.find((k) => k.slug === slug) || CAPYBARA_KINDS[CAPYBARA_KINDS.length - 1];

export const capybaraKindLabel = (slug: string): string => capybaraKind(slug).label;
export const capybaraKindCta = (slug: string): string => capybaraKind(slug).cta;

type Row = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/** Settings values arrive as parsed JSON (arrays) from Supabase, but a
 *  JSON string is accepted too so the parser works with raw settings. */
function asArray(value: unknown): Row[] {
  let v = value;
  if (typeof v === 'string') {
    try { v = JSON.parse(v); } catch { return []; }
  }
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is Row => Boolean(x) && typeof x === 'object');
}

const normStatus = (v: unknown): CapybaraProductStatus =>
  v === 'published' ? 'published' : v === 'hidden' ? 'hidden' : 'draft';

const normKind = (v: unknown): string =>
  CAPYBARA_KIND_SLUGS.includes(s(v)) ? s(v) : 'other';

function mapProduct(x: Row): CapybaraProduct | null {
  const name = s(x.name || x.title).trim();
  if (!name) return null;
  return {
    id: s(x.id),
    name,
    kind: normKind(x.kind),
    amazonUrl: s(x.amazonUrl || x.affiliateLink),
    imageUrl: s(x.imageUrl),
    description: s(x.description),
    status: normStatus(x.status),
    sortOrder: Number(x.sortOrder) || 0,
    searchKeywords: s(x.searchKeywords),
  };
}

const mentionsCapybara = (x: Row): boolean =>
  `${s(x.title)} ${s(x.name)} ${s(x.description)}`.toLowerCase().includes('capybara');

/** Legacy supplies category -> Capybara Collection kind. */
const SUPPLY_CATEGORY_TO_KIND: Record<string, string> = {
  mugs: 'mug',
  'plush-gifts': 'plush',
  'gel-pens': 'gel-pens',
  'tote-bags': 'tote-bag',
};

/**
 * Parse the Capybara Collection product list from raw site_settings
 * values. When the 'capybaraProducts' key exists it is authoritative.
 * Otherwise the legacy 'hoodies'/'supplies' lists are migrated in
 * memory: only items whose title/description mentions capybara are
 * kept (hoodies -> kind 'hoodie'; supplies mapped by category), with
 * id/name/Amazon link/artwork/description/status preserved.
 */
export function parseCapybaraProducts(values: Record<string, unknown>): CapybaraProduct[] {
  if (values.capybaraProducts !== undefined && values.capybaraProducts !== null) {
    return asArray(values.capybaraProducts)
      .map(mapProduct)
      .filter((x): x is CapybaraProduct => x !== null);
  }
  const migrated: CapybaraProduct[] = [];
  for (const x of asArray(values.hoodies)) {
    if (!mentionsCapybara(x)) continue;
    const p = mapProduct({ ...x, kind: 'hoodie' });
    if (p) migrated.push(p);
  }
  for (const x of asArray(values.supplies)) {
    if (!mentionsCapybara(x)) continue;
    const p = mapProduct({ ...x, kind: SUPPLY_CATEGORY_TO_KIND[s(x.category)] || 'other' });
    if (p) migrated.push(p);
  }
  // Legacy lists could theoretically share an id; keep the first.
  const seen = new Set<string>();
  return migrated.filter((p) => {
    if (!p.id || seen.has(p.id)) return false;
    seen.add(p.id);
    return true;
  });
}
