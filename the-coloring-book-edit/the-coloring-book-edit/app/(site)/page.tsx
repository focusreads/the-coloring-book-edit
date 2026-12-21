import type { Metadata } from 'next';
import Link from 'next/link';
import { DEFAULT_OG_IMAGE, DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent } from '@/lib/data';
import { hiddenCategorySlugs } from '@/lib/types';
import { coloringGuidesOnly, reviewShelf } from '@/lib/blog';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
export const metadata: Metadata = {
  title: { absolute: 'Coloring Books for Adults & Kids | The Coloring Book Edit' },
  description: 'Find adult, floral, mandala, animal and kids coloring books with honest reviews, comparisons, free coloring game pages and cozy capybara gifts.',
  keywords: ['coloring books', 'adult coloring books', 'floral coloring books', 'mandala coloring books', 'kids coloring books', 'coloring book reviews', 'free coloring pages'],
  alternates: { canonical: '/' },
  openGraph: {
    title: 'Coloring Books for Adults & Kids | The Coloring Book Edit',
    description: 'Beautiful coloring books, honest reviews, comparisons, a free kids coloring game and cozy capybara gifts.',
    url: '/', type: 'website', images: [{ url: DEFAULT_OG_IMAGE, alt: 'The Coloring Book Edit — coloring books for adults and kids' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Coloring Books for Adults & Kids | The Coloring Book Edit',
    description: 'Beautiful coloring books, honest reviews, comparisons, a free kids coloring game and cozy capybara gifts.',
    images: [DEFAULT_OG_IMAGE],
  },
};
import { BookCard, ArticleCard, CategoryCard, EmptyState, TrackPage } from '@/components/site';
import { WildwayAdsSection } from '@/components/wildway-ads';

export default async function Home() {
  const db = await fetchPublicContent();
  const { books, categories, articles } = db;
  const published = books.filter((b) => b.status === 'published');
  const featured = published.filter((b) => b.featured);
  const picks = featured.length ? featured : published.slice(0, 4);
  // Sir's rule (2026-12-12): this shelf shows our BOOKS with their covers,
  // never articles. Latest published books first.
  const latestBooks = [...published].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 6);
  const guides = coloringGuidesOnly(articles);
  const catName = (slug: string) => categories.find((c) => c.slug === slug)?.name;
  const collections = [
    ['Best Adult Coloring Books', 'adult-coloring-books'],
    ['Best Floral Coloring Books', 'floral-coloring-books'],
    ['Relaxing Mandala Coloring Books', 'mandala-coloring-books'],
    ['Animal Coloring Books for Adults', 'animal-coloring-books'],
    ['Cute Coloring Books for Kids', 'kids-coloring-books'],
  ] as const;
  return (
    <>
      <TrackPage label="Home" />
      <section className="hero">
        <div className="hero-in">
          <div>
            <p className="eyebrow">The Coloring Book Edit</p>
            <h1>{db.appearance.heroHeading || 'Find Your Next Favorite Coloring Book'}</h1>
            <p>{db.appearance.heroDescription || 'Explore beautiful coloring books, creative collections, and inspiring picks for every kind of coloring enthusiast.'}</p>
            <div className="hero-actions">
              <Link className="btn" href="/category/adult-coloring-books">Explore Coloring Books</Link>
              <Link className="btn ghost" href="/collections">Browse Our Favorites</Link>
            </div>
            <p className="meta" style={{ marginTop: 18 }}><strong>{DISCLOSURE}</strong> We do Amazon affiliate marketing: product links on this site go to Amazon, and we may earn a commission at no extra cost to you.</p>
          </div>
          <div className="hero-art" role="img" aria-label="Elegant floral coloring book illustration">
            <div><div className="floral" aria-hidden="true">🌸🌿</div><p>Discover Beautiful Books.<br />Find Your Next Favorite.</p></div>
          </div>
        </div>
      </section>

      <section className="section alt"><div className="wrap">
        <div className="section-head"><p className="eyebrow">Curated for you</p><h2>Editor&apos;s Picks</h2>
          <p>Real books, chosen one at a time — with verified details and legitimate Amazon links.</p></div>
        {picks.length
          ? <div className="grid">{picks.map((b) => <BookCard key={b.id} book={b} categoryName={catName(b.categorySlug)} />)}</div>
          : <EmptyState title="New picks are being added">We are curating our first editor&apos;s picks now. Check back soon for beautiful books worth your coloring time.</EmptyState>}
      </div></section>

      <section className="section"><div className="wrap">
        <div className="section-head"><p className="eyebrow">Collections</p><h2>Popular Book Collections</h2></div>
        <div className="grid cats">
          {collections
            .filter(([, slug]) => published.some((b) => b.categorySlug === slug))
            .map(([title, slug]) => (
              <article className="card cat-card" key={slug}>
                <h3>{title}</h3>
                <p className="desc">{published.filter((b) => b.categorySlug === slug).length} curated pick(s) in this collection so far.</p>
                <Link className="btn ghost small card-stretch" href={`/category/${slug}`}>View Collection</Link>
              </article>
            ))}
        </div>
        <p style={{ textAlign: 'center', marginTop: 28 }}><Link className="btn" href="/collections">See All Collections</Link></p>
      </div></section>

      <section className="section alt"><div className="wrap">
        <div className="section-head"><p className="eyebrow">Fresh from our shelves</p><h2>Latest Coloring Books</h2></div>
        {latestBooks.length
          ? <>
              <div className="grid">{latestBooks.map((b) => <BookCard key={b.id} book={b} categoryName={catName(b.categorySlug)} />)}</div>
              <p style={{ textAlign: 'center', marginTop: 28 }}><Link className="btn" href="/collections">See All Books</Link></p>
            </>
          : <EmptyState title="Books are on their way">Our newest coloring books are being added now. In the meantime, browse our editor&apos;s picks and coloring guides.</EmptyState>}
      </div></section>

      {/* Wildway Prints section (placement H1): our own shop after
          Latest Coloring Books, before Coloring Guides. Books keep
          the top; the shop catches browsers before the guides.
          Hidden when no ads qualify. */}
      <div className="wrap">
        <WildwayAdsSection
          ads={db.wildwayAds}
          settings={db.settings}
          placement="H1"
          themes={['general']}
          max={4}
          heading="Wear the Calm: Our Wildway Prints Designs"
          intro="Our own coloring-inspired designs, printed to order on hoodies and tees in our shop, Wildway Prints."
          shopButton
          options={{ allowGeneralFallback: true }}
        />
      </div>

      <section className="section"><div className="wrap">
        <div className="section-head"><p className="eyebrow">Learn &amp; color better</p><h2>Coloring Guides</h2></div>
        {guides.length
          ? <div className="grid">{guides.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
          : <EmptyState title="Guides are being written">New coloring guides will appear here soon.</EmptyState>}
      </div></section>

    </>
  );
}
