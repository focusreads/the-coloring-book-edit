import type { Metadata } from 'next';
import { fetchPublicContent } from '@/lib/data';
import { DISCLOSURE } from '@/lib/seed';
import { coloringGuidesOnly, reviewShelf } from '@/lib/blog';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
import { ArticleCard, Breadcrumbs, EmptyState, TrackPage } from '@/components/site';
import { WildwayAdsSection } from '@/components/wildway-ads';
export const metadata: Metadata = { title: 'Coloring Book Reviews', description: 'Read original coloring book reviews and honest editorial notes for adult, floral, mandala and kids coloring books — verified details only, no copied ratings.', keywords: ['coloring book reviews', 'best coloring books', 'adult coloring book reviews', 'floral coloring book reviews'], alternates: { canonical: '/reviews' } };
export default async function Reviews() {
  const { articles, wildwayAds, settings } = await fetchPublicContent();
  const list = reviewShelf(articles);
  const guides = coloringGuidesOnly(articles);
  return (
    <div className="wrap">
      <TrackPage label="Book Reviews" />
      <Breadcrumbs items={[{ label: 'Book Reviews' }]} />
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="section-head"><p className="eyebrow">Original editorial</p><h1 style={{ fontSize: 44 }}>Book Reviews</h1>
        <p>Honest, original reviews. We never copy Amazon customer reviews, invent ratings, or claim hands-on testing that did not happen.</p><p className="meta">{DISCLOSURE}</p></div>
        {list.length
          ? <div className="grid">{list.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
          : <EmptyState title="Our first reviews are being written">We review real books with verified details only, so this shelf grows one honest review at a time. Check back soon — or start with our coloring guides below.</EmptyState>}
      </section>
      <section className="section" style={{ paddingTop: 0 }}>
        <div className="section-head"><h2>Coloring Guides</h2></div>
        {guides.length
          ? <div className="grid">{guides.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
          : <EmptyState title="Guides are being written">New coloring guides will appear here soon.</EmptyState>}
      </section>
      {/* Wildway Prints end strip (placement R1): after the Coloring
          Guides grid — the review grid itself stays ad-free (trust
          surface). General/cozy designs from our own shop. */}
      <WildwayAdsSection
        ads={wildwayAds}
        settings={settings}
        placement="R1"
        themes={['general', 'cozy']}
        max={3}
        heading="Cozy Designs From Our Shop"
      />
    </div>
  );
}
