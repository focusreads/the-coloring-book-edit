import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchPublicContent } from '@/lib/data';
import { searchSite, popularSearches, SEARCH_GROUPS, type SearchResult } from '@/lib/search';
import { Breadcrumbs, TrackPage } from '@/components/site';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Search Coloring Books, T-Shirts, Hoodies & Supplies',
  description: 'Search coloring books, T-shirts, hoodies, coloring supplies, reviews and guides on The Coloring Book Edit.',
  robots: { index: false, follow: true },
};

function ResultCard({ result }: { result: SearchResult }) {
  return (
    <article className="card">
      {result.imageUrl
        ? <div className="article-img"><img src={result.imageUrl} alt={result.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></div>
        : <div className="article-img" role="img" aria-label={`Illustration for ${result.title}`}>🎨</div>}
      <div className="card-body">
        <span className="tag">{result.tag}</span>
        <h3>{result.title}</h3>
        {result.description && <p className="desc">{result.description}</p>}
        <div className="card-actions"><Link className="btn ghost small" href={result.href}>View</Link></div>
      </div>
    </article>
  );
}

export default async function Search({ searchParams }: { searchParams: { q?: string } }) {
  const db = await fetchPublicContent({ products: true });
  const q = (searchParams.q || '').trim();
  const results = searchSite(db, q);
  return (
    <div className="wrap">
      <TrackPage label="Search" />
      <Breadcrumbs items={[{ label: 'Search' }]} />
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="section-head"><h1 style={{ fontSize: 42 }}>Search</h1>
          <form action="/search" role="search" style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 20, flexWrap: 'wrap' }}>
            <input name="q" type="search" defaultValue={q} placeholder="Try: floral, mandala, hoodie, tote bag, markers…"
              aria-label="Search coloring books, T-shirts, hoodies and supplies" style={{ padding: '13px 20px', borderRadius: 999, border: '1px solid var(--line)', width: 'min(440px,90vw)', fontSize: 16 }} />
            <button className="btn" type="submit">Search</button>
          </form>
          {q && <p style={{ marginTop: 16 }}>{results.length} result(s) for “{q}”</p>}
          <p style={{ marginTop: 14, display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <span>Popular:</span>
            {popularSearches(db).map((term) => (
              <Link key={term} href={`/search?q=${encodeURIComponent(term)}`} className="tag" style={{ textDecoration: 'none' }}>{term}</Link>
            ))}
          </p>
        </div>
        {q && !results.length && (
          <p style={{ textAlign: 'center' }}>No results yet. Try “floral”, “mandala”, “hoodie”, “tote bag” or browse the <Link href="/collections">collections</Link>.</p>
        )}
        {SEARCH_GROUPS.map((group) => {
          const items = results.filter((r) => r.group === group);
          if (!items.length) return null;
          return (
            <div key={group}>
              <h2 style={{ fontSize: 30, margin: '44px 0 20px' }}>{group}</h2>
              <div className="grid">{items.map((r) => <ResultCard key={`${r.href}-${r.title}`} result={r} />)}</div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
