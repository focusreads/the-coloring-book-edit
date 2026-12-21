import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DEFAULT_OG_IMAGE, DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent, segmentDegraded } from '@/lib/data';
import { hiddenCategorySlugs } from '@/lib/types';
import { categoryDescription, clampDescription, clampTitle } from '@/lib/seo';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
// Empty params + dynamicParams (default) = generate each slug on first
// visit, then serve it from ISR cache instead of Supabase per visitor.
export async function generateStaticParams() { return []; }
import { BookCard, Breadcrumbs, EmptyState, TrackPage } from '@/components/site';
import { WildwayAdsSection } from '@/components/wildway-ads';
import { themesForBookCategory, wearHeadingForBookCategory } from '@/lib/wildway-ads';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const { categories } = await fetchPublicContent();
  const c = categories.find((x) => x.slug === params.slug);
  if (!c) return {};
  const seoTitle = `${clampTitle(c.seoTitle || c.name)} | The Coloring Book Edit`;
  const seoDescription = clampDescription(c.seoDescription || categoryDescription(c));
  return { title: { absolute: seoTitle }, description: seoDescription,
    keywords: [c.name.toLowerCase(), 'coloring books', 'best coloring books', 'coloring books for adults', 'coloring books for kids'],
    alternates: { canonical: `/category/${c.slug}` },
    openGraph: { title: seoTitle, description: seoDescription, type: 'website', url: `/category/${c.slug}`, images: [{ url: DEFAULT_OG_IMAGE, alt: seoTitle }] },
    twitter: { card: 'summary_large_image', title: seoTitle, description: seoDescription, images: [DEFAULT_OG_IMAGE] } };
}
export default async function CategoryPage({ params }: { params: { slug: string } }) {
  let { books, categories, settings, wildwayAds } = await fetchPublicContent();
  let c = categories.find((x) => x.slug === params.slug);
  if (!c) {
    // Same just-published protection as book pages: refetch fresh
    // once before declaring the category missing.
    ({ books, categories, settings, wildwayAds } = await fetchPublicContent({ fresh: true }));
    c = categories.find((x) => x.slug === params.slug);
  }
  // Last-Good Cache (2026-12-13): while the categories segment is
  // degraded, a missing category is a timeout artifact, not a
  // deletion — throw so ISR preserves the previous good category
  // page instead of caching a 404/empty shelf (QA finding: all 5
  // category pages stuck empty during DB distress).
  if (!c && segmentDegraded('categories')) throw new Error('category lookup degraded: categories segment unavailable');
  if (!c || hiddenCategorySlugs(settings).includes(c.slug)) notFound();
  const list = books.filter((b) => b.categorySlug === c.slug && b.status === 'published');
  return (
    <>
      <TrackPage label={c.name} />
      <div className="wrap"><Breadcrumbs items={[{ label: 'Categories' }, { label: c.name }]} /></div>
      <section className="section" style={{ paddingTop: 28 }}><div className="wrap">
        <div className="section-head"><p className="eyebrow">Collection</p><h1 style={{ fontSize: 44 }}>{c.name}</h1><p>{categoryDescription(c)}</p>
        <p className="meta">{DISCLOSURE}</p></div>
        {list.length ? <div className="grid">{list.map((b) => <BookCard key={b.id} book={b} categoryName={c.name} />)}</div>
          : <EmptyState title="New picks are being added">We are curating real books for this shelf now. Check back soon, or browse our other collections in the meantime.</EmptyState>}
        {/* Wildway Prints strip (placement C1): after the book grid
            — shelves stay pure books; ads never interleave. Matched
            to the category theme; hides when nothing matches. */}
        <WildwayAdsSection
          ads={wildwayAds}
          settings={settings}
          placement="C1"
          themes={themesForBookCategory(c.slug)}
          max={3}
          heading={wearHeadingForBookCategory(c.slug)}
        />
      </div></section>
    </>
  );
}
