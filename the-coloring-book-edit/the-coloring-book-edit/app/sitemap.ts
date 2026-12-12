import type { MetadataRoute } from 'next';
import { fetchPublicContent } from '@/lib/data';

export const revalidate = 3600;
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { books, categories, articles } = await fetchPublicContent();
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const page = (path: string, priority = 0.7): MetadataRoute.Sitemap[number] => ({
    url: `${base}${path}`, lastModified: new Date('2026-12-11'), changeFrequency: 'weekly', priority,
  });
  return [
    page('/', 1), page('/reviews', 0.9), page('/comparisons', 0.8), page('/collections', 0.9), page('/t-shirts', 0.8), page('/t-shirts/women', 0.8), page('/t-shirts/men', 0.8), page('/hoodies', 0.8), page('/hoodies/women', 0.8), page('/hoodies/men', 0.8), page('/coloring-supplies', 0.8), page('/coloring-supplies/tote-bags', 0.8), page('/coloring-supplies/colored-pencils', 0.8), page('/coloring-supplies/markers', 0.8), page('/coloring-supplies/gel-pens', 0.8), page('/coloring-supplies/mugs', 0.8), page('/coloring-supplies/plush-gifts', 0.8), page('/capybara', 0.9), page('/blog', 0.8),
    page('/about', 0.4), page('/contact', 0.4), page('/privacy', 0.3),
    page('/affiliate-disclosure', 0.3), page('/terms', 0.3),
    ...categories.map((c) => page(`/category/${c.slug}`, 0.9)),
    ...books.filter((b) => b.status === 'published').map((b) => page(`/books/${b.slug}`, 0.8)),
    ...articles.filter((a) => a.status === 'published').map((a) =>
      page(a.kind === 'review' ? `/reviews/${a.slug}` : `/articles/${a.slug}`, 0.8)),
  ];
}
