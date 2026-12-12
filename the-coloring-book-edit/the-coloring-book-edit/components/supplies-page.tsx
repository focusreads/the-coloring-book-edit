import Link from 'next/link';
import { safeExternalUrl } from '@/lib/safe';
import { DISCLOSURE } from '@/lib/seed';
import { MAX_SUPPLIES_PER_CATEGORY, SUPPLY_CATEGORIES, supplyCategoryLabel, supplyCtaLabel } from '@/lib/supplies';
import type { SupplyCategory } from '@/lib/types';
import { fetchPublicContent } from '@/lib/data';
import { Breadcrumbs, EmptyState, Newsletter, TrackPage } from '@/components/site';

/**
 * Shared Coloring Supplies listing. category=null is the main
 * /coloring-supplies page: ALL supplies together on one page, tote
 * bags prominent (listed first), plus subcategory cards. A category
 * filters to that subcategory page (max 30).
 */
export async function SuppliesListing({ category, trackLabel, h1, intro, picksHeading, emptyText }: {
  category: SupplyCategory | null;
  trackLabel: string;
  h1: string;
  intro: string;
  picksHeading: string;
  emptyText: string;
}) {
  const { supplies } = await fetchPublicContent({ products: true });
  const published = supplies.filter((x) => x.status === 'published' && x.affiliateLink);
  const picks = (category
    ? published.filter((x) => x.category === category)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
        .slice(0, MAX_SUPPLIES_PER_CATEGORY)
    : [...published].sort((a, b) =>
        (a.category === 'tote-bags' ? 0 : 1) - (b.category === 'tote-bags' ? 0 : 1)
        || a.sortOrder - b.sortOrder || a.title.localeCompare(b.title)));
  return (
    <>
      <TrackPage label={trackLabel} />
      <section className="tee-hero">
        <div className="tee-art" aria-hidden="true">👜✏️🌸</div>
        <p className="eyebrow">Tools for quiet coloring hours</p>
        <h1>{h1}</h1>
        <p>{intro}</p>
        <div className="hoodie-niches" aria-label="Supply types we curate">
          <span>👜 Floral Tote Bags</span><span>☕ Cozy Mugs</span><span>✏️ Colored Pencils</span><span>🖍️ Markers</span><span>🖊️ Gel Pens</span>
        </div>
        {!category && (
          <div className="hoodie-audience">
            {SUPPLY_CATEGORIES.map((c) => (
              <Link key={c.slug} className="hoodie-audience-card" href={`/coloring-supplies/${c.slug}`}>
                <strong>{c.emoji} {c.label}</strong><span>{c.blurb}</span>
              </Link>
            ))}
          </div>
        )}
        <p className="meta" style={{ marginTop: 18 }}>{DISCLOSURE}</p>
      </section>

      <div className="wrap">
        <Breadcrumbs items={category
          ? [{ label: 'Coloring Supplies', href: '/coloring-supplies' }, { label: supplyCategoryLabel(category) }]
          : [{ label: 'Coloring Supplies' }]} />
        <section className="section" style={{ paddingTop: 28 }}>
          <div className="section-head">
            <p className="eyebrow">Curated finds</p>
            <h2>{picksHeading}</h2>
            <p>Real products with legitimate Amazon links — no invented prices or ratings. Check Amazon for current colors, sizes and details.</p>
          </div>
          {picks.length ? (
            <div className="grid tee-grid">
              {picks.map((item) => (
                <article className="card" key={item.id}>
                  {item.imageUrl
                    ? <div className="article-img"><img src={item.imageUrl} alt={item.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></div>
                    : <div className="article-img" role="img" aria-label={`Artwork for ${item.title}`}>🎨</div>}
                  <div className="card-body">
                    <span className="tag">{supplyCategoryLabel(item.category)}</span>
                    <h3>{item.title}</h3>
                    <p className="desc">{item.description}</p>
                    <div className="card-actions">
                      <a className="btn gold" href={safeExternalUrl(item.affiliateLink)} target="_blank"
                        rel="nofollow sponsored noopener noreferrer">{supplyCtaLabel(item.category)}</a>
                    </div>
                    <p className="meta">{DISCLOSURE}</p>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title="Our first supplies are being curated">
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
