/**
 * Route A bundled-snapshot segment shaping (2026-12-21 preview).
 *
 * Pure helpers that turn lib/snapshot/public-snapshot.json rows into
 * the exact row shapes the public fetch segments expect, so a failed
 * Supabase segment (e.g. the 402 restriction window) serves the
 * bundled snapshot through the same assembly code as live data.
 * Successful live segments are never replaced. Admin never uses
 * these helpers.
 *
 * @typedef {Record<string, any>} Row
 * @typedef {{ tables: Record<string, Row[]> }} Snapshot
 */

const byCreatedAsc = (a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''));
const byCreatedDesc = (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''));
const bySortOrder = (a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
const published = (rows) => (rows || []).filter((r) => r.status === 'published');
const hasValue = (v) => v !== null && v !== undefined && String(v) !== '';
const isHttp = (v) => /^https?:\/\//i.test(String(v || ''));

/** @param {Snapshot} snap */
export function snapshotCategories(snap) {
  return [...(snap?.tables?.categories || [])].sort(byCreatedAsc);
}

/** @param {Snapshot} snap */
export function snapshotBooks(snap) {
  return published(snap?.tables?.books).sort(byCreatedDesc);
}

/**
 * Light article rows mirroring PUBLIC_COLUMNS.articles: bodies and
 * featured-image payloads stay out of the list fetch exactly as in
 * live mode (the article page loads its own body).
 * @param {Snapshot} snap
 */
export function snapshotArticles(snap) {
  return published(snap?.tables?.articles).sort(byCreatedDesc)
    .map((r) => { const { content, featured_image_url, ...light } = r; return light; });
}

/** @param {Snapshot} snap */
export function snapshotReviews(snap) {
  return published(snap?.tables?.book_reviews).sort(byCreatedDesc);
}

/**
 * @param {Snapshot} snap
 * @param {string[]} productKeys
 */
export function snapshotSettingsBase(snap, productKeys) {
  return (snap?.tables?.site_settings || [])
    .filter((r) => !r.is_secret && !productKeys.includes(r.key));
}

/**
 * @param {Snapshot} snap
 * @param {string} key
 */
export function snapshotSettingsRow(snap, key) {
  return (snap?.tables?.site_settings || []).find((r) => r.key === key && !r.is_secret) || null;
}

/**
 * Slug rows for the "which rows have artwork" segments.
 * @param {Snapshot} snap @param {string} table @param {string} column
 */
export function snapshotImageSlugs(snap, table, column) {
  return published(snap?.tables?.[table])
    .filter((r) => hasValue(r[column]))
    .map((r) => ({ slug: r.slug }));
}

/**
 * Slug + external URL rows for the Storage-phase-2 segments.
 * @param {Snapshot} snap @param {string} table @param {string} column
 */
export function snapshotExternalImages(snap, table, column) {
  return published(snap?.tables?.[table])
    .filter((r) => isHttp(r[column]))
    .map((r) => ({ slug: r.slug, [column]: r[column] }));
}

/**
 * Full published article row (with body) for the article page
 * fallback, or null when the slug is not in the snapshot.
 * @param {Snapshot} snap @param {string} slug
 */
export function snapshotArticleBySlug(snap, slug) {
  return published(snap?.tables?.articles).find((r) => r.slug === slug) || null;
}

/**
 * Game tables + settings value for the Play & Color fallback.
 * @param {Snapshot} snap
 */
export function snapshotGame(snap) {
  const settingsRow = snapshotSettingsRow(snap, 'gameSettings');
  return {
    pages: [...(snap?.tables?.game_pages || [])].sort(bySortOrder),
    categories: [...(snap?.tables?.game_categories || [])].sort(bySortOrder),
    parentLinks: [...(snap?.tables?.game_parent_links || [])].sort(bySortOrder),
    settingsValue: settingsRow?.value,
  };
}
