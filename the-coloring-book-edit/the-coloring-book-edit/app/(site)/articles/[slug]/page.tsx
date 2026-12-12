import type { Metadata } from 'next';
import { serializeJsonLd } from '@/lib/safe';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent } from '@/lib/data';
import { articleSeo, siteBase } from '@/lib/seo';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
// Empty params + dynamicParams (default) = generate each slug on first
// visit, then serve it from ISR cache instead of Supabase per visitor.
export async function generateStaticParams() { return []; }
import { ArticleCard, BookCard, Breadcrumbs, Newsletter, ShareRow, TrackPage } from '@/components/site';
import { articleNeighbors, publishedGuides, relatedArticles } from '@/lib/blog';
import { renderContent, parseFaq } from '@/lib/content';
import { AdSenseArticleAds } from '@/components/adsense';

/* Relevant category shelves for internal linking, per guide. */
const RELATED_CATEGORIES: Record<string, [string, string][]> = {
  'how-to-choose-an-adult-coloring-book': [
    ['Adult Coloring Books', '/category/adult-coloring-books'],
    ['Floral Coloring Books', '/category/floral-coloring-books'],
    ['Cozy Coloring Books', '/category/cozy-coloring-books'],
  ],
  'what-makes-a-good-floral-coloring-book': [
    ['Floral Coloring Books', '/category/floral-coloring-books'],
    ['Botanical Coloring Books', '/category/botanical-coloring-books'],
    ['Best Book Collections', '/collections'],
  ],
  'colored-pencils-vs-markers': [
    ['Coloring Supplies', '/coloring-supplies'],
    ['Colored Pencils', '/coloring-supplies/colored-pencils'],
    ['Markers', '/coloring-supplies/markers'],
    ['Gel Pens', '/coloring-supplies/gel-pens'],
    ['Floral Tote Bags', '/coloring-supplies/tote-bags'],
    ['Adult Coloring Books', '/category/adult-coloring-books'],
    ['Mandala Coloring Books', '/category/mandala-coloring-books'],
    ['Kids Coloring Books', '/category/kids-coloring-books'],
  ],
  'how-to-start-coloring-as-a-beginner': [
    ['Adult Coloring Books', '/category/adult-coloring-books'],
    ['Cozy Coloring Books', '/category/cozy-coloring-books'],
    ['Kids Coloring Books', '/category/kids-coloring-books'],
  ],
  'wildflower-t-shirts-for-garden-lovers': [
    ['Women T-Shirts', '/t-shirts/women'],
    ['Men T-Shirts', '/t-shirts/men'],
    ['Our Curated T-Shirts', '/t-shirts'],
    ['Floral Coloring Books', '/category/floral-coloring-books'],
    ['Botanical Coloring Books', '/category/botanical-coloring-books'],
    ['Best Book Collections', '/collections'],
  ],
  'cozy-book-lover-t-shirts': [
    ['Women T-Shirts', '/t-shirts/women'],
    ['Men T-Shirts', '/t-shirts/men'],
    ['Our Curated T-Shirts', '/t-shirts'],
    ['Cozy Coloring Books', '/category/cozy-coloring-books'],
    ['Best Book Collections', '/collections'],
  ],
  'cozy-floral-hoodies-for-coloring-lovers': [
    ['Women Hoodies', '/hoodies/women'],
    ['All Hoodies', '/hoodies'],
    ['Floral Coloring Books', '/category/floral-coloring-books'],
    ['Best Book Collections', '/collections'],
  ],
  'cozy-cat-lover-t-shirts': [
    ['Women T-Shirts', '/t-shirts/women'],
    ['Men T-Shirts', '/t-shirts/men'],
    ['Our Curated T-Shirts', '/t-shirts'],
    ['Animal Coloring Books', '/category/animal-coloring-books'],
    ['Cozy Coloring Books', '/category/cozy-coloring-books'],
    ['Best Book Collections', '/collections'],
  ],
};

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const { articles } = await fetchPublicContent();
  const a = articles.filter((x) => x.kind === 'article').find((x) => x.slug === params.slug);
  if (!a) return {};
  const seo = articleSeo(a);
  return {
    title: { absolute: `${seo.seoTitle} | The Coloring Book Edit` },
    description: seo.metaDescription,
    keywords: seo.keywords.length ? seo.keywords : undefined,
    alternates: { canonical: `/articles/${a.slug}` },
    openGraph: {
      title: { absolute: `${seo.seoTitle} | The Coloring Book Edit` }, description: seo.metaDescription, type: 'article',
      url: `/articles/${a.slug}`, publishedTime: a.date || undefined,
      authors: [a.author || 'The Coloring Book Edit'],
      ...(a.featuredImage && !a.featuredImage.startsWith('data:') ? { images: [{ url: a.featuredImage, alt: a.title }] } : {}),
    },
    twitter: {
      card: 'summary_large_image', title: seo.seoTitle, description: seo.metaDescription,
      ...(a.featuredImage && !a.featuredImage.startsWith('data:') ? { images: [a.featuredImage] } : {}),
    },
  };
}

export default async function ArticlePage({ params }: { params: { slug: string } }) {
  let { articles, books, settings } = await fetchPublicContent();
  let a = articles.filter((x) => x.kind === 'article' && x.status === 'published').find((x) => x.slug === params.slug);
  if (!a) {
    // A just-published article can be missing from this instance's
    // cached snapshot; refetch fresh once before declaring 404.
    ({ articles, books, settings } = await fetchPublicContent({ fresh: true }));
    a = articles.filter((x) => x.kind === 'article' && x.status === 'published').find((x) => x.slug === params.slug);
  }
  if (!a) notFound();
  const seo = articleSeo(a);
  const base = siteBase();
  const published = books.filter((b) => b.status === 'published');
  const featured = published.filter((b) => b.featured);
  const related = (featured.length ? featured : published).slice(0, 3);
  const guides = publishedGuides(articles);
  const { previous: previousArticle, next: nextArticle } = articleNeighbors(guides, a.slug);
  const moreArticles = relatedArticles(guides, a, 3,
    [previousArticle?.slug, nextArticle?.slug].filter((x): x is string => Boolean(x)));
  const secretGarden = published.find((b) => b.slug === 'secret-garden-10th-anniversary-special-edition');
  const categoryLinks = RELATED_CATEGORIES[a.slug] || [
    ['Adult Coloring Books', '/category/adult-coloring-books'],
    ['Best Book Collections', '/collections'],
  ] as [string, string][];
  const faqs = parseFaq(a.content);
  const articleLd = {
    '@type': 'Article',
    headline: a.title,
    description: seo.metaDescription,
    keywords: seo.keywords.length ? seo.keywords.join(', ') : undefined,
    author: { '@type': 'Organization', name: a.author || 'The Coloring Book Edit', url: base },
    publisher: { '@type': 'Organization', name: 'The Coloring Book Edit', url: base },
    datePublished: a.date || undefined,
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${base}/articles/${a.slug}` },
    articleSection: a.category || 'Guides',
  };
  // FAQPage schema mirrors the visible FAQ section exactly (parseFaq
  // reads it from the article content readers see). No Review/rating schema.
  const jsonLd = faqs.length ? {
    '@context': 'https://schema.org',
    '@graph': [articleLd, {
      '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({
        '@type': 'Question', name: f.question,
        acceptedAnswer: { '@type': 'Answer', text: f.answer },
      })),
    }],
  } : { '@context': 'https://schema.org', ...articleLd };
  return (
    <>
      <div className="narrow">
        <TrackPage label={a.title} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
        <Breadcrumbs items={[{ label: 'Blog', href: '/blog' }, { label: a.title }]} />
        <article style={{ padding: '30px 0 50px' }}>
          <span className="tag">{a.category}</span>
          <h1 style={{ fontSize: 42, margin: '14px 0 10px' }}>{a.title}</h1>
          <p className="meta">{a.date} · {a.author}</p>
          {a.featuredImage ? (
            <div className="article-img article-hero-img" style={{ borderRadius: 18, margin: '24px 0', overflow: 'hidden' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.featuredImage} alt={`${a.title} — original artwork by The Coloring Book Edit`}
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
            </div>
          ) : (
            <div className="article-img" style={{ borderRadius: 18, margin: '24px 0' }} role="img" aria-label={`${a.title} — ${seo.focusKeyword || 'coloring book guide'} artwork`}>
              <span aria-hidden="true">🌸</span>
            </div>
          )}
          <div className="prose">{renderContent(a.content)}</div>
          <div className="disclosure"><strong>{DISCLOSURE}</strong> Links to books, T-shirts, hoodies and coloring supplies on this site go to Amazon; we may earn a commission at no extra cost to you.</div>
          {/* AdSense preparation: renders nothing until a valid ca-pub- ID
              is saved in Admin → Settings. Article pages only. */}
          <AdSenseArticleAds publisherId={settings.adsensePublisherId} slotId={settings.adsenseSlotId} />
          <h2 style={{ fontSize: 26, margin: '30px 0 12px' }}>Keep Exploring</h2>
          <p>
            Browse {categoryLinks.map(([label, href], i) => (
              <span key={href}>{i > 0 && (i === categoryLinks.length - 1 ? ' and ' : ', ')}
                <Link href={href}>{label}</Link></span>
            ))}
            {secretGarden && <> — or start with our pick,{' '}
              <Link href={`/books/${secretGarden.slug}`}>{secretGarden.title}</Link> by {secretGarden.author}</>}.
          </p>
          <ShareRow title={a.title} pinTitle={a.pinTitle} pinDescription={a.pinDescription} />
          {(previousArticle || nextArticle) && (
            <nav className="article-nav" aria-label="More blog articles">
              {previousArticle ? (
                <Link className="article-nav-card" href={`/articles/${previousArticle.slug}`} rel="prev">
                  <span className="article-nav-label">← Previous Article</span>
                  <strong>{previousArticle.title}</strong>
                  <span className="meta">{previousArticle.category}</span>
                </Link>
              ) : <span />}
              {nextArticle ? (
                <Link className="article-nav-card next" href={`/articles/${nextArticle.slug}`} rel="next">
                  <span className="article-nav-label">Next Article →</span>
                  <strong>{nextArticle.title}</strong>
                  <span className="meta">{nextArticle.category}</span>
                </Link>
              ) : <span />}
            </nav>
          )}
          <p><Link href="/blog">← Back to the Blog</Link> · <Link href="/reviews">Book reviews</Link></p>
        </article>
      </div>
      {moreArticles.length > 0 && (
        <section className="section"><div className="wrap">
          <div className="section-head"><p className="eyebrow">Keep reading</p><h2>Related Articles</h2></div>
          <div className="grid">{moreArticles.map((x) => <ArticleCard key={x.id} article={x} />)}</div>
        </div></section>
      )}
      {related.length > 0 && (
        <section className="section alt"><div className="wrap">
          <div className="section-head"><h2>Editor&apos;s Picks</h2></div>
          <div className="grid">{related.map((b) => <BookCard key={b.id} book={b} />)}</div>
        </div></section>
      )}
      <Newsletter />
    </>
  );
}
