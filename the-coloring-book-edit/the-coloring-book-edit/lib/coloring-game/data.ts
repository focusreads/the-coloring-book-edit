import { getSupabase } from '../supabase';
import {
  AgeBand, DEFAULT_GAME_SETTINGS, GameCategory, GamePage, GameParentLink, GameSettings, GameStatus,
  ParentLinkKind, STARTER_GAME_CATEGORIES, STARTER_GAME_PAGES, STARTER_PARENT_LINKS,
} from './game';
import { parseRevealStartCounts } from './reveal';
// Route A survival layer (2026-12-21 preview): public game artwork
// renders from repo-static /media/game/... when staged, and a failed
// game-table read serves the bundled snapshot (all published
// designs) before the 45-page starter set. Admin game data
// (fetchAdminGame) never uses the snapshot or the rewrite. The
// helpers load lazily with the bundle (server-only), which also
// keeps this module compilable by the plain-tsc test build.
type GameBundle = {
  snapshot: any; mediaIndex: any;
  rewriteMediaUrl: (url: string, index: any) => string;
  snapshotGame: (snap: any) => any;
};
let gameBundle: GameBundle | null = null;
let gameBundleTried = false;
async function loadGameBundle(): Promise<GameBundle | null> {
  if (typeof window !== 'undefined') return null;
  if (gameBundleTried) return gameBundle;
  gameBundleTried = true;
  try {
    const [snap, idx, rwMod, snapMod] = await Promise.all([
      import('../snapshot/public-snapshot.json'),
      import('../snapshot/media-index.json'),
      import('../media-rewrite.mjs'),
      import('../snapshot/snapshot.mjs'),
    ]);
    gameBundle = {
      snapshot: (snap as any).default ?? snap,
      mediaIndex: (idx as any).default ?? idx,
      rewriteMediaUrl: (rwMod as any).rewriteMediaUrl,
      snapshotGame: (snapMod as any).snapshotGame,
    };
  } catch {
    gameBundle = null;
  }
  return gameBundle;
}
const rwGame = (bundle: GameBundle | null, url: string): string =>
  (bundle ? bundle.rewriteMediaUrl(url, bundle.mediaIndex) : url);
const rewriteGamePages = (bundle: GameBundle | null, pages: GamePage[]): GamePage[] =>
  pages.map((p) => ({ ...p, svgUrl: rwGame(bundle, p.svgUrl), thumbUrl: rwGame(bundle, p.thumbUrl) }));

/**
 * Coloring game data layer (Admin panel build, 2026-12-18).
 *
 * Tables (SQL draft: supabase/game-admin-panel-2026-12-18.sql):
 *   game_categories, game_pages, game_parent_links
 * Settings live in site_settings key 'gameSettings' (existing pattern).
 *
 * Resilience contract (sir's architecture rule): the game NEVER
 * renders blank because the database is slow, down, or the game SQL
 * has not been run yet. Any failure serves the bundled starter set
 * (last-known-good) and flags `degraded`. A successful query that
 * returns rows is authoritative — even if every page is hidden, the
 * game shows an honest "new pictures coming soon" state instead of
 * resurrecting starter pages sir deliberately hid.
 */

type Row = Record<string, any>;
const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const normStatus = (v: unknown): GameStatus => (v === 'published' ? 'published' : v === 'hidden' ? 'hidden' : 'draft');
const normAge = (v: unknown): AgeBand => (v === '3-5' || v === '9-12' ? v : '6-8');
const normKind = (v: unknown): ParentLinkKind => (v === 'book' ? 'book' : v === 'amazon' ? 'amazon' : 'internal');

export const GAME_PAGE_COLUMNS =
  'id,slug,title,category_slug,age_band,svg_url,thumb_url,region_count,color_by_number,unlock_stickers,status,sort_order,seo_title,meta_description,focus_keyword';
export const GAME_CATEGORY_COLUMNS = 'id,name,slug,description,status,sort_order,seo_title,seo_description';
export const GAME_LINK_COLUMNS = 'id,label,href,kind,book_slug,status,sort_order';

export const mapGameCategory = (r: Row): GameCategory => ({
  id: s(r.id), name: s(r.name), slug: s(r.slug), description: s(r.description),
  status: normStatus(r.status), sortOrder: Number(r.sort_order) || 0,
  seoTitle: s(r.seo_title), seoDescription: s(r.seo_description),
});

export const mapGamePage = (r: Row): GamePage => ({
  id: s(r.id), slug: s(r.slug), title: s(r.title), categorySlug: s(r.category_slug),
  ageBand: normAge(r.age_band), svgUrl: s(r.svg_url), thumbUrl: s(r.thumb_url),
  regionCount: Number(r.region_count) || 0, colorByNumber: Boolean(r.color_by_number),
  unlockStickers: Number(r.unlock_stickers) || 0, status: normStatus(r.status),
  sortOrder: Number(r.sort_order) || 0, seoTitle: s(r.seo_title),
  metaDescription: s(r.meta_description), focusKeyword: s(r.focus_keyword),
});

export const mapGameParentLink = (r: Row): GameParentLink => ({
  id: s(r.id), label: s(r.label), href: s(r.href), kind: normKind(r.kind),
  bookSlug: s(r.book_slug), status: normStatus(r.status), sortOrder: Number(r.sort_order) || 0,
});

export function parseGameSettings(value: unknown): GameSettings {
  if (!value || typeof value !== 'object') return { ...DEFAULT_GAME_SETTINGS };
  const v = value as Row;
  return {
    enabled: v.enabled !== false,
    pageTitle: s(v.pageTitle) || DEFAULT_GAME_SETTINGS.pageTitle,
    pageHeading: s(v.pageHeading) || DEFAULT_GAME_SETTINGS.pageHeading,
    pageIntro: s(v.pageIntro) || DEFAULT_GAME_SETTINGS.pageIntro,
    seoTitle: s(v.seoTitle) || DEFAULT_GAME_SETTINGS.seoTitle,
    seoDescription: s(v.seoDescription) || DEFAULT_GAME_SETTINGS.seoDescription,
    seoKeywords: s(v.seoKeywords) || DEFAULT_GAME_SETTINGS.seoKeywords,
    parentsHeading: s(v.parentsHeading) || DEFAULT_GAME_SETTINGS.parentsHeading,
    parentsIntro: s(v.parentsIntro) || DEFAULT_GAME_SETTINGS.parentsIntro,
    colorTwinEnabled: v.colorTwinEnabled !== false,
    colorTwinDisabledSlugs: Array.isArray(v.colorTwinDisabledSlugs)
      ? v.colorTwinDisabledSlugs.filter((x): x is string => typeof x === 'string')
      : [],
    colorTwinVariants: v.colorTwinVariants && typeof v.colorTwinVariants === 'object'
      ? Object.fromEntries(Object.entries(v.colorTwinVariants as Row)
        .filter(([, val]) => Array.isArray(val))
        .map(([k, val]) => [k, (val as unknown[]).filter((n): n is number => Number.isInteger(n))]))
      : {},
    revealEnabled: v.revealEnabled !== false,
    revealStartCounts: parseRevealStartCounts(v.revealStartCounts),
  };
}

export interface GameContent {
  pages: GamePage[];
  categories: GameCategory[];
  parentLinks: GameParentLink[];
  settings: GameSettings;
  /** 'supabase' = live tables answered; 'snapshot' = Route A bundled
   *  snapshot during an outage; 'starter' = bundled starter fallback. */
  source: 'supabase' | 'snapshot' | 'starter';
  /** True when the database could not be read (down / SQL not run). */
  degraded: boolean;
}

export const starterGameContent = (): GameContent => ({
  pages: STARTER_GAME_PAGES.map((p) => ({ ...p })),
  categories: STARTER_GAME_CATEGORIES.map((c) => ({ ...c })),
  parentLinks: STARTER_PARENT_LINKS.map((l) => ({ ...l })),
  settings: { ...DEFAULT_GAME_SETTINGS },
  source: 'starter',
  degraded: false,
});

/* Last-good copy for this server instance (mirrors lib/data.ts). */
let lastGoodGame: GameContent | null = null;

async function timed<T>(run: () => PromiseLike<T>, ms = 8000): Promise<T> {
  return Promise.race([
    Promise.resolve(run()),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`game query timed out after ${ms}ms`)), ms)),
  ]);
}

/**
 * Public game content. Published rows only are needed by the game,
 * but all rows are mapped and filtered by publicGameView() so the
 * same payload can serve Admin previews. Never throws.
 */
export async function fetchGameContent(): Promise<GameContent> {
  const bundle = await loadGameBundle();
  const snapshotContent = (): GameContent | null => {
    if (!bundle) return null;
    const game = bundle.snapshotGame(bundle.snapshot);
    if (!game.pages.length) return null;
    return {
      pages: rewriteGamePages(bundle, game.pages.map(mapGamePage)),
      categories: game.categories.map(mapGameCategory),
      parentLinks: game.parentLinks.map(mapGameParentLink),
      settings: parseGameSettings(game.settingsValue),
      source: 'snapshot',
      degraded: true,
    };
  };
  const sb = getSupabase();
  if (!sb) return snapshotContent() ?? starterGameContent();
  try {
    const [pages, cats, links, settingsRow] = await Promise.all([
      timed(() => sb.from('game_pages').select(GAME_PAGE_COLUMNS).order('sort_order')),
      timed(() => sb.from('game_categories').select(GAME_CATEGORY_COLUMNS).order('sort_order')),
      timed(() => sb.from('game_parent_links').select(GAME_LINK_COLUMNS).order('sort_order')),
      timed(() => sb.from('site_settings').select('value').eq('key', 'gameSettings').maybeSingle()),
    ]);
    if (pages.error || cats.error || links.error) throw new Error(pages.error?.message || cats.error?.message || links.error?.message);
    const content: GameContent = {
      pages: rewriteGamePages(bundle, ((pages.data || []) as Row[]).map(mapGamePage)),
      categories: ((cats.data || []) as Row[]).map(mapGameCategory),
      parentLinks: ((links.data || []) as Row[]).map(mapGameParentLink),
      settings: parseGameSettings((settingsRow.data as Row | null)?.value),
      source: 'supabase',
      degraded: false,
    };
    // Tables exist but were never seeded (SQL run without seed): the
    // starter set is still the honest last-known-good content.
    if (!content.pages.length && !content.categories.length) {
      const starter = starterGameContent();
      starter.settings = content.settings;
      starter.source = 'supabase';
      lastGoodGame = starter;
      return starter;
    }
    lastGoodGame = content;
    return content;
  } catch {
    if (lastGoodGame) return { ...lastGoodGame, degraded: true };
    // Route A: the bundled snapshot (every published design) serves
    // before the 45-page starter set during a Supabase outage.
    return snapshotContent() ?? { ...starterGameContent(), degraded: true };
  }
}

/**
 * Admin game content (all statuses). When the game tables do not
 * exist yet (SQL not run), returns the starter set with
 * sqlMissing=true so Admin can say so honestly instead of failing.
 */
export async function fetchAdminGame(): Promise<GameContent & { sqlMissing: boolean }> {
  const sb = getSupabase();
  if (!sb) return { ...starterGameContent(), sqlMissing: false };
  try {
    const [pages, cats, links, settingsRow] = await Promise.all([
      timed(() => sb.from('game_pages').select(GAME_PAGE_COLUMNS).order('sort_order')),
      timed(() => sb.from('game_categories').select(GAME_CATEGORY_COLUMNS).order('sort_order')),
      timed(() => sb.from('game_parent_links').select(GAME_LINK_COLUMNS).order('sort_order')),
      timed(() => sb.from('site_settings').select('value').eq('key', 'gameSettings').maybeSingle()),
    ]);
    if (pages.error || cats.error || links.error) throw new Error(pages.error?.message || cats.error?.message || links.error?.message);
    return {
      pages: ((pages.data || []) as Row[]).map(mapGamePage),
      categories: ((cats.data || []) as Row[]).map(mapGameCategory),
      parentLinks: ((links.data || []) as Row[]).map(mapGameParentLink),
      settings: parseGameSettings((settingsRow.data as Row | null)?.value),
      source: 'supabase',
      degraded: false,
      sqlMissing: false,
    };
  } catch {
    return { ...starterGameContent(), degraded: true, sqlMissing: true };
  }
}

/* ---------------- row converters + diff sync ---------------- */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const withId = (row: Row, id: string): Row => (UUID.test(id || '') ? { id, ...row } : row);

export const gameCategoryToRow = (c: GameCategory): Row => withId({
  name: c.name, slug: c.slug, description: c.description || null,
  status: c.status, sort_order: c.sortOrder || 0,
  seo_title: c.seoTitle || null, seo_description: c.seoDescription || null,
}, c.id);

export const gamePageToRow = (p: GamePage): Row => withId({
  slug: p.slug, title: p.title, category_slug: p.categorySlug, age_band: p.ageBand,
  // Architecture rule: the DB stores the Storage URL only. Inline SVG
  // (local-mode uploads / starter fallback) is never written to the DB.
  svg_url: p.svgUrl || null, thumb_url: p.thumbUrl || null,
  region_count: p.regionCount || 0, color_by_number: Boolean(p.colorByNumber),
  unlock_stickers: p.unlockStickers || 0, status: p.status, sort_order: p.sortOrder || 0,
  seo_title: p.seoTitle || null, meta_description: p.metaDescription || null,
  focus_keyword: p.focusKeyword || null,
}, p.id);

export const gameParentLinkToRow = (l: GameParentLink): Row => withId({
  label: l.label, href: l.href, kind: l.kind, book_slug: l.bookSlug || null,
  status: l.status, sort_order: l.sortOrder || 0,
}, l.id);

async function syncGameCollection<T extends { id: string }>(
  table: string, prev: T[], next: T[], toRow: (item: T) => Row, errors: string[],
) {
  const sb = getSupabase(); if (!sb) return;
  const prevById = new Map(prev.map((x) => [x.id, x]));
  const nextIds = new Set(next.map((x) => x.id));
  for (const item of next) {
    const before = prevById.get(item.id);
    if (before && JSON.stringify(before) === JSON.stringify(item)) continue;
    const row = toRow(item);
    const { error } = UUID.test(item.id)
      ? await sb.from(table).upsert(row, { onConflict: 'id' })
      : await sb.from(table).insert(row);
    if (error) errors.push(`${table}: ${error.message}`);
  }
  for (const item of prev) {
    if (nextIds.has(item.id) || !UUID.test(item.id)) continue;
    const { error } = await sb.from(table).delete().eq('id', item.id);
    if (error) errors.push(`${table} delete: ${error.message}`);
  }
}

export interface GameDBSlice {
  gamePages: GamePage[];
  gameCategories: GameCategory[];
  gameParentLinks: GameParentLink[];
  gameSettings: GameSettings;
}

/**
 * Diff-sync game collections. Called from lib/data.ts syncDiff only
 * when a game slice actually changed, so pre-SQL admin saves of
 * books/articles never touch the (missing) game tables.
 */
export async function syncGameDiff(prev: GameDBSlice, next: GameDBSlice, errors: string[]): Promise<void> {
  const sb = getSupabase(); if (!sb) return;
  await syncGameCollection('game_categories', prev.gameCategories, next.gameCategories, gameCategoryToRow, errors);
  await syncGameCollection('game_pages', prev.gamePages, next.gamePages, gamePageToRow, errors);
  await syncGameCollection('game_parent_links', prev.gameParentLinks, next.gameParentLinks, gameParentLinkToRow, errors);
  if (JSON.stringify(prev.gameSettings) !== JSON.stringify(next.gameSettings)) {
    const { error } = await sb.from('site_settings')
      .upsert({ key: 'gameSettings', value: next.gameSettings, is_secret: false }, { onConflict: 'key' });
    if (error) errors.push(`game settings: ${error.message}`);
  }
}

export const gameSliceChanged = (prev: GameDBSlice, next: GameDBSlice): boolean =>
  JSON.stringify(prev.gamePages) !== JSON.stringify(next.gamePages)
  || JSON.stringify(prev.gameCategories) !== JSON.stringify(next.gameCategories)
  || JSON.stringify(prev.gameParentLinks) !== JSON.stringify(next.gameParentLinks)
  || JSON.stringify(prev.gameSettings) !== JSON.stringify(next.gameSettings);
