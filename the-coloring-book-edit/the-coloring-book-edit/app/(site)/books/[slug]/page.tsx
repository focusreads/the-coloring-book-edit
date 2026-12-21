import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent, segmentDegraded } from '@/lib/data';
import { clampDescription, clampTitle } from '@/lib/seo';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
// Empty params + dynamicParams (default) = generate each slug on first
// visit, then serve it from ISR cache instead of Supabase per visitor.
export async function generateStaticParams() { return []; }
import { AmazonButton, BookCard, BookCover, Breadcrumbs, ShareRow, TrackPage } from '@/components/site';
import { WildwayAdsSection } from '@/components/wildway-ads';
import { themesForBookCategory } from '@/lib/wildway-ads';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const { books } = await fetchPublicContent();
  const b = books.find((x) => x.slug === params.slug);
  if (!b) return {};
  return { title: clampTitle(b.seoTitle || b.title), description: clampDescription(b.metaDescription || b.description),
    alternates: { canonical: `/books/${b.slug}` },
    openGraph: {
      title: clampTitle(b.title), description: clampDescription(b.description), type: 'article',
      ...(b.coverUrl && /^https?:\/\//.test(b.coverUrl)
        ? { images: [{ url: b.coverUrl, alt: b.title }] }
        : {}),
    },
    twitter: {
      card: 'summary_large_image', title: clampTitle(b.title), description: clampDescription(b.description),
      ...(b.coverUrl && /^https?:\/\//.test(b.coverUrl)
        ? { images: [b.coverUrl] }
        : {}),
    } };
}
export default async function BookPage({ params }: { params: { slug: string } }) {
  let { books, categories, articles, wildwayAds, settings } = await fetchPublicContent();
  let b = books.find((x) => x.slug === params.slug && x.status === 'published');
  if (!b) {
    // A just-published book can be missing from this instance's cached
    // snapshot; refetch fresh once before declaring 404.
    ({ books, categories, articles, wildwayAds, settings } = await fetchPublicContent({ fresh: true }));
    b = books.find((x) => x.slug === params.slug && x.status === 'published');
  }
  // Last-Good Cache (2026-12-13): a database timeout must never
  // produce or cache a 404 for an existing book. If the books
  // segment is degraded, throw instead — ISR keeps serving the
  // previous good book page, and a first-hit slug gets a retryable
  // error rather than a cached false 404.
  if (!b && segmentDegraded('books')) throw new Error('book lookup degraded: books segment unavailable');
  if (!b) notFound();
  const cat = categories.find((c) => c.slug === b.categorySlug);
  const review = articles.find((a) => a.kind === 'review' && a.bookSlug === b.slug);
  const related = books.filter((x) => x.status === 'published' && x.categorySlug === b.categorySlug && x.slug !== b.slug).slice(0, 3);
  // Only verified details are shown: empty fields are hidden entirely
  // instead of placeholder rows that look unfinished.
  const specs: [string, string][] = [
    ['Format', b.format], ['Page count', b.pageCount], ['Trim size', b.trimSize],
    ['ISBN', b.isbn], ['Category', cat?.name || ''],
    ['Our editorial rating', b.editorialRating ? `${b.editorialRating} (our own assessment, not a customer rating)` : ''],
  ].filter(([, value]) => value.trim()) as [string, string][];
  return (
    <div className="wrap">
      <TrackPage label={b.title} />
      <Breadcrumbs items={[{ label: cat?.name || 'Books', href: cat ? `/category/${cat.slug}` : undefined }, { label: b.title }]} />
      <div className="detail-grid">
        <div><BookCover book={b} /></div>
        <article>
          <span className="tag">{cat?.name}</span>
          <h1 style={{ fontSize: 42, margin: '14px 0 8px' }}>{b.title}</h1>
          <p className="author">by {b.author}</p>
          <div className="prose" style={{ marginTop: 18 }}>
            <h2>Book Overview</h2>
            <p>{b.description}</p>
            {specs.length > 0 && <>
              <h2>Key Features (verified information only)</h2>
              <table className="spec-table"><tbody>
                {specs.map(([label, value]) => <tr key={label}><th>{label}</th><td>{value}</td></tr>)}
              </tbody></table>
            </>}
            <h2>Inside the Book</h2>
            <p>{b.interiorImages ? 'Interior preview images are available in the admin media library for this book.' : 'Interior previews will be shown here only when they are legitimately available for use. We do not copy preview images without permission.'}</p>
            {review && <>
              <h2>Pros and Cons</h2>
              <div className="pros-cons">
                <div><h3>Pros</h3><ul>{review.pros.split('\n').filter(Boolean).map((p) => <li key={p}>{p}</li>)}</ul></div>
                <div><h3>Cons</h3><ul>{review.cons.split('\n').filter(Boolean).map((p) => <li key={p}>{p}</li>)}</ul></div>
              </div>
              <h2>Who Should Buy This Book?</h2><p>{review.whoShouldBuy}</p>
              <h2>Final Verdict</h2><p>{review.verdict}</p>
              <p><Link href={`/reviews/${review.slug}`}>Read the full review →</Link></p>
            </>}
          </div>
          <div className="cta-box">
            <h2>See this book on Amazon</h2>
            <p>{b.affiliateLink ? 'Check the current details on Amazon before you buy.' : 'A legitimate Amazon link for this book is being added. We would rather show nothing than a button that does not help you.'}</p>
            <p style={{ marginTop: 18 }}><AmazonButton book={b} label="Check This Book on Amazon" /></p>
            <p className="meta" style={{ color: '#CFC9B8', marginTop: 14 }}>{DISCLOSURE}</p>
          </div>
          <ShareRow title={b.title} pinTitle={`${b.title} | The Coloring Book Edit`} pinDescription={b.description} />
        </article>
      </div>
      {related.length > 0 && (
        <section className="section" style={{ paddingTop: 0 }}><div className="section-head"><h2>You May Also Like</h2></div>
          <div className="grid">{related.map((r) => <BookCard key={r.id} book={r} categoryName={cat?.name} />)}</div>
        </section>
      )}
      {/* Wildway Prints strip (placement K1): end of page only,
          after "You May Also Like" — never near the Amazon CTA box
          above. Matched to the book's category; hides when no
          design matches the theme. */}
      <WildwayAdsSection
        ads={wildwayAds}
        settings={settings}
        placement="K1"
        themes={themesForBookCategory(b.categorySlug)}
        max={3}
        heading="Love This Theme? Wear It"
      />
    </div>
  );
}
