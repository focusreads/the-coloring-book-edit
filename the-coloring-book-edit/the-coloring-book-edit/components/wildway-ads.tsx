/**
 * Wildway Prints ad cards (owner's own shop) — server-rendered from
 * fetchPublicContent() data, zero extra client requests. Design
 * rules: mockup never cropped (4/5 box, object-fit contain via
 * CardImage), whole card clickable to the exact wildwayprints.com
 * campaign page, real Wildway logo + wildwayprints.com brand strip
 * on every card, "Our Shop" badge, green shop CTA (never the gold
 * Amazon style), no prices/ratings. Links: target _blank,
 * rel="noopener" (own store — not a paid placement, so no
 * sponsored/nofollow), UTM attribution appended at render time.
 * A slot with no eligible ads renders nothing (no empty boxes).
 */
import { CardImage } from './site';
import {
  WILWAY_DEFAULT_CTA, WILWAY_LOGO_URL, WILWAY_SHOP_NOTE,
  pickWildwayAds, wildwayLabel, withWildwayUtm,
  type PickOptions, type WildwayAd,
} from '@/lib/wildway-ads';

export function WildwayAdCard({ ad, placement }: { ad: WildwayAd; placement: string }) {
  return (
    <a className="card wildway-card" href={withWildwayUtm(ad.url, ad, placement)}
      target="_blank" rel="noopener"
      aria-label={`${ad.name} on Wildway Prints`}>
      <div className="wildway-img">
        <span className="wildway-badge">Our Shop</span>
        <CardImage src={ad.imageUrl} alt={ad.alt || ad.name} width={1200} height={1500}
          sizes="(max-width: 640px) 92vw, (max-width: 900px) 50vw, 400px" />
      </div>
      <div className="card-body">
        {ad.tag && <span className="tag">{ad.tag}</span>}
        <h3>{ad.name}</h3>
        {ad.line && <p className="desc">{ad.line}</p>}
        <span className="shop-cta">{ad.ctaText || WILWAY_DEFAULT_CTA}</span>
        <div className="wildway-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="wildway-logo-img" src={WILWAY_LOGO_URL} alt="Wild Way Prints logo" loading="lazy" />
          <span className="wildway-addr">wildwayprints.com</span>
        </div>
      </div>
    </a>
  );
}

export function WildwayAdsSection({ ads, settings, placement, themes, max, heading, intro, note, options, shopButton }: {
  ads: WildwayAd[];
  settings: Record<string, string>;
  placement: string;
  themes: string[];
  max: number;
  heading: string;
  intro?: string;
  note?: string;
  options?: PickOptions;
  /** Homepage slot H1: centered "Visit Wildway Prints" button under the cards. */
  shopButton?: boolean;
}) {
  const picks = pickWildwayAds(ads, settings, placement, themes, max, options);
  if (!picks.length) return null;
  return (
    <section className="section wildway-shelf" aria-label={`${heading} — Wildway Prints, our own shop`}>
      <div className="section-head">
        <p className="eyebrow">{wildwayLabel(settings)}</p>
        <h2>{heading}</h2>
        {intro && <p>{intro}</p>}
      </div>
      <div className="wildway-grid">
        {picks.map((ad) => <WildwayAdCard key={ad.id} ad={ad} placement={placement} />)}
      </div>
      {shopButton && (
        <p style={{ textAlign: 'center', marginTop: 28 }}>
          <a className="btn" href={`https://wildwayprints.com/?utm_source=thecoloringbookedit&utm_medium=wildway-ad&utm_campaign=shop&utm_content=${placement.toLowerCase()}`}
            target="_blank" rel="noopener">Visit Wildway Prints</a>
        </p>
      )}
      <p className="wildway-note">{note || WILWAY_SHOP_NOTE}</p>
    </section>
  );
}
