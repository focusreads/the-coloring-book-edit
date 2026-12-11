import type { Metadata } from 'next';
import Link from 'next/link';
import { DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent } from '@/lib/data';

export const dynamic = 'force-dynamic';
import { AmazonButton, BookCover, Breadcrumbs, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Book Comparisons — Best Floral Coloring Books for Adults', description: 'Compare floral coloring books by design style, difficulty and format, with honest editorial notes.', alternates: { canonical: '/comparisons' } };
export default async function Comparisons() {
  const { books, categories } = await fetchPublicContent();
  const list = books.filter((b) => ['floral-coloring-books', 'botanical-coloring-books'].includes(b.categorySlug));
  return (
    <div className="wrap">
      <TrackPage label="Book Comparisons" />
      <Breadcrumbs items={[{ label: 'Book Comparisons' }]} />
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="section-head"><p className="eyebrow">Side by side</p>
          <h1 style={{ fontSize: 42 }}>Best Floral Coloring Books for Adults — Compared</h1>
          <p>We compare design style, difficulty and format using verified information only. We never declare a winner from invented customer reviews, and prices are shown only when verified — otherwise, check Amazon for current details.</p>
          <p className="meta">{DISCLOSURE}</p></div>
        <div className="compare-wrap"><table className="compare">
          <thead><tr><th>Book</th><th>Author</th><th>Design Style</th><th>Difficulty</th><th>Format</th><th>Verified Price</th><th>Our Editorial Notes</th><th>Amazon</th></tr></thead>
          <tbody>{list.map((b) => (
            <tr key={b.id}>
              <td><div style={{ width: 90 }}><BookCover book={b} /></div><Link href={`/books/${b.slug}`}><strong>{b.title}</strong></Link>
                {b.demo && <span className="tag demo-badge" style={{ marginLeft: 8 }}>Demo</span>}</td>
              <td>{b.author}</td>
              <td>{categories.find((c) => c.slug === b.categorySlug)?.name}</td>
              <td>{b.demo ? 'To be assessed for a real book' : 'See review'}</td>
              <td>{b.format || 'Not verified yet'}</td>
              <td>Not shown — check Amazon</td>
              <td>{b.description}</td>
              <td><AmazonButton book={b} /></td>
            </tr>))}
          </tbody></table></div>
        <div className="prose" style={{ maxWidth: 820, margin: '40px auto 0' }}>
          <h2>How to choose between them</h2>
          <p>If you love detailed botanical work, start with the botanical collection. If you prefer decorative bouquets and wreaths, start with floral. Beginners usually finish more pages in books with bolder lines and larger shapes, while experienced colorists may enjoy finer detail. Once the owner replaces these demo entries with real books and verified details, this comparison will compare those real editions.</p>
        </div>
      </section>
    </div>
  );
}
