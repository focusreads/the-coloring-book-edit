import type { Metadata } from 'next';
import Link from 'next/link';
import { DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent } from '@/lib/data';

export const revalidate = 60; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
import { AmazonButton, BookCover, Breadcrumbs, EmptyState, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Book Comparisons — Best Floral Coloring Books for Adults', description: 'Compare floral coloring books by design style, difficulty and format, with honest editorial notes.', alternates: { canonical: '/comparisons' } };
export default async function Comparisons() {
  const { books, categories, articles } = await fetchPublicContent();
  const list = books.filter((b) => b.status === 'published' && ['floral-coloring-books', 'botanical-coloring-books'].includes(b.categorySlug));
  const reviewSlugs = new Set(articles.filter((a) => a.kind === 'review' && a.status === 'published').map((a) => a.bookSlug));
  return (
    <div className="wrap">
      <TrackPage label="Book Comparisons" />
      <Breadcrumbs items={[{ label: 'Book Comparisons' }]} />
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="section-head"><p className="eyebrow">Side by side</p>
          <h1 style={{ fontSize: 42 }}>Best Floral Coloring Books for Adults — Compared</h1>
          <p>We compare design style, difficulty and format using verified information only. We never declare a winner from invented customer reviews, and prices are shown only when verified — otherwise, check Amazon for current details.</p>
          <p className="meta">{DISCLOSURE}</p></div>
        {list.length === 0
          ? <EmptyState title="Comparisons are being prepared">We are adding real floral and botanical books to compare side by side. Check back soon.</EmptyState>
          : <>
        <div className="compare-wrap"><table className="compare">
          <thead><tr><th>Book</th><th>Author</th><th>Design Style</th><th>Difficulty</th><th>Format</th><th>Verified Price</th><th>Our Editorial Notes</th><th>Amazon</th></tr></thead>
          <tbody>{list.map((b) => (
            <tr key={b.id}>
              <td><div style={{ width: 90 }}><BookCover book={b} /></div><Link href={`/books/${b.slug}`}><strong>{b.title}</strong></Link></td>
              <td>{b.author}</td>
              <td>{categories.find((c) => c.slug === b.categorySlug)?.name}</td>
              <td>{reviewSlugs.has(b.slug) ? 'See our review' : 'Not assessed yet'}</td>
              <td>{b.format || 'Not verified yet'}</td>
              <td>Not shown — check Amazon</td>
              <td>{b.description}</td>
              <td><AmazonButton book={b} /></td>
            </tr>))}
          </tbody></table></div>
        {list.length === 1 && <p style={{ textAlign: 'center', marginTop: 24, color: 'var(--muted)' }}>More books will join this comparison as our collection grows — we only compare real editions we have verified.</p>}
        </>}
        <div className="prose" style={{ maxWidth: 820, margin: '40px auto 0' }}>
          <h2>How to choose between them</h2>
          <p>If you love detailed botanical work, start with the botanical collection. If you prefer decorative bouquets and wreaths, start with floral. Beginners usually finish more pages in books with bolder lines and larger shapes, while experienced colorists may enjoy finer detail. Every book in this comparison is a real edition with verified details, and we add new titles only when we can describe them honestly.</p>
        </div>
      </section>
    </div>
  );
}
