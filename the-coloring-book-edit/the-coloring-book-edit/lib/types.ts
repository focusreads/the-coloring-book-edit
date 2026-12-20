import type { CapybaraProduct } from './capybara-products';
export type { CapybaraProduct } from './capybara-products';
import type { WildwayAd } from './wildway-ads';
export type { WildwayAd } from './wildway-ads';
import type { GameCategory, GamePage, GameParentLink, GameSettings } from './coloring-game/game';
export type { GameCategory, GamePage, GameParentLink, GameSettings } from './coloring-game/game';
export type Status = 'draft' | 'published';
export interface Category { id: string; name: string; slug: string; description: string; imageUrl: string; seoTitle: string; seoDescription: string; }
export interface Book {
  id: string; title: string; slug: string; author: string; isbn: string; description: string;
  categorySlug: string; coverUrl: string; interiorImages: string; format: string; pageCount: string;
  trimSize: string; amazonUrl: string; affiliateLink: string; editorialRating: string;
  seoTitle: string; metaDescription: string; featured: boolean; status: Status;
  /** Legacy flag from the removed placeholder content. Always false for real books;
   *  public pages filter out any row still flagged, as a safety net. */
  demo: boolean; createdAt: string;
}
export interface Article {
  id: string; title: string; slug: string; category: string; featuredImage: string; excerpt: string;
  content: string; relatedBooks: string; relatedArticles: string; seoTitle: string; metaDescription: string;
  focusKeyword: string; pinTitle: string; pinDescription: string; pinImage: string; date: string;
  author: string; status: Status; kind: 'article' | 'review'; bookSlug: string;
  pros: string; cons: string; whoShouldBuy: string; verdict: string; revisions: string[];
}
export interface AffiliateLink { id: string; bookName: string; asin: string; productUrl: string; specialLink: string; trackingId: string; bookSlug: string; articleSlug: string; status: 'active' | 'inactive' | 'unchecked'; lastChecked: string; }
export interface Pin { id: string; title: string; description: string; imageUrl: string; destinationUrl: string; board: string; articleSlug: string; bookSlug: string; status: 'draft' | 'published'; }
export interface MediaFile { id: string; name: string; folder: string; alt: string; size: number; type: string; dataUrl: string; uploadedAt: string; }
export interface Subscriber { id: string; email: string; date: string; consent: 'confirmed' | 'pending' | 'unsubscribed'; }
export interface Feedback { id: string; name: string; email: string; subject: string; message: string; date: string; status: 'new' | 'read' | 'replied'; kind: string; }
/** Email list subscriber (2026-12-19): rows live in the
 *  email_subscribers table; Admin reads them under admin RLS. */
export interface EmailSubscriber { id: string; email: string; source: string; status: 'subscribed' | 'unsubscribed'; date: string; }
export interface AdminUser { id: string; name: string; email: string; role: 'Super Admin' | 'Editor' | 'Author'; status: 'active' | 'invited' | 'disabled'; }
export interface AnalyticsEvent { id: string; type: 'pageview' | 'amazon_click'; path: string; label: string; source: string; date: string; visitorId?: string; sessionId?: string; referrerHost?: string; }
export interface DB {
  books: Book[]; categories: Category[]; articles: Article[]; affiliateLinks: AffiliateLink[];
  /** Capybara Collection products (lib/capybara-products.ts). The old
   *  T-Shirts/Hoodies/Supplies sections were removed 2026-12-12. */
  capybaraProducts: CapybaraProduct[];
  /** Wildway Prints design ads, our own shop (lib/wildway-ads.ts).
   *  Stored as JSON in site_settings key 'wildwayAds'. */
  wildwayAds: WildwayAd[];
  /** Kids coloring game (Play & Color) — Admin → Coloring Game.
   *  SVG files live in Supabase Storage; rows hold URLs only. */
  gamePages: GamePage[];
  gameCategories: GameCategory[];
  gameParentLinks: GameParentLink[];
  gameSettings: GameSettings;
  /** True when the game tables could not be read (SQL not run yet). */
  gameSqlMissing?: boolean;
  dashboardPanels: import('./dashboard-panels').PanelConfig[];
  pins: Pin[]; boards: string[]; media: MediaFile[]; subscribers: Subscriber[]; feedback: Feedback[];
  users: AdminUser[]; events: AnalyticsEvent[]; activity: { id: string; text: string; date: string }[];
  settings: Record<string, string>; appearance: Record<string, string>; seo: Record<string, string>;
  maintenance: boolean;
}
/** Categories sir hid in admin (slugs, comma separated in settings.hiddenCategories).
 *  Hidden categories disappear from homepage/footer/collections/search and their
 *  category page 404s, but stay in admin to unhide. No SQL needed. */
export const hiddenCategorySlugs = (settings: Record<string, string>): string[] =>
  (settings.hiddenCategories || '').split(',').map((x) => x.trim()).filter(Boolean);
/** Website animations toggle (Admin → Website Appearance → Animations).
 *  Stored in site_settings appearance JSON; missing value = On (subtle). */
export const animationsEnabled = (appearance: Record<string, string>): boolean =>
  (appearance.animations || 'on').toLowerCase() !== 'off';
export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
export const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
