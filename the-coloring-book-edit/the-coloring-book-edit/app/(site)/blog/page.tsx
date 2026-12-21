import type { Metadata } from 'next';
import { serializeJsonLd } from '@/lib/safe';
import { DEFAULT_OG_IMAGE, DISCLOSURE } from '@/lib/seed';
import { siteBase } from '@/lib/seo';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { fetchPublicContent } from '@/lib/data';
import { blogPageHref, paginateBlog, parseBlogPage, publishedGuides } from '@/lib/blog';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
import { ArticleCard, Breadcrumbs, EmptyState, TrackPage } from '@/components/site';
import { WildwayAdCard } from '@/components/wildway-ads';
import { blogWildwayAd } from '@/lib/wildway-ads';

export function generateMetadata({ searchParams }: { searchParams: { page?: string } }): Metadata {
  const page = parseBlogPage(searchParams.page) ?? 1;
  const canonical = blogPageHref(page);
  return {
  title: { absolute: `Adult Coloring Book Guides${page > 1 ? ` — Page ${page}` : ''} | The Coloring Book Edit` },
  description: 'Adult coloring book guides: how to choose adult, floral and mandala coloring books, colored pencils vs markers, beginner tips and cozy gift ideas.',
  keywords: ['adult coloring books', 'floral coloring books', 'mandala coloring books', 'coloring books for beginners', 'coloring books for kids', 'adult coloring books for stress relief', 'coloring book gift for women', 'wildflower shirt', 'book lover shirt', 'cat lover shirt'],
  alternates: { canonical },
  openGraph: {
    title: 'Adult Coloring Book Guides | The Coloring Book Edit Blog',
    description: 'How to choose adult, floral and mandala coloring books — original guides, pencils vs markers, and beginner tips.',
    type: 'website', url: canonical,
    images: [{ url: DEFAULT_OG_IMAGE, alt: 'The Coloring Book Edit — adult coloring book guides' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Adult Coloring Book Guides | The Coloring Book Edit Blog',
    description: 'How to choose adult, floral and mandala coloring books — original guides and beginner tips.',
    images: [DEFAULT_OG_IMAGE],
  },
  };
}

export default async function Blog({ searchParams }: { searchParams: { page?: string } }) {
  const db = await fetchPublicContent();
  const { articles } = db;
  const guides = publishedGuides(articles);
  const requestedPage = parseBlogPage(searchParams.page);
  const blogPage = requestedPage === null ? null : paginateBlog(guides, requestedPage);
  if (!blogPage) notFound();
  const { items: pageGuides, page, totalPages, startIndex } = blogPage;
  // Wildway Prints in-feed card (placement B1): one shop card after
  // the 4th article card, rotating by page number. Visually distinct
  // (Our Shop badge + brand strip), never position 1, max 1 per page.
  const blogAd = blogWildwayAd(db.wildwayAds, db.settings, page);
  const gridCards = pageGuides.map((a) => <ArticleCard key={a.id} article={a} />);
  if (blogAd) {
    gridCards.splice(Math.min(4, gridCards.length), 0,
      <WildwayAdCard key="wildway-infeed" ad={blogAd} placement="B1" />);
  }
  const base = siteBase();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Blog', name: 'The Coloring Book Edit Blog', url: `${base}/blog`,
        description: 'Adult coloring book guides: floral and mandala coloring books, tools and beginner tips.',
        publisher: { '@type': 'Organization', name: 'The Coloring Book Edit', url: base },
      },
      {
        '@type': 'ItemList', name: 'Coloring Book Guides',
        itemListElement: pageGuides.map((a, i) => ({
          '@type': 'ListItem', position: startIndex + i + 1, name: a.title, url: `${base}/articles/${a.slug}`,
        })),
      },
    ],
  };
  return (
    <>
      <TrackPage label="Blog" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Blog' }]} />
        <section className="section" style={{ paddingTop: 28 }}>
          <div className="section-head">
            <p className="eyebrow">Learn &amp; color better</p>
            <h1 style={{ fontSize: 44 }}>The Coloring Book Edit Blog</h1>
            <p>Original guides to help you choose books you will actually finish — paper, tools, design styles and gentle beginner advice — plus our cozy wildflower, book lover and cat lover T-shirt guides.</p>
            <p className="meta">{DISCLOSURE}</p>
          </div>
          {pageGuides.length
            ? <div className="grid">{gridCards}</div>
            : <EmptyState title="New guides are being written">Our next coloring guides will appear here soon. Check back shortly.</EmptyState>}
          {totalPages > 1 && (
            <nav className="pagination" aria-label="Blog pages">
              {page > 1
                ? <Link className="btn ghost small" href={blogPageHref(page - 1)} rel="prev">← Previous</Link>
                : <span className="btn ghost small disabled" aria-disabled="true">← Previous</span>}
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                n === page
                  ? <span key={n} className="pagination-page current" aria-current="page">{n}</span>
                  : <Link key={n} className="pagination-page" href={blogPageHref(n)} aria-label={`Blog page ${n}`}>{n}</Link>
              ))}
              {page < totalPages
                ? <Link className="btn ghost small" href={blogPageHref(page + 1)} rel="next">Next →</Link>
                : <span className="btn ghost small disabled" aria-disabled="true">Next →</span>}
            </nav>
          )}
        </section>
      </div>
    </>
  );
}
