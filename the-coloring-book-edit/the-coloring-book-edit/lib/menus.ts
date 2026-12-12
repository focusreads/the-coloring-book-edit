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
  children?: MenuItem[];
}

export type MenuKey = 'headerMenu' | 'footerExploreMenu' | 'footerTrustMenu';

const BOOK_MENU_CHILDREN: MenuItem[] = [
  ['All Coloring Books', '/collections'],
  ['Adult Coloring Books', '/category/adult-coloring-books'],
  ['Floral Coloring Books', '/category/floral-coloring-books'],
  ['Cozy Coloring Books', '/category/cozy-coloring-books'],
  ['Mandala Coloring Books', '/category/mandala-coloring-books'],
  ['Kids Coloring Books', '/category/kids-coloring-books'],
  ['Animal Coloring Books', '/category/animal-coloring-books'],
].map(([label, href], i) => ({ id: `header-books-${i}`, label, href, builtin: true }));

export const DEFAULT_MENUS: Record<MenuKey, MenuItem[]> = {
  // Sir's rule (2026-12-12): all coloring books live under ONE menu name,
  // "Coloring Books", with the niches inside it — no scattered book links.
  headerMenu: [
    { id: 'header-0', label: 'Home', href: '/', builtin: true },
    { id: 'header-books', label: 'Coloring Books', href: '/collections', builtin: true, children: BOOK_MENU_CHILDREN },
    { id: 'header-5', label: 'Book Reviews', href: '/reviews', builtin: true },
    { id: 'header-6', label: 'Capybara Collection', href: '/capybara', builtin: true },
    { id: 'header-7', label: 'T-Shirts', href: '/t-shirts', builtin: true },
    { id: 'header-8', label: 'Hoodies', href: '/hoodies', builtin: true },
    { id: 'header-9', label: 'Supplies', href: '/coloring-supplies', builtin: true },
    { id: 'header-10', label: 'Blog', href: '/blog', builtin: true },
  ],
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
    const mapItem = (x: Record<string, unknown>, i: number): MenuItem => ({
      id: String(x.id || `${key}-${i}`), label: x.label as string, href: x.href as string,
      hidden: Boolean(x.hidden), builtin: Boolean(x.builtin),
      children: Array.isArray(x.children)
        ? (x.children as Record<string, unknown>[])
          .filter((c) => c && typeof c.label === 'string' && typeof c.href === 'string')
          .map((c, j) => mapItem(c, j))
        : undefined,
    });
    const items = parsed
      .filter((x) => x && typeof x.label === 'string' && typeof x.href === 'string')
      .map(mapItem);
    if (!items.length) return DEFAULT_MENUS[key];
    // One-menu migration (2026-12-12): a stored header menu from before the
    // grouping still lists book niches as separate top-level items. Group
    // every /category/*-coloring-books item under one "Coloring Books" menu
    // (keeping admin labels/order/hidden flags), filling any missing niche.
    if (key === 'headerMenu' && !items.some((x) => x.children?.length)) {
      const isBookCat = (x: MenuItem) => /^\/category\/[a-z-]+-coloring-books$/.test(x.href);
      const cats = items.filter(isBookCat);
      if (cats.length) {
        const have = new Set(cats.map((c) => c.href));
        const children = [
          { id: 'header-books-0', label: 'All Coloring Books', href: '/collections', builtin: true },
          ...cats,
          ...BOOK_MENU_CHILDREN.filter((c) => c.href !== '/collections' && !have.has(c.href)),
        ];
        const grouped: MenuItem = { id: 'header-books', label: 'Coloring Books', href: '/collections', builtin: true, children };
        const out: MenuItem[] = [];
        let placed = false;
        for (const item of items) {
          if (isBookCat(item)) {
            if (!placed) { out.push(grouped); placed = true; }
          } else out.push(item);
        }
        return out;
      }
    }
    return items;
  } catch {
    return DEFAULT_MENUS[key];
  }
}

export const visibleMenu = (settings: Record<string, string>, key: MenuKey): MenuItem[] =>
  parseMenu(settings, key).filter((x) => !x.hidden && x.label.trim() && x.href.trim());
