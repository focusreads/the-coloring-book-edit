import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent } from '@/lib/data';
import { hiddenCategorySlugs } from '@/lib/types';
import { categoryDescription } from '@/lib/seo';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
// Empty params + dynamicParams (default) = generate each slug on first
// visit, then serve it from ISR cache instead of Supabase per visitor.
export async function generateStaticParams() { return []; }
import { BookCard, Breadcrumbs, EmptyState, Newsletter, TrackPage } from '@/components/site';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const { categories } = await fetchPublicContent();
  const c = categories.find((x) => x.slug === params.slug);
  if (!c) return {};
  return { title: { absolute: c.seoTitle }, description: categoryDescription(c), alternates: { canonical: `/category/${c.slug}` },
    openGraph: { title: c.seoTitle, description: categoryDescription(c), type: 'website' } };
}
export default async function CategoryPage({ params }: { params: { slug: string } }) {
  const { books, categories, settings } = await fetchPublicContent();
  const c = categories.find((x) => x.slug === params.slug);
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
      </div></section>
      <Newsletter />
    </>
  );
}
