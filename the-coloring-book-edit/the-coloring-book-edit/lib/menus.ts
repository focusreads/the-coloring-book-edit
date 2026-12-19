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
    { id: 'header-play', label: 'Play & Color', href: '/play', builtin: true },
    { id: 'header-color-twin', label: 'Color Twin', href: '/play/color-twin', builtin: true },
    { id: 'header-10', label: 'Blog', href: '/blog', builtin: true },
  ],
  footerExploreMenu: [
    ['Home', '/'], ['Book Reviews', '/reviews'], ['Book Comparisons', '/comparisons'],
    ['Best Book Collections', '/collections'], ['Blog', '/blog'], ['Play & Color', '/play'],
    ['Color Twin', '/play/color-twin'],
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
    // T-Shirts now lives on the owner's external shop (2026-12-12):
    // any stored /t-shirts menu link points there instead.
    const rewriteTshirts = (list: MenuItem[]): MenuItem[] => list.map((it) => ({
      ...it,
      href: it.href === '/t-shirts' || it.href.startsWith('/t-shirts/') ? 'https://wildwayprints.com/' : it.href,
      children: it.children ? rewriteTshirts(it.children) : undefined,
    }));
    // Hoodies and Supplies sections were removed entirely (owner
    // decision 2026-12-12): stored menu items for them disappear.
    // The empty Cozy/Botanical/Seasonal categories were removed too:
    // stored menu items/children pointing at them disappear as well.
    const removedCategoryHrefs = new Set([
      '/category/cozy-coloring-books', '/category/botanical-coloring-books', '/category/seasonal-coloring-books',
    ]);
    const migrated = rewriteTshirts(items)
      .map((it) => ({ ...it, children: it.children?.filter((c) => !removedCategoryHrefs.has(c.href)) }))
      .filter((it) =>
        !/^\/(hoodies|coloring-supplies)(\/|$)/.test(it.href) && !removedCategoryHrefs.has(it.href)
        // Sir 2026-12-13: T-Shirts moved from header/Explore menus into the
        // footer "Our More Websites" block — stored menu copies disappear.
        && it.id !== 'header-7' && it.href !== 'https://wildwayprints.com/');
    if (!migrated.length) return DEFAULT_MENUS[key];
    // Play & Color game (2026-12-18): stored menus from before the game
    // get the built-in item once (header: before Blog; footer: appended).
    // Sir can rename/hide/reorder it in Admin like any built-in item.
    const withPlayItem = (list: MenuItem[]): MenuItem[] => {
      if (key === 'footerTrustMenu' || list.some((x) => x.href === '/play')) return list;
      const item: MenuItem = { id: `${key}-play`, label: 'Play & Color', href: '/play', builtin: true };
      if (key === 'headerMenu') {
        const blogIdx = list.findIndex((x) => x.href === '/blog');
        if (blogIdx >= 0) return [...list.slice(0, blogIdx), item, ...list.slice(blogIdx)];
      }
      return [...list, item];
    };
    // Color Twin (2026-12-19): stored menus from before Color Twin get
    // the built-in item once, right after Play & Color (header: else
    // before Blog; footer Explore: else appended). Sir can rename/hide/
    // reorder it in Admin like any built-in item.
    const withTwinItem = (list: MenuItem[]): MenuItem[] => {
      if (key === 'footerTrustMenu' || list.some((x) => x.href === '/play/color-twin')) return list;
      const item: MenuItem = { id: `${key}-color-twin`, label: 'Color Twin', href: '/play/color-twin', builtin: true };
      const playIdx = list.findIndex((x) => x.href === '/play');
      if (playIdx >= 0) return [...list.slice(0, playIdx + 1), item, ...list.slice(playIdx + 1)];
      if (key === 'headerMenu') {
        const blogIdx = list.findIndex((x) => x.href === '/blog');
        if (blogIdx >= 0) return [...list.slice(0, blogIdx), item, ...list.slice(blogIdx)];
      }
      return [...list, item];
    };
    // One-menu migration (2026-12-12): a stored header menu from before the
    // grouping still lists book niches as separate top-level items. Group
    // every /category/*-coloring-books item under one "Coloring Books" menu
    // (keeping admin labels/order/hidden flags), filling any missing niche.
    if (key === 'headerMenu' && !migrated.some((x) => x.children?.length)) {
      const isBookCat = (x: MenuItem) => /^\/category\/[a-z-]+-coloring-books$/.test(x.href);
      const cats = migrated.filter(isBookCat);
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
        for (const item of migrated) {
          if (isBookCat(item)) {
            if (!placed) { out.push(grouped); placed = true; }
          } else out.push(item);
        }
        return withTwinItem(withPlayItem(out));
      }
    }
    return withTwinItem(withPlayItem(migrated));
  } catch {
    return DEFAULT_MENUS[key];
  }
}

export const visibleMenu = (settings: Record<string, string>, key: MenuKey): MenuItem[] =>
  parseMenu(settings, key).filter((x) => !x.hidden && x.label.trim() && x.href.trim());
