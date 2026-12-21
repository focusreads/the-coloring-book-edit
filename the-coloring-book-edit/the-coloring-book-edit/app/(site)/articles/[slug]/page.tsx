import type { Metadata } from 'next';
import { serializeJsonLd } from '@/lib/safe';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DEFAULT_OG_IMAGE, DISCLOSURE, seedDB } from '@/lib/seed';
import { fetchArticleBySlug, fetchArticleContent, fetchPublicContent, segmentDegraded } from '@/lib/data';
import { fetchLicenseSettings } from '@/lib/license-settings.server';
import { articleSeo, siteBase } from '@/lib/seo';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
// Empty params + dynamicParams (default) = generate each slug on first
// visit, then serve it from ISR cache instead of Supabase per visitor.
export async function generateStaticParams() { return []; }
import { ArticleCard, BookCard, Breadcrumbs, CardImage, ShareRow, TrackPage } from '@/components/site';
import { articleNeighbors, formatDisplayDate, publishedGuides, relatedArticles } from '@/lib/blog';
import { renderContent, parseFaq } from '@/lib/content';
import { displayArticleCategory } from '@/lib/article-category';
import { AdSenseArticleAds } from '@/components/adsense';
import { WildwayAdsSection } from '@/components/wildway-ads';
import { ownDesignSlugsForArticle, themesForArticle } from '@/lib/wildway-ads';
import { LicenseCta } from '@/components/license-code';
import { SubscribeForm } from '@/components/subscribe-form';

/* Relevant category shelves for internal linking, per guide. */
const RELATED_CATEGORIES: Record<string, [string, string][]> = {
  'how-to-choose-an-adult-coloring-book': [
    ['Adult Coloring Books', '/category/adult-coloring-books'],
    ['Floral Coloring Books', '/category/floral-coloring-books'],
    ['Mandala Coloring Books', '/category/mandala-coloring-books'],
  ],
  'what-makes-a-good-floral-coloring-book': [
    ['Floral Coloring Books', '/category/floral-coloring-books'],
    ['Best Book Collections', '/collections'],
  ],
  'colored-pencils-vs-markers': [
    ['Capybara Collection', '/capybara'],
    ['Adult Coloring Books', '/category/adult-coloring-books'],
    ['Mandala Coloring Books', '/category/mandala-coloring-books'],
    ['Kids Coloring Books', '/category/kids-coloring-books'],
  ],
  'how-to-start-coloring-as-a-beginner': [
    ['Adult Coloring Books', '/category/adult-coloring-books'],
    ['Kids Coloring Books', '/category/kids-coloring-books'],
  ],
  'wildflower-t-shirts-for-garden-lovers': [
    ['Our T-Shirt Shop', 'https://wildwayprints.com/'],
    ['Floral Coloring Books', '/category/floral-coloring-books'],
    ['Best Book Collections', '/collections'],
  ],
  'cozy-book-lover-t-shirts': [
    ['Our T-Shirt Shop', 'https://wildwayprints.com/'],
    ['Adult Coloring Books', '/category/adult-coloring-books'],
    ['Best Book Collections', '/collections'],
  ],
  'cozy-floral-hoodies-for-coloring-lovers': [
    ['Capybara Collection', '/capybara'],
    ['Floral Coloring Books', '/category/floral-coloring-books'],
    ['Best Book Collections', '/collections'],
  ],
  'cozy-cat-lover-t-shirts': [
    ['Our T-Shirt Shop', 'https://wildwayprints.com/'],
    ['Animal Coloring Books', '/category/animal-coloring-books'],
    ['Best Book Collections', '/collections'],
  ],
};

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const { article: a } = await fetchArticleBySlug(params.slug);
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
      images: [{ url: a.featuredImage && !a.featuredImage.startsWith('data:') ? a.featuredImage : DEFAULT_OG_IMAGE, alt: a.title }],
    },
    twitter: {
      card: 'summary_large_image', title: seo.seoTitle, description: seo.metaDescription,
      images: [a.featuredImage && !a.featuredImage.startsWith('data:') ? a.featuredImage : DEFAULT_OG_IMAGE],
    },
  };
}

export default async function ArticlePage({ params }: { params: { slug: string } }) {
  // Article-page resilience (2026-12-14): load this article with one
  // light single-row query, in parallel with the shared public
  // content. The page used to depend on the whole articles list
  // segment; under database distress that segment timed out and
  // existing articles 500'd on cold instances. Now the article
  // itself comes from the fast slug read (same tagged Data Cache,
  // so a stale copy still serves during distress), while books,
  // settings and related-article data come from the last-good
  // public content when available and degrade to seed defaults —
  // never blocking the article itself.
  const [direct, pub, license] = await Promise.all([
    fetchArticleBySlug(params.slug),
    fetchPublicContent().catch(() => null),
    fetchLicenseSettings(),
  ]);
  const articles = pub?.articles ?? (direct.article ? [direct.article] : []);
  const books = pub?.books ?? [];
  const settings = pub?.settings ?? seedDB().settings;
  const wildwayAds = pub?.wildwayAds ?? seedDB().wildwayAds;
  let a = direct.article;
  if (!a) {
    a = articles.filter((x) => x.kind === 'article' && x.status === 'published').find((x) => x.slug === params.slug) ?? null;
  }
  // Never 404 an existing article because the database timed out:
  // throw so ISR keeps the previous good page (same protection as
  // book pages). Only a confirmed-absent slug 404s.
  if (!a && (direct.failed || segmentDegraded('articles'))) throw new Error('article lookup degraded: database unavailable');
  if (!a) notFound();
  // The slug read already carries the body; the list copy does not.
  // Load the body with one small query only when it is missing, and
  // never let a body-fetch failure blank an otherwise good page.
  if (!a.content) {
    const body = await fetchArticleContent(a.slug).catch(() => null);
    if (body) a = { ...a, content: body };
  }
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
    articleSection: displayArticleCategory(a.category),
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
          <span className="tag">{displayArticleCategory(a.category)}</span>
          <h1 style={{ fontSize: 42, margin: '14px 0 10px' }}>{a.title}</h1>
          <p className="meta">{formatDisplayDate(a.date)} · {a.author}</p>
          {a.featuredImage ? (
            <div className="article-img article-hero-img" style={{ borderRadius: 18, margin: '24px 0', overflow: 'hidden' }}>
              <CardImage src={a.featuredImage} alt={`${a.title} — original artwork by The Coloring Book Edit`}
                width={1280} height={800} sizes="(max-width: 900px) 100vw, 820px" eager />
            </div>
          ) : (
            <div className="article-img" style={{ borderRadius: 18, margin: '24px 0' }} role="img" aria-label={`${a.title} — ${seo.focusKeyword || 'coloring book guide'} artwork`}>
              <span aria-hidden="true">🌸</span>
            </div>
          )}
          <div className="prose">{renderContent(a.content)}</div>
          {/* Commercial License offer on printable coloring-pages
              articles (2026-12-19): readers printing pages for
              products they sell are exactly the license audience. */}
          {license.enabled && a.slug.includes('coloring-pages') && (
            <LicenseCta testId="article-license-cta"
              text="Selling coloring books, worksheet packs or classroom materials? Our Commercial License lets you use these designs in products you sell — one payment, no expiry, watermark-free downloads." />
          )}
          {/* Capybara product articles carry no direct Amazon link in the
              body (QA 2026-12-14); give readers one clear path to the
              featured find's shelf, where its Amazon button lives. */}
          {a.slug.includes('capybara') && (
            <div className="cta-box" style={{ margin: '26px 0' }}>
              <h2 style={{ fontSize: 24, margin: '0 0 8px' }}>Find This Capybara Pick</h2>
              <p style={{ margin: '0 0 14px' }}>See this capybara find with its current Amazon price and availability in our Capybara Collection.</p>
              <Link className="btn gold" href="/capybara">Browse the Capybara Collection</Link>
            </div>
          )}
          <div className="disclosure"><strong>{DISCLOSURE}</strong> Links to books and capybara gifts on this site go to Amazon; we may earn a commission at no extra cost to you.</div>
          {/* Wildway Prints end block (placement A1; T1 on the
              printable hub): our own shop after the disclosure,
              before any AdSense slot. Theme-matched; a dedicated
              design article never re-shows its own design. Themed
              pages with no matching design hide the block. */}
          <WildwayAdsSection
            ads={wildwayAds}
            settings={settings}
            placement={a.slug === 'free-printable-coloring-pages' ? 'T1' : 'A1'}
            themes={a.slug === 'free-printable-coloring-pages'
              ? ['capybara', 'animal', 'floral']
              : themesForArticle(a)}
            max={3}
            heading={a.slug === 'free-printable-coloring-pages'
              ? 'Love Coloring? Wear It Too'
              : 'From Our Shop: Wear the Calm'}
            options={{ excludeSlugs: ownDesignSlugsForArticle(a, wildwayAds) }}
          />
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
          <ShareRow title={a.title} pinTitle={a.pinTitle} pinDescription={a.pinDescription} pinImage={a.pinImage} />
          {/* Email list (2026-12-19): free printable pack in exchange
              for a weekly-email signup. The printable hub reports its
              own source so Admin can see where subscribers came from. */}
          <SubscribeForm source={a.slug === 'free-printable-coloring-pages' ? 'printable-hub' : 'article'} />
          {(previousArticle || nextArticle) && (
            <nav className={`article-nav${previousArticle && nextArticle ? '' : ' single'}`} aria-label="More blog articles">
              {previousArticle ? (
                <Link className="article-nav-card" href={`/articles/${previousArticle.slug}`} rel="prev">
                  <span className="article-nav-label">← Previous Article</span>
                  <strong>{previousArticle.title}</strong>
                  <span className="meta">{displayArticleCategory(previousArticle.category)}</span>
                </Link>
              ) : <span />}
              {nextArticle ? (
                <Link className="article-nav-card next" href={`/articles/${nextArticle.slug}`} rel="next">
                  <span className="article-nav-label">Next Article →</span>
                  <strong>{nextArticle.title}</strong>
                  <span className="meta">{displayArticleCategory(nextArticle.category)}</span>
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
          <div className="grid three">{moreArticles.map((x) => <ArticleCard key={x.id} article={x} />)}</div>
        </div></section>
      )}
      {related.length > 0 && (
        <section className="section alt"><div className="wrap">
          <div className="section-head"><h2>Editor&apos;s Picks</h2></div>
          <div className="grid three">{related.map((b) => <BookCard key={b.id} book={b} />)}</div>
        </div></section>
      )}
    </>
  );
}
