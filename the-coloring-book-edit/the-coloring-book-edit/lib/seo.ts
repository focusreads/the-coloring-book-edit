import type { Article } from './types';

/**
 * Keyword-focused SEO defaults for the 4 guide articles.
 * Used as a fallback when the database row has no SEO title / meta
 * description yet (e.g. rows imported before these were written), so the
 * live pages get proper metadata without needing a database edit.
 * No keyword stuffing: each title/meta reads naturally for humans first.
 */
export const GUIDE_SEO: Record<string, { seoTitle: string; metaDescription: string; focusKeyword: string; keywords?: string[] }> = {
  'how-to-choose-an-adult-coloring-book': {
    focusKeyword: 'adult coloring books',
    seoTitle: 'How to Choose an Adult Coloring Book | Adult Coloring Books Guide',
    keywords: ['adult coloring books', 'best adult coloring books', 'coloring books for adults', 'adult coloring books for stress relief', 'easy coloring books for adults', 'large print coloring book'],
    metaDescription: 'Choosing among the best adult coloring books for stress relief? Compare paper, binding, line weight and design style with this calm checklist before you buy.',
  },
  'what-makes-a-good-floral-coloring-book': {
    focusKeyword: 'floral coloring books',
    seoTitle: 'What Makes a Good Floral Coloring Book? | Floral Coloring Books',
    keywords: ['floral coloring books', 'flower coloring books for adults', 'botanical coloring book', 'wildflower coloring book', 'garden coloring book'],
    metaDescription: 'What separates the best flower coloring books for adults from frustrating ones? Botanical composition, wildflowers, line quality and paper for layering.',
  },
  'colored-pencils-vs-markers': {
    focusKeyword: 'coloring books for adults',
    seoTitle: 'Colored Pencils vs. Markers for Coloring Books for Adults',
    keywords: ['colored pencils vs markers', 'coloring books for adults', 'best markers for coloring books', 'markers bleed through', 'gel pens for coloring books'],
    metaDescription: 'Colored pencils vs markers for coloring books for adults: which is better, bleed-through, water-based vs alcohol markers, and what beginners should buy first.',
  },
  'how-to-start-coloring-as-a-beginner': {
    focusKeyword: 'coloring books for beginners',
    seoTitle: 'How to Start Coloring as a Beginner | Coloring Books for Beginners',
    keywords: ['coloring books for beginners', 'best coloring books for beginners', 'easy coloring books for adults', 'bold and easy coloring book', 'how to start coloring'],
    metaDescription: 'The best coloring books for beginners are easy and finishable. A gentle first-week plan: one bold-and-easy book, a small pencil set and calm short sessions.',
  },
  'wildflower-t-shirts-for-garden-lovers': {
    focusKeyword: 'wildflower shirt',
    keywords: ['wildflower shirt', 'floral t shirts for women', 'garden lover shirt', 'botanical shirt women', 'cottagecore shirt women'],
    seoTitle: 'Wildflower T-Shirts for Garden Lovers | Floral T Shirts for Women',
    metaDescription: 'Looking for a wildflower shirt? Choose floral t shirts for women with vintage botanical prints, soft fabric and a flattering fit — plus our curated picks.',
  },
  'cozy-book-lover-t-shirts': {
    focusKeyword: 'book lover shirt',
    keywords: ['book lover shirt', 'bookish t shirts', 'reading shirt women', 'bookworm shirt women', 'book club shirt women'],
    seoTitle: 'Cozy Book Lover T-Shirts | Bookish T Shirts for Women Readers',
    metaDescription: 'Choose a cozy book lover shirt: floral bookish t shirts, book stacks, teacups and reading-nook designs for women who read — plus our curated picks.',
  },
  'cozy-cat-lover-t-shirts': {
    focusKeyword: 'cat lover shirt',
    keywords: ['cat lover shirt', 'cute cat t shirts for women', 'cat mom shirt women', 'cat shirt women floral', 'cat book shirt women'],
    seoTitle: 'Cozy Cat Lover T-Shirts | Cute Cat T Shirts for Women',
    metaDescription: 'Choose a cozy cat lover shirt: cute cat t shirts for women with flowers, books and garden scenes — soft, giftable designs plus our curated picks.',
  },
};

/** Clamp a title so title + " | The Coloring Book Edit" stays within
 * search-result display limits (~65 chars), cutting at a word boundary. */
export function clampTitle(t: string, max = 42): string {
  const s = (t || '').replace(/\s*\|\s*The Coloring Book Edit\s*$/i, '').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return (at > 20 ? cut.slice(0, at) : cut).replace(/[\s|–—-]+$/, '');
}

/** Clamp a meta description to ~155 chars at a word boundary. */
export function clampDescription(d: string, max = 155): string {
  const s = (d || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return (at > 80 ? cut.slice(0, at) : cut).replace(/[\s,;:–—-]+$/, '') + '…';
}

export function articleSeo(a: Article) {
  const fallback = GUIDE_SEO[a.slug];
  return {
    seoTitle: clampTitle(a.seoTitle || fallback?.seoTitle || a.title),
    metaDescription: clampDescription(a.metaDescription && a.metaDescription !== a.excerpt
      ? a.metaDescription
      : fallback?.metaDescription || a.metaDescription || a.excerpt),
    focusKeyword: fallback?.focusKeyword || a.focusKeyword || '',
    keywords: fallback?.keywords || (a.focusKeyword ? [a.focusKeyword] : []),
  };
}

export const siteBase = () => process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

/** Researched category descriptions, used only when the database row still
 * carries the original seed wording (or none) — admin edits win. */
export const CATEGORY_SEO: Record<string, { description: string; legacy: string[] }> = {
  'adult-coloring-books': { description: 'The best adult coloring books for stress relief and relaxation — detailed, calming designs made for grown-up coloring time.', legacy: ['Relaxing, detailed designs made for grown-up coloring time.'] },
  'floral-coloring-books': { description: 'Floral and flower coloring books for adults: botanical blooms, wildflowers, bouquets and garden scenes to color.', legacy: ['Botanical pages filled with flowers, leaves and garden scenes.'] },
  'mandala-coloring-books': { description: 'Mandala coloring books for adults: relaxing symmetrical patterns, from bold-and-easy beginner pages to intricate designs.', legacy: ['Symmetrical patterns for calm, focused coloring sessions.'] },
  'kids-coloring-books': { description: 'The best coloring books for kids ages 4-8 and beyond: cute animals, simple bold pages and gift-ready favorites.', legacy: ['Friendly, simple pages young artists can enjoy with confidence.'] },
  'animal-coloring-books': { description: 'Animal coloring books from cute cats and woodland creatures to beloved pets, in easy and detailed styles.', legacy: ['From woodland creatures to beloved pets, in every style.'] },
};
export function categoryDescription(c: { slug: string; description: string }) {
  const fb = CATEGORY_SEO[c.slug];
  if (!c.description || (fb && fb.legacy.includes(c.description))) return fb?.description || c.description;
  return c.description;
}
