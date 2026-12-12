import Link from 'next/link';
import { DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent } from '@/lib/data';
import { hiddenCategorySlugs } from '@/lib/types';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
import { BookCard, ArticleCard, CategoryCard, EmptyState, Newsletter, TrackPage } from '@/components/site';
import { HomeServices } from '@/components/home-services';

export default async function Home() {
  const db = await fetchPublicContent();
  const { books, categories, articles } = db;
  const published = books.filter((b) => b.status === 'published');
  const featured = published.filter((b) => b.featured);
  const picks = featured.length ? featured : published.slice(0, 4);
  const reviews = articles.filter((a) => a.kind === 'review' && a.status === 'published');
  const guides = articles.filter((a) => a.kind === 'article' && a.status === 'published');
  const catName = (slug: string) => categories.find((c) => c.slug === slug)?.name;
  const collections = [
    ['Best Floral Coloring Books', 'floral-coloring-books'],
    ['Beautiful Botanical Coloring Books', 'botanical-coloring-books'],
    ['Best Cozy Coloring Books', 'cozy-coloring-books'],
    ['Relaxing Mandala Coloring Books', 'mandala-coloring-books'],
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

      <HomeServices settings={db.settings} />

      <section className="section"><div className="wrap">
        <div className="section-head"><p className="eyebrow">Browse by mood</p><h2>Featured Categories</h2><p>Start with the kind of page you love to color most.</p></div>
        <div className="grid cats">
          {categories.filter((c) => !hiddenCategorySlugs(db.settings).includes(c.slug)).slice(0, 6).map((c) => <CategoryCard key={c.id} category={c} />)}
        </div>
      </div></section>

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
          {collections.map(([title, slug]) => (
            <article className="card cat-card" key={slug}>
              <h3>{title}</h3>
              {published.filter((b) => b.categorySlug === slug).length
                ? <p className="desc">{published.filter((b) => b.categorySlug === slug).length} curated pick(s) in this collection so far.</p>
                : <p className="desc">New picks for this shelf are being curated.</p>}
              <Link className="btn ghost small card-stretch" href={`/category/${slug}`}>View Collection</Link>
            </article>
          ))}
        </div>
        <p style={{ textAlign: 'center', marginTop: 28 }}><Link className="btn" href="/collections">See All Collections</Link></p>
      </div></section>

      <section className="section alt"><div className="wrap">
        <div className="section-head"><p className="eyebrow">Original editorial</p><h2>Latest Book Reviews</h2></div>
        {reviews.length
          ? <div className="grid">{reviews.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
          : <EmptyState title="Reviews are on their way">Our first original book reviews are being written now. In the meantime, browse our editor&apos;s picks and coloring guides.</EmptyState>}
      </div></section>

      <section className="section"><div className="wrap">
        <div className="section-head"><p className="eyebrow">Learn &amp; color better</p><h2>Coloring Guides</h2></div>
        {guides.length
          ? <div className="grid">{guides.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
          : <EmptyState title="Guides are being written">New coloring guides will appear here soon.</EmptyState>}
      </div></section>

      <Newsletter />
    </>
  );
}
