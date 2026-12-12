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
export interface AdminUser { id: string; name: string; email: string; role: 'Super Admin' | 'Editor' | 'Author'; status: 'active' | 'invited' | 'disabled'; }
export interface AnalyticsEvent { id: string; type: 'pageview' | 'amazon_click'; path: string; label: string; source: string; date: string; }
export interface TShirt {
  id: string; title: string; description: string;
  /** Original/authorized artwork only — never a copied Amazon image. */
  imageUrl: string;
  /** Legitimate Amazon Special Link from SiteStripe (must contain tag=). */
  affiliateLink: string;
  status: Status; sortOrder: number; audience?: Audience;
  /** Admin-managed extra words customers may search for this design. */
  searchKeywords?: string;
}
export type Audience = 'women' | 'men' | 'both';
/** Missing/legacy audience values default to Women (existing data). */
export const normalizeAudience = (a?: string): Audience =>
  a === 'men' || a === 'both' ? a : 'women';
/** True when an item belongs on the given Women/Men page ('both' = both). */
export const audienceMatches = (a: string | undefined, page: 'women' | 'men'): boolean => {
  const v = normalizeAudience(a);
  return v === 'both' || v === page;
};
export const audienceLabel = (a?: string): string =>
  normalizeAudience(a) === 'both' ? 'Women & Men' : normalizeAudience(a) === 'men' ? 'Men' : 'Women';
export type SupplyCategory = 'colored-pencils' | 'markers' | 'gel-pens' | 'tote-bags' | 'mugs' | 'plush-gifts';
export interface Supply {
  id: string; title: string; description: string;
  /** Original/authorized artwork only — never a copied Amazon image. */
  imageUrl: string;
  /** Legitimate Amazon Special Link from SiteStripe (must contain tag=). */
  affiliateLink: string;
  status: Status; sortOrder: number; category: SupplyCategory;
  /** Admin-managed extra words customers may search for this item. */
  searchKeywords?: string;
}
export interface DB {
  books: Book[]; categories: Category[]; articles: Article[]; affiliateLinks: AffiliateLink[];
  tshirts: TShirt[]; hoodies: TShirt[]; supplies: Supply[];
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
