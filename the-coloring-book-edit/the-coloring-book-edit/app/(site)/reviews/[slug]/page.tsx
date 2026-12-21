import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DEFAULT_OG_IMAGE, DISCLOSURE } from '@/lib/seed';
import { articleSeo, clampDescription, clampTitle } from '@/lib/seo';
import { fetchPublicContent, segmentDegraded } from '@/lib/data';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
// Empty params + dynamicParams (default) = generate each slug on first
// visit, then serve it from ISR cache instead of Supabase per visitor.
export async function generateStaticParams() { return []; }
import { AmazonButton, Breadcrumbs, ShareRow, TrackPage } from '@/components/site';
import { WildwayAdsSection } from '@/components/wildway-ads';
import { themesForArticle, themesForBookCategory } from '@/lib/wildway-ads';
import { renderContent } from '@/lib/content';
import { displayArticleCategory } from '@/lib/article-category';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const { articles } = await fetchPublicContent();
  const a = articles.filter((x) => x.kind === 'review').find((x) => x.slug === params.slug);
  if (!a) return {};
  const seo = articleSeo(a);
  const ogTitle = clampTitle(a.pinTitle || seo.seoTitle || a.title, 65);
  const ogDescription = clampDescription(a.pinDescription || seo.metaDescription || a.excerpt);
  const ogImage = a.featuredImage && /^https?:\/\//.test(a.featuredImage) ? a.featuredImage : DEFAULT_OG_IMAGE;
  return { title: seo.seoTitle, description: seo.metaDescription,
    keywords: seo.keywords.length ? seo.keywords : undefined,
    alternates: { canonical: `/reviews/${a.slug}` },
    openGraph: {
      title: ogTitle, description: ogDescription, type: 'article', url: `/reviews/${a.slug}`,
      images: [{ url: ogImage, alt: a.title }],
    },
    twitter: {
      card: 'summary_large_image', title: ogTitle, description: ogDescription,
      images: [ogImage],
    } };
}
export default async function ReviewPage({ params }: { params: { slug: string } }) {
  let { articles, books, wildwayAds, settings } = await fetchPublicContent();
  let a = articles.filter((x) => x.kind === 'review' && x.status === 'published').find((x) => x.slug === params.slug);
  if (!a) {
    ({ articles, books, wildwayAds, settings } = await fetchPublicContent({ fresh: true }));
    a = articles.filter((x) => x.kind === 'review' && x.status === 'published').find((x) => x.slug === params.slug);
  }
  // Last-Good Cache (2026-12-13): a reviews-segment timeout must
  // never 404 an existing review — throw so ISR preserves the
  // previous good page.
  if (!a && (segmentDegraded('reviews') || segmentDegraded('articles')))
    throw new Error('review lookup degraded: reviews segment unavailable');
  if (!a) notFound();
  const book = books.find((b) => b.slug === a.bookSlug);
  return (
    <div className="narrow">
      <TrackPage label={a.title} />
      <Breadcrumbs items={[{ label: 'Book Reviews', href: '/reviews' }, { label: a.title }]} />
      <article style={{ padding: '30px 0 64px' }}>
        <span className="tag">{displayArticleCategory(a.category)}</span>
        <h1 style={{ fontSize: 42, margin: '14px 0 10px' }}>{a.title}</h1>
        <p className="meta">Published {a.date} · {a.author}{book ? <> · Book: <Link href={`/books/${book.slug}`}>{book.title}</Link> by {book.author}</> : null}</p>
        <div className="disclosure">{DISCLOSURE} If you buy through a link on this page, we may earn a commission at no extra cost to you.</div>
        <div className="prose">{renderContent(a.content)}</div>
        {a.pros && <div className="pros-cons">
          <div><h3>Pros</h3><ul>{a.pros.split('\n').filter(Boolean).map((p) => <li key={p}>{p}</li>)}</ul></div>
          <div><h3>Cons</h3><ul>{a.cons.split('\n').filter(Boolean).map((p) => <li key={p}>{p}</li>)}</ul></div>
        </div>}
        {a.whoShouldBuy && <div className="prose"><h2>Who Should Buy This Book?</h2><p>{a.whoShouldBuy}</p>
        <h2>Final Verdict</h2><p>{a.verdict}</p></div>}
        {book && <div className="cta-box"><h2>Check this book on Amazon</h2>
          <p style={{ margin: '14px 0' }}><AmazonButton book={book} label="Check This Book on Amazon" /></p>
          <p className="meta" style={{ color: '#CFC9B8' }}>{DISCLOSURE}</p></div>}
        <ShareRow title={a.title} pinTitle={a.pinTitle} pinDescription={a.pinDescription} pinImage={a.pinImage} />
        {/* Wildway Prints strip (placement R2): end of the review,
            after the Amazon CTA box and ShareRow — never inside the
            pros/cons or verdict zones. Matched to the reviewed
            book's category. */}
        <WildwayAdsSection
          ads={wildwayAds}
          settings={settings}
          placement="R2"
          themes={book ? themesForBookCategory(book.categorySlug) : themesForArticle(a)}
          max={2}
          heading="Love This Theme? Wear It"
        />
      </article>
    </div>
  );
}
