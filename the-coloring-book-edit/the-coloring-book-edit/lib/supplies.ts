/**
 * Coloring Supplies sold via Amazon affiliate links, managed in
 * Admin -> Coloring Supplies. Stored as JSON in site_settings key
 * 'supplies' (see lib/data.ts) — no SQL/schema change needed.
 * Main /coloring-supplies lists ALL supplies together (tote bags
 * prominent, listed first); each subcategory page shows max 30.
 * Real items only, legitimate SiteStripe Special Links with tag=,
 * original artwork only — never copied Amazon images/prices/ratings.
 */
import type { SupplyCategory } from './types';
export type { Supply, SupplyCategory } from './types';

export const MAX_SUPPLIES_PER_CATEGORY = 30;

export const SUPPLY_CATEGORIES: { slug: SupplyCategory; label: string; emoji: string; blurb: string }[] = [
  { slug: 'tote-bags', label: 'Tote Bags', emoji: '👜', blurb: 'Floral & book-lover totes for coloring days' },
  { slug: 'mugs', label: 'Mugs', emoji: '☕', blurb: 'Cozy floral & capybara mugs for coloring breaks' },
  { slug: 'colored-pencils', label: 'Colored Pencils', emoji: '✏️', blurb: 'Soft, blendable pencils for adult coloring books' },
  { slug: 'markers', label: 'Markers', emoji: '🖍️', blurb: 'Alcohol & water-based markers for bold color' },
  { slug: 'gel-pens', label: 'Gel Pens', emoji: '🖊️', blurb: 'Glitter, metallic & fine gel pens for detail' },
];

export const supplyCategoryLabel = (slug: string) =>
  SUPPLY_CATEGORIES.find((c) => c.slug === slug)?.label || 'Coloring Supplies';
