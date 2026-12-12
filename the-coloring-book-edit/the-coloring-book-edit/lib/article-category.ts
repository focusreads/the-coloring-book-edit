/* Article category labels. Legacy labels from the removed T-Shirts /
 * Hoodies / Supplies sections display as "Guides" everywhere, so old
 * articles keep working without a data migration; editing such an
 * article in admin migrates its stored value to "Guides" on save. */
const LEGACY_ARTICLE_CATEGORIES: Record<string, string> = {
  't-shirt guides': 'Guides',
  't-shirts': 'Guides',
  'tshirt guides': 'Guides',
  hoodies: 'Guides',
  supplies: 'Guides',
  'coloring supplies': 'Guides',
};

export function displayArticleCategory(category: string | undefined | null): string {
  const value = (category || '').trim();
  if (!value) return 'Guides';
  return LEGACY_ARTICLE_CATEGORIES[value.toLowerCase()] || value;
}

export function isLegacyArticleCategory(category: string | undefined | null): boolean {
  return Boolean(category && LEGACY_ARTICLE_CATEGORIES[category.trim().toLowerCase()]);
}
