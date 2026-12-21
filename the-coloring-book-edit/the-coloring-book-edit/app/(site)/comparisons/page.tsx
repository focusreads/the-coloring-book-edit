import type { Metadata } from 'next';
import Link from 'next/link';
import { DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent } from '@/lib/data';
import { isBookArticle, isProductArticle } from '@/lib/blog';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
import { AmazonButton, BookCover, Breadcrumbs, EmptyState, TrackPage } from '@/components/site';
import { WildwayAdsSection } from '@/components/wildway-ads';
export const metadata: Metadata = { title: 'Floral Coloring Book Comparisons', description: 'Compare the best floral coloring books for adults side by side by format, page count, trim size and verified features, with honest editorial notes.', keywords: ['floral coloring books', 'best floral coloring books', 'flower coloring books for adults', 'coloring book comparisons'], alternates: { canonical: '/comparisons' } };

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
  '100-flowers-adult-coloring-book-jade-summer': {
    note: 'One hundred flower designs from Jade Summer, covering a wide range of blooms in one volume. A good choice for colorists who want variety without switching books.',
    features: '100 flower designs',
  },
  'botanica-coloring-book-flowers-herbs-foliage': {
    note: 'A botanical collection of flowers, herbs and foliage for colorists who enjoy plant studies and garden detail.',
    features: 'Flowers, herbs and foliage illustrations',
  },
  'creative-haven-beautiful-flower-arrangements-coloring-book': {
    note: 'Floral arrangement scenes from Dover’s Creative Haven line, on perforated one-sided pages that are easy to remove and frame.',
    features: 'Flower arrangements · perforated, one-sided pages',
  },
  'creative-haven-gorgeous-gardens-coloring-book': {
    note: 'Garden scenes from Dover’s Creative Haven line, on perforated one-sided pages for colorists who like to frame finished work.',
    features: 'Garden scenes · perforated, one-sided pages',
  },
  'creative-haven-midnight-garden-coloring-book': {
    note: 'Night-garden scenes from Dover’s Creative Haven line, on perforated one-sided pages — a calm, after-dark take on floral coloring.',
    features: 'Midnight garden scenes · perforated, one-sided pages',
  },
  'creative-haven-wildflowers-coloring-book': {
    note: 'Wildflower designs from Dover’s Creative Haven line, on perforated one-sided pages for easy removal and framing.',
    features: 'Wildflower designs · perforated, one-sided pages',
  },
  'into-gardens-bold-easy-coloring-book-coco-wyo': {
    note: 'Bold, easy garden scenes from Coco Wyo — simple shapes and cute details for relaxed, low-pressure coloring.',
    features: 'Bold, easy designs · cute garden scenes',
  },
  'large-print-easy-color-frame-stress-free': {
    note: 'Large-print floral pages designed to be colored and framed, with generous shapes that are gentle on the eyes.',
    features: 'Large print · easy color & frame pages',
  },
  'wonderful-wildflowers-coloring-book-floral-quest': {
    note: 'A wildflower-themed floral quest for colorists who enjoy meadow flowers and a journey through the designs.',
    features: 'Wildflower quest theme',
  },
};

export default async function Comparisons() {
  const { books, articles, wildwayAds, settings } = await fetchPublicContent();
  const list = books.filter((b) => b.status === 'published' && b.categorySlug === 'floral-coloring-books');
  const reviewByBook = new Map(articles.filter((a) => a.kind === 'review' && a.status === 'published').map((a) => [a.bookSlug, a.slug]));
  // Every published book has a full editorial article that links to its
  // book page; use it as the honest "our guide" target when no formal
  // review exists yet (QA 2026-12-14: column read "Not assessed yet"
  // for all 14 rows despite the guides existing).
  const guideByBook = new Map<string, string>();
  // Book guides claim their book first; product articles (T-shirts,
  // plush, mugs…) never become a book's "our guide" target — a
  // T-shirt article's related_books once stole Secret Garden's slot.
  const claimGuide = (a: (typeof articles)[number]) => {
    // Light article rows carry related_books (comma-separated book
    // slugs) but not the body; use both signals.
    for (const slug of (a.relatedBooks || '').split(/[,\s]+/).filter(Boolean)) {
      if (!guideByBook.has(slug)) guideByBook.set(slug, a.slug);
    }
    for (const m of (a.content || '').matchAll(/\(\/books\/([a-z0-9\-]+)\)/g)) {
      if (!guideByBook.has(m[1])) guideByBook.set(m[1], a.slug);
    }
  };
  for (const a of articles) if (isBookArticle(a)) claimGuide(a);
  for (const a of articles) {
    if (a.status === 'published' && a.kind === 'article' && !isProductArticle(a)) claimGuide(a);
  }
  const reviewCell = (slug: string) => {
    const review = reviewByBook.get(slug);
    if (review) return <Link href={`/reviews/${review}`}>See our review</Link>;
    const guide = guideByBook.get(slug);
    return guide ? <Link href={`/articles/${guide}`}>Read our guide</Link> : 'Not assessed yet';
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
        {/* Wildway Prints end strip (placement M1): floral designs
            after the comparison content — never inside the table or
            cards. Hides until a floral design exists. */}
        <WildwayAdsSection
          ads={wildwayAds}
          settings={settings}
          placement="M1"
          themes={['floral', 'wildflower']}
          max={2}
          heading="Prefer to Wear Your Flowers?"
        />
      </section>
    </div>
  );
}
