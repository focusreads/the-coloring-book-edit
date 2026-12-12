import Link from 'next/link';
import { safeExternalUrl } from '@/lib/safe';
import { DISCLOSURE } from '@/lib/seed';
import { MAX_TSHIRTS } from '@/lib/tshirts';
import { fetchPublicContent } from '@/lib/data';
import { Breadcrumbs, EmptyState, Newsletter, TrackPage } from '@/components/site';
import { audienceLabel, audienceMatches } from '@/lib/types';

/**
 * Shared T-Shirts listing. audience=null is the main /t-shirts page (all
 * picks + Women/Men choice cards); 'women'/'men' filter to that audience
 * page ('both' designs appear on both pages). Existing designs without
 * an audience default to Women, matching
 * lib/data.ts. Each audience page shows at most MAX_TSHIRTS (30).
 */
export async function TShirtListing({ audience, trackLabel, h1, intro, picksHeading, emptyText }: {
  audience: 'women' | 'men' | null;
  trackLabel: string;
  h1: string;
  intro: string;
  picksHeading: string;
  emptyText: string;
}) {
  const { tshirts } = await fetchPublicContent({ products: true });
  const picks = tshirts
    .filter((tee) => tee.status === 'published' && tee.affiliateLink
      && (!audience || audienceMatches(tee.audience, audience)))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
    .slice(0, MAX_TSHIRTS);
  return (
    <>
      <TrackPage label={trackLabel} />
      <section className="tee-hero">
        <div className="tee-art" aria-hidden="true">🌸👕🌿</div>
        <p className="eyebrow">Wear your colors</p>
        <h1>{h1}</h1>
        <p>{intro}</p>
        <div className="hoodie-niches" aria-label="T-shirt styles we curate">
          <span>🌸 Wildflower Garden</span><span>📚 Cozy Book Lover</span><span>🐱 Cozy Cat Lover</span>
        </div>
        {!audience && (
          <div className="hoodie-audience">
            <Link className="hoodie-audience-card" href="/t-shirts/women">
              <strong>Women T-Shirts</strong><span>Wildflower, book lover &amp; cat designs</span>
            </Link>
            <Link className="hoodie-audience-card" href="/t-shirts/men">
              <strong>Men T-Shirts</strong><span>Garden, botanical &amp; cozy reader designs</span>
            </Link>
          </div>
        )}
        <p className="meta" style={{ marginTop: 18 }}>{DISCLOSURE}</p>
      </section>

      <div className="wrap">
        <Breadcrumbs items={audience
          ? [{ label: 'T-Shirts', href: '/t-shirts' }, { label: audience === 'women' ? 'Women' : 'Men' }]
          : [{ label: 'T-Shirts' }]} />
        <section className="section" style={{ paddingTop: 28 }}>
          <div className="section-head">
            <p className="eyebrow">Curated finds</p>
            <h2>{picksHeading}</h2>
            <p>A curated selection — up to thirty designs on this page. Every design is a real product with a legitimate Amazon link; no invented prices or ratings. Check Amazon for current sizes, colors and details.</p>
          </div>
          {picks.length ? (
            <div className="grid tee-grid">
              {picks.map((tee) => (
                <article className="card" key={tee.id}>
                  {tee.imageUrl
                    ? <div className="article-img"><img src={tee.imageUrl} alt={tee.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></div>
                    : <div className="article-img" role="img" aria-label={`Artwork for ${tee.title}`}>👕</div>}
                  <div className="card-body">
                    <span className="tag">T-Shirts · {audienceLabel(tee.audience)}</span>
                    <h3>{tee.title}</h3>
                    <p className="desc">{tee.description}</p>
                    <div className="card-actions">
                      <a className="btn gold" href={safeExternalUrl(tee.affiliateLink)} target="_blank"
                        rel="nofollow sponsored noopener noreferrer">Check This T-Shirt on Amazon</a>
                    </div>
                    <p className="meta">{DISCLOSURE}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title="Our first designs are being curated">
              {emptyText} Check back soon — or browse
              our <Link href="/collections">book collections</Link> in the meantime.
            </EmptyState>
          )}
        </section>
      </div>
      <Newsletter />
    </>
  );
}
