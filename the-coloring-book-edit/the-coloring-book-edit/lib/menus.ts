/**
 * Admin-managed header/footer menus.
 *
 * Stored as JSON strings in site_settings (db.settings.headerMenu,
 * db.settings.footerExploreMenu, db.settings.footerTrustMenu) — no SQL.
 * Sir controls every item from Admin → Website Appearance → Menus:
 * add custom items, edit label/URL, reorder, hide/show, delete custom
 * items; built-in items can be hidden/renamed/reordered (delete = hide,
 * so routes keep working). Defaults below match the live site exactly.
 * Hidden items disappear from header/footer only; the page still works.
 */
export interface MenuItem {
  id: string;
  label: string;
  href: string;
  hidden?: boolean;
  builtin?: boolean;
}

export type MenuKey = 'headerMenu' | 'footerExploreMenu' | 'footerTrustMenu';

export const DEFAULT_MENUS: Record<MenuKey, MenuItem[]> = {
  headerMenu: [
    ['Home', '/'], ['Adult Coloring', '/category/adult-coloring-books'],
    ['Floral Books', '/category/floral-coloring-books'], ['Cozy Books', '/category/cozy-coloring-books'],
    ['Kids Books', '/category/kids-coloring-books'], ['Book Reviews', '/reviews'],
    ['Capybara Collection', '/capybara'], ['T-Shirts', '/t-shirts'], ['Hoodies', '/hoodies'],
    ['Supplies', '/coloring-supplies'], ['Blog', '/blog'],
  ].map(([label, href], i) => ({ id: `header-${i}`, label, href, builtin: true })),
  footerExploreMenu: [
    ['Home', '/'], ['Book Reviews', '/reviews'], ['Book Comparisons', '/comparisons'],
    ['Best Book Collections', '/collections'], ['T-Shirts', '/t-shirts'], ['Hoodies', '/hoodies'],
    ['Coloring Supplies', '/coloring-supplies'], ['Blog', '/blog'],
    ['About Us', '/about'], ['Contact Us', '/contact'],
  ].map(([label, href], i) => ({ id: `explore-${i}`, label, href, builtin: true })),
  footerTrustMenu: [
    ['Privacy Policy', '/privacy'], ['Affiliate Disclosure', '/affiliate-disclosure'],
    ['Terms & Conditions', '/terms'],
  ].map(([label, href], i) => ({ id: `trust-${i}`, label, href, builtin: true })),
};

export function parseMenu(settings: Record<string, string>, key: MenuKey): MenuItem[] {
  try {
    const raw = settings[key];
    if (!raw) return DEFAULT_MENUS[key];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_MENUS[key];
    const items = parsed
      .filter((x) => x && typeof x.label === 'string' && typeof x.href === 'string')
      .map((x, i) => ({
        id: String(x.id || `${key}-${i}`), label: x.label, href: x.href,
        hidden: Boolean(x.hidden), builtin: Boolean(x.builtin),
      }));
    return items.length ? items : DEFAULT_MENUS[key];
  } catch {
    return DEFAULT_MENUS[key];
  }
}

export const visibleMenu = (settings: Record<string, string>, key: MenuKey): MenuItem[] =>
  parseMenu(settings, key).filter((x) => !x.hidden && x.label.trim() && x.href.trim());
