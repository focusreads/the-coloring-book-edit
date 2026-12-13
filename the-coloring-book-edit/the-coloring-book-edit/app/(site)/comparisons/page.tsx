import type { Metadata } from 'next';
import Link from 'next/link';
import { DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent } from '@/lib/data';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
import { AmazonButton, BookCover, Breadcrumbs, EmptyState, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Book Comparisons — Best Floral Coloring Books for Adults', description: 'Compare floral coloring books side by side by format, page count, trim size and verified features, with honest editorial notes.', alternates: { canonical: '/comparisons' } };

// Short editorial notes + verified features (Improvement 05, 2026-12-13).
// Claims limited to the verified bibliographic research; specs (ISBN, pages,
// trim, format) always come from the stored book records, never hardcoded.
const NOTES: Record<string, { note: string; features: string }> = {
  'secret-garden-10th-anniversary-special-edition': {
    note: "The tenth-anniversary edition of Basford's garden classic — 96 pages of floral scenes with hidden creatures to find, in a near-square format. Best for colorists who enjoy searching for details as they color.",
    features: '10th anniversary edition · hidden creatures to find',
  },
  'enchanted-forest-10th-anniversary-limited-special-edition': {
    note: 'A woodland journey through 96 pages of forest scenes in a 10 x 10 in anniversary edition with a fold-out poster. Best for colorists who enjoy a storybook atmosphere.',
    features: 'Fold-out poster · nine hidden symbols to find',
  },
  'enchanted-forest-postcards-20-postcards': {
    note: 'Not a full coloring book: this set contains 20 detachable postcards (40 pages) with woodland and floral designs. A different format for coloring, gifting, and sending.',
    features: '20 detachable postcards to color and send',
  },
  'creative-haven-country-gardens-coloring-book': {
    note: "31 countryside garden scenes across 64 perforated, one-sided pages from Dover's Creative Haven line. A suitable choice for colorists who enjoy removing and framing finished pages.",
    features: '31 scenes · perforated, one-sided pages',
  },
  'orchid-relaxing-adult-coloring-book': {
    note: 'A focused orchid collection featuring more than 20 orchid pictures across 30 pages. A subject-specific option for flower lovers.',
    features: 'More than 20 orchid pictures',
  },
};

export default async function Comparisons() {
  const { books, articles } = await fetchPublicContent();
  const list = books.filter((b) => b.status === 'published' && b.categorySlug === 'floral-coloring-books');
  const reviewByBook = new Map(articles.filter((a) => a.kind === 'review' && a.status === 'published').map((a) => [a.bookSlug, a.slug]));
  const reviewCell = (slug: string) => {
    const review = reviewByBook.get(slug);
    return review ? <Link href={`/reviews/${review}`}>See our review</Link> : 'Not assessed yet';
  };
  return (
    <div className="wrap">
      <TrackPage label="Book Comparisons" />
      <Breadcrumbs items={[{ label: 'Book Comparisons' }]} />
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="section-head"><p className="eyebrow">Side by side</p>
          <h1 style={{ fontSize: 42 }}>Best Floral Coloring Books for Adults — Compared</h1>
          <p>We compare format, page count, trim size and verified features using verified information only. We never declare a winner from invented customer reviews — check Amazon for current prices and details.</p>
          <p className="meta">{DISCLOSURE}</p></div>
        {list.length === 0
          ? <EmptyState title="Comparisons are being prepared">We are adding real floral books to compare side by side. Check back soon.</EmptyState>
          : <>
        <div className="compare-wrap"><table className="compare">
          <thead><tr><th>Book</th><th>Author</th><th>Pages</th><th>Trim Size</th><th>Format</th><th>Verified Features</th><th>Editorial Note</th><th>Our Review</th><th>View Book</th><th>Check Price on Amazon</th></tr></thead>
          <tbody>{list.map((b) => (
            <tr key={b.id}>
              <td><div style={{ width: 90 }}><BookCover book={b} /></div><Link href={`/books/${b.slug}`}><strong>{b.title}</strong></Link>{b.isbn ? <div className="meta">ISBN {b.isbn}</div> : null}</td>
              <td>{b.author}</td>
              <td>{b.pageCount || '—'}</td>
              <td>{b.trimSize || '—'}</td>
              <td>{b.format || '—'}</td>
              <td>{NOTES[b.slug]?.features || '—'}</td>
              <td>{NOTES[b.slug]?.note || b.description}</td>
              <td>{reviewCell(b.slug)}</td>
              <td><Link className="btn ghost" href={`/books/${b.slug}`}>View Book</Link></td>
              <td><AmazonButton book={b} label="Check Price on Amazon" /></td>
            </tr>))}
          </tbody></table></div>
        <div className="compare-cards">{list.map((b, i) => (
          <article key={b.id} className="compare-card">
            <div className="compare-card-cover"><BookCover book={b} eager={i === 0} /></div>
            <div className="compare-card-body">
              <h2><Link href={`/books/${b.slug}`}>{b.title}</Link></h2>
              <p className="meta">by {b.author}{b.isbn ? ` · ISBN ${b.isbn}` : ''}</p>
              <ul className="compare-specs">
                {b.pageCount ? <li><strong>Pages:</strong> {b.pageCount}</li> : null}
                {b.trimSize ? <li><strong>Trim Size:</strong> {b.trimSize}</li> : null}
                {b.format ? <li><strong>Format:</strong> {b.format}</li> : null}
                {NOTES[b.slug]?.features ? <li><strong>Verified Features:</strong> {NOTES[b.slug].features}</li> : null}
                <li><strong>Our Review:</strong> {reviewCell(b.slug)}</li>
              </ul>
              <p>{NOTES[b.slug]?.note || b.description}</p>
              <div className="compare-card-actions">
                <Link className="btn ghost" href={`/books/${b.slug}`}>View Book</Link>
                <AmazonButton book={b} label="Check Price on Amazon" />
              </div>
            </div>
          </article>))}
        </div>
        {list.length === 1 && <p style={{ textAlign: 'center', marginTop: 24, color: 'var(--muted)' }}>More books will join this comparison as our collection grows — we only compare real editions we have verified.</p>}
        </>}
        <div className="prose" style={{ maxWidth: 820, margin: '40px auto 0' }}>
          <h2>How to choose between them</h2>
          <p>If you love detailed garden work, start with the floral collection. If you prefer decorative bouquets and wreaths, start with the gentler floral picks. Beginners usually finish more pages in books with bolder lines and larger shapes, while experienced colorists may enjoy finer detail. Every book in this comparison is a real edition with verified details, and we add new titles only when we can describe them honestly.</p>
        </div>
      </section>
    </div>
  );
}
