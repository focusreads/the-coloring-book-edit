import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchPublicContent } from '@/lib/data';
import { DISCLOSURE } from '@/lib/seed';
import { hiddenCategorySlugs } from '@/lib/types';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
import { BookCard, Breadcrumbs, EmptyState, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Best Book Collections', description: 'Curated coloring book collections: floral, botanical, cozy, mandala, kids and more.', alternates: { canonical: '/collections' } };
export default async function Collections() {
  const { books, categories, settings } = await fetchPublicContent();
  return (
    <div className="wrap">
      <TrackPage label="Best Book Collections" />
      <Breadcrumbs items={[{ label: 'Best Book Collections' }]} />
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="section-head"><p className="eyebrow">Curated collections</p>
          <h1 style={{ fontSize: 44 }}>Best Book Collections</h1>
          <p>Hand-picked shelves for every mood — real books only, added one careful pick at a time.</p><p className="meta">{DISCLOSURE}</p></div>
        {categories.filter((c) => !hiddenCategorySlugs(settings).includes(c.slug)).map((c) => {
          const list = books.filter((b) => b.categorySlug === c.slug && b.status === 'published');
          return (
            <div key={c.id} style={{ marginBottom: 54 }}>
              <h2 style={{ fontSize: 30, marginBottom: 8 }}>{c.name}</h2>
              <p style={{ color: 'var(--muted)', marginBottom: 20 }}>{c.description} <Link href={`/category/${c.slug}`}>View all →</Link></p>
              {list.length
                ? <div className="grid">{list.map((b) => <BookCard key={b.id} book={b} categoryName={c.name} />)}</div>
                : <EmptyState title="This shelf is being curated">New picks for {c.name.toLowerCase()} are being added. Check back soon.</EmptyState>}
            </div>
          );
        })}
      </section>
    </div>
  );
}
