import type { Metadata } from 'next';
import Link from 'next/link';
import { DISCLOSURE } from '@/lib/seed';
import { MAX_TSHIRTS } from '@/lib/tshirts';
import { fetchPublicContent } from '@/lib/data';
import { Breadcrumbs, EmptyState, Newsletter, TrackPage } from '@/components/site';

export const metadata: Metadata = {
  title: 'Coloring-Inspired T-Shirts',
  description: 'Floral, garden and art-inspired T-shirts for coloring lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/t-shirts' },
  openGraph: {
    title: 'Coloring-Inspired T-Shirts | The Coloring Book Edit',
    description: 'Floral, garden and art-inspired T-shirts for coloring lovers.',
    type: 'website',
  },
};

export const dynamic = 'force-dynamic';

export default async function TShirts() {
  const { tshirts } = await fetchPublicContent();
  // Single page only: published designs, sorted, never more than MAX_TSHIRTS (30).
  const picks = tshirts
    .filter((tee) => tee.status === 'published' && tee.affiliateLink)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
    .slice(0, MAX_TSHIRTS);
  return (
    <>
      <TrackPage label="T-Shirts" />
      <section className="tee-hero">
        <div className="tee-art" aria-hidden="true">🌸👕🌿</div>
        <p className="eyebrow">Wear your colors</p>
        <h1>Coloring-Inspired T-Shirts</h1>
        <p>
          Soft tees for people who love gardens, flowers and a quiet hour with
          colored pencils — designs that sit happily beside your favorite
          coloring book, from botanical line art to cozy reading-day motifs.
        </p>
        <p className="meta" style={{ marginTop: 18 }}>{DISCLOSURE}</p>
      </section>

      <div className="wrap">
        <Breadcrumbs items={[{ label: 'T-Shirts' }]} />
        <section className="section" style={{ paddingTop: 28 }}>
          <div className="section-head">
            <p className="eyebrow">Curated finds</p>
            <h2>Our T-Shirt Picks</h2>
            <p>A curated selection — up to thirty designs, all on this one page. Every design is a real product with a legitimate Amazon link; no invented prices or ratings. Check Amazon for current sizes, colors and details.</p>
          </div>
          {picks.length ? (
            <div className="grid tee-grid">
              {picks.map((tee) => (
                <article className="card" key={tee.id}>
                  {tee.imageUrl
                    ? <div className="article-img"><img src={tee.imageUrl} alt={tee.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></div>
                    : <div className="article-img" role="img" aria-label={`Artwork for ${tee.title}`}>👕</div>}
                  <div className="card-body">
                    <span className="tag">T-Shirts</span>
                    <h3>{tee.title}</h3>
                    <p className="desc">{tee.description}</p>
                    <div className="card-actions">
                      <a className="btn gold" href={tee.affiliateLink} target="_blank"
                        rel="nofollow sponsored noopener noreferrer">Check This T-Shirt on Amazon</a>
                    </div>
                    <p className="meta">{DISCLOSURE}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title="Our first designs are being curated">
              We are choosing floral, garden and art-inspired tees we would
              genuinely wear on coloring days. Check back soon — or browse
              our <Link href="/collections">book collections</Link> in the meantime.
            </EmptyState>
          )}
        </section>
      </div>
      <Newsletter />
    </>
  );
}
