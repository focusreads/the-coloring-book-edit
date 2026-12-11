import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchPublicContent } from '@/lib/data';

export const dynamic = 'force-dynamic';
import { ArticleCard, BookCard, Breadcrumbs, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Search Coloring Books', description: 'Search coloring books, reviews and guides on The Coloring Book Edit.', robots: { index: false, follow: true } };
export default async function Search({ searchParams }: { searchParams: { q?: string } }) {
  const { books, articles, categories } = await fetchPublicContent();
  const q = (searchParams.q || '').trim().toLowerCase();
  const match = (s: string) => !q || s.toLowerCase().includes(q);
  const foundBooks = books.filter((b) => b.status === 'published' && match(`${b.title} ${b.author} ${b.description} ${b.categorySlug}`));
  const foundArticles = articles.filter((a) => a.status === 'published' && match(`${a.title} ${a.excerpt} ${a.category} ${a.focusKeyword}`));
  const catName = (slug: string) => categories.find((c) => c.slug === slug)?.name;
  return (
    <div className="wrap">
      <TrackPage label="Search" />
      <Breadcrumbs items={[{ label: 'Search' }]} />
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="section-head"><h1 style={{ fontSize: 42 }}>Search</h1>
          <form action="/search" role="search" style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 20, flexWrap: 'wrap' }}>
            <input name="q" type="search" defaultValue={searchParams.q || ''} placeholder="Try: floral, mandala, cozy, kids…"
              aria-label="Search coloring books" style={{ padding: '13px 20px', borderRadius: 999, border: '1px solid var(--line)', width: 'min(440px,90vw)', fontSize: 16 }} />
            <button className="btn" type="submit">Search</button>
          </form>
          {q && <p style={{ marginTop: 16 }}>{foundBooks.length} book(s) and {foundArticles.length} article(s) for “{searchParams.q}”</p>}
        </div>
        {q && !foundBooks.length && !foundArticles.length && (
          <p style={{ textAlign: 'center' }}>No results yet. Try “floral”, “mandala”, “cozy” or browse the <Link href="/collections">collections</Link>.</p>
        )}
        {foundBooks.length > 0 && <><h2 style={{ fontSize: 30, marginBottom: 20 }}>Books</h2>
          <div className="grid">{foundBooks.map((b) => <BookCard key={b.id} book={b} categoryName={catName(b.categorySlug)} />)}</div></>}
        {foundArticles.length > 0 && <><h2 style={{ fontSize: 30, margin: '44px 0 20px' }}>Reviews &amp; Guides</h2>
          <div className="grid">{foundArticles.map((a) => <ArticleCard key={a.id} article={a} />)}</div></>}
      </section>
    </div>
  );
}
