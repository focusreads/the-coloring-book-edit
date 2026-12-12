import type { Metadata } from 'next';
import { safeExternalUrl } from '@/lib/safe';
import Link from 'next/link';
import { DISCLOSURE } from '@/lib/seed';
import { MAX_TSHIRTS } from '@/lib/tshirts';
import { fetchPublicContent } from '@/lib/data';
import { Breadcrumbs, EmptyState, Newsletter, TrackPage } from '@/components/site';
import { audienceLabel } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Cozy Hoodies & Wearable Blankets',
  description: 'Floral, garden and art-inspired Hoodies for coloring lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/hoodies' },
  openGraph: {
    title: 'Cozy Hoodies & Wearable Blankets | The Coloring Book Edit',
    description: 'Floral, garden and art-inspired Hoodies for coloring lovers.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default async function Hoodies() {
  const { hoodies } = await fetchPublicContent({ products: true });
  // Single page only: published designs, sorted, never more than MAX_TSHIRTS (30).
  const picks = hoodies
    .filter((hoodie) => hoodie.status === 'published' && hoodie.affiliateLink)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
    .slice(0, MAX_TSHIRTS);
  return (
    <>
      <TrackPage label="Hoodies" />
      <section className="hoodie-hero">
        <div className="hoodie-art" aria-hidden="true">🌸🧥🌿</div>
        <p className="eyebrow">Stay cozy, keep coloring</p>
        <h1>Cozy Hoodies &amp; Wearable Blankets</h1>
        <p>
          Warm hoodies for people who love gardens, flowers and a quiet hour with
          colored pencils on chilly days — designs that sit happily beside your favorite
          coloring book, from botanical line art to cozy reading-day motifs.
        </p>
        <div className="hoodie-niches" aria-label="Hoodie styles we curate">
          <span>🌸 Wildflower Garden</span><span>📚 Cozy Book Lover</span><span>🐱 Cozy Cat Lover</span>
        </div>
        <div className="hoodie-audience">
          <Link className="hoodie-audience-card" href="/hoodies/women"><strong>Women Hoodies</strong><span>Wildflower, book lover &amp; cat designs</span></Link>
          <Link className="hoodie-audience-card" href="/hoodies/men"><strong>Men Hoodies</strong><span>Garden, botanical &amp; cozy reader designs</span></Link>
        </div>
        <p className="meta" style={{ marginTop: 18 }}>{DISCLOSURE}</p>
      </section>

      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Hoodies' }]} />
        <section className="section" style={{ paddingTop: 28 }}>
          <div className="section-head">
            <p className="eyebrow">Curated finds</p>
            <h2>Our Hoodie Picks</h2>
            <p>A curated selection — up to thirty designs, all on this one page. Every design is a real product with a legitimate Amazon link; no invented prices or ratings. Check Amazon for current sizes, colors and details.</p>
          </div>
          {picks.length ? (
            <div className="grid hoodie-grid">
              {picks.map((hoodie) => (
                <article className="card" key={hoodie.id}>
                  {hoodie.imageUrl
                    ? <div className="article-img"><img src={hoodie.imageUrl} alt={hoodie.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></div>
                    : <div className="article-img" role="img" aria-label={`Artwork for ${hoodie.title}`}>🧥</div>}
                  <div className="card-body">
                    <span className="tag">Hoodies · {audienceLabel(hoodie.audience)}</span>
                    <h3>{hoodie.title}</h3>
                    <p className="desc">{hoodie.description}</p>
                    <div className="card-actions">
                      <a className="btn gold" href={safeExternalUrl(hoodie.affiliateLink)} target="_blank"
                        rel="nofollow sponsored noopener noreferrer">Check This Hoodie on Amazon</a>
                    </div>
                    <p className="meta">{DISCLOSURE}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title="Our first designs are being curated">
              We are choosing floral, garden and art-inspired hoodies we would
              genuinely wear on cozy coloring days. Check back soon — or browse
              our <Link href="/collections">book collections</Link> in the meantime.
            </EmptyState>
          )}
        </section>
      </div>
      <Newsletter />
    </>
  );
}
