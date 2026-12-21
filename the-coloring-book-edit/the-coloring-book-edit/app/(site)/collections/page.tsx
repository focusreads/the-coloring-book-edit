import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchPublicContent } from '@/lib/data';
import { DISCLOSURE } from '@/lib/seed';
import { hiddenCategorySlugs } from '@/lib/types';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
import { BookCard, Breadcrumbs, TrackPage } from '@/components/site';
import { WildwayAdsSection } from '@/components/wildway-ads';
export const metadata: Metadata = { title: 'Best Coloring Book Collections', description: 'Browse curated coloring book collections for adults and kids: floral, mandala, animal, stress-relief and beginner-friendly picks with honest notes.', keywords: ['coloring books', 'best coloring books', 'adult coloring books', 'floral coloring books', 'kids coloring books'], alternates: { canonical: '/collections' } };
export default async function Collections() {
  const { books, categories, settings, wildwayAds } = await fetchPublicContent();
  // One shelf per category slug (duplicate category rows must not
  // render the same shelf twice), and a shelf with zero published
  // books is hidden entirely — no heading, View All, or empty state
  // (Fix Bundle A, 2026-12-13: the Mandala shelf rendered empty
  // while its category page had books).
  const seenSlugs = new Set<string>();
  const shelves = categories
    .filter((c) => !hiddenCategorySlugs(settings).includes(c.slug))
    .filter((c) => (seenSlugs.has(c.slug) ? false : (seenSlugs.add(c.slug), true)))
    .map((c) => ({ category: c, list: books.filter((b) => b.categorySlug === c.slug && b.status === 'published') }))
    .filter((shelf) => shelf.list.length > 0);
  return (
    <div className="wrap">
      <TrackPage label="Best Book Collections" />
      <Breadcrumbs items={[{ label: 'Best Book Collections' }]} />
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="section-head"><p className="eyebrow">Curated collections</p>
          <h1 style={{ fontSize: 44 }}>Best Book Collections</h1>
          <p>Hand-picked shelves for every mood — real books only, added one careful pick at a time.</p><p className="meta">{DISCLOSURE}</p></div>
        {shelves.map(({ category: c, list }) => (
          <div key={c.slug} style={{ marginBottom: 54 }}>
            <h2 style={{ fontSize: 30, marginBottom: 8 }}>{c.name}</h2>
            <p style={{ color: 'var(--muted)', marginBottom: 20 }}>{c.description} <Link href={`/category/${c.slug}`}>View all →</Link></p>
            <div className="grid">{list.map((b) => <BookCard key={b.id} book={b} categoryName={c.name} />)}</div>
          </div>
        ))}
        {/* Wildway Prints section (placement L1): after the last
            category shelf — never between shelves. General
            bestsellers from our own shop. */}
        <WildwayAdsSection
          ads={wildwayAds}
          settings={settings}
          placement="L1"
          themes={['general']}
          max={4}
          heading="Wear the Calm: Our Wildway Prints Designs"
          options={{ allowGeneralFallback: true }}
        />
      </section>
    </div>
  );
}
