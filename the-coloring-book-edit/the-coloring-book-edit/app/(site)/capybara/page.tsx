import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchPublicContent } from '@/lib/data';
import { CAPYBARA_OG_IMAGE, DISCLOSURE } from '@/lib/seed';
import { ArticleCard, Breadcrumbs, CardImage, TrackPage, TrackedAmazonLink } from '@/components/site';
import { CAPYBARA_KINDS, capybaraKindCta, capybaraKindLabel } from '@/lib/capybara-products';
import { WildwayAdsSection } from '@/components/wildway-ads';

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
export const metadata: Metadata = {
  title: 'Capybara Gifts — Plush & Hoodies',
  description: 'Our cozy capybara collection: capybara plush and stuffed animals, wearable blanket hoodies, mugs and calm gift ideas for capybara lovers.',
  keywords: ['capybara', 'capybara plush', 'cute capybara', 'capybara hoodie', 'capybara mug', 'capybara gifts', 'capybara stuffed animal', 'capybara collection'],
  alternates: { canonical: '/capybara' },
  openGraph: {
    title: 'Capybara Collection | The Coloring Book Edit',
    description: 'Cozy capybara plush, wearable blanket hoodies, mugs and gifts — curated calm for capybara lovers.',
    url: '/capybara', type: 'website',
    images: [{ url: CAPYBARA_OG_IMAGE, alt: 'Capybara Collection — cozy capybara gifts' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Capybara Collection | The Coloring Book Edit',
    description: 'Cozy capybara plush, wearable blanket hoodies, mugs and gifts — curated calm for capybara lovers.',
    images: [CAPYBARA_OG_IMAGE],
  },
};

/** Original capybara artwork drawn for this page (SVG, site palette).
 *  No Amazon or third-party imagery is used anywhere on this page. */
function CapybaraArt() {
  return (
    <svg className="capy-art" viewBox="0 0 520 420" role="img"
      aria-label="Original illustration of a calm capybara with an orange on its head, resting among flowers by a pond">
      <circle cx="260" cy="205" r="178" fill="#F2EDE3" />
      <circle cx="260" cy="205" r="178" fill="none" stroke="#C3A66A" strokeWidth="2" strokeDasharray="3 9" />
      <circle cx="118" cy="96" r="34" fill="#E9DFC8" />
      <circle cx="418" cy="120" r="22" fill="#CBD5BE" />
      {/* pond */}
      <ellipse cx="260" cy="342" rx="190" ry="34" fill="#CBD5BE" />
      <ellipse cx="260" cy="336" rx="150" ry="24" fill="#A6B39B" opacity=".55" />
      <path d="M120 342q28-10 56 0t56 0 56 0 56 0 56 0" fill="none" stroke="#FAF8F3" strokeWidth="4" strokeLinecap="round" opacity=".8" />
      {/* leaves behind */}
      <g fill="#A6B39B">
        <path d="M96 300q-34-64 6-118 26 58 10 118z" />
        <path d="M428 300q36-60 2-116-28 56-14 116z" />
        <path d="M140 316q-44-40-40-96 34 34 40 96z" opacity=".7" />
        <path d="M384 316q46-38 44-94-36 32-44 94z" opacity=".7" />
      </g>
      {/* body */}
      <path d="M118 330q-6-96 62-128 58-27 138-20 74 6 96 62 14 38 4 86z" fill="#B98A5E" />
      <path d="M118 330q-6-96 62-128 20-9 46-14-58 34-62 142z" fill="#A87B52" opacity=".65" />
      {/* legs */}
      <rect x="168" y="316" width="30" height="34" rx="13" fill="#8F6844" />
      <rect x="330" y="316" width="30" height="34" rx="13" fill="#8F6844" />
      {/* head */}
      <path d="M300 118q78-14 104 40 20 42-8 76-30 36-92 34-58-2-78-44-18-38 6-74 22-26 68-32z" fill="#C79A6B" />
      {/* snout */}
      <path d="M356 196q52-6 62 24 8 28-22 42-34 15-64 2-24-11-20-38 4-24 44-30z" fill="#D9B98C" />
      <ellipse cx="402" cy="222" rx="7" ry="10" fill="#5C4630" transform="rotate(18 402 222)" />
      <path d="M384 250q14 8 28 2" fill="none" stroke="#5C4630" strokeWidth="4" strokeLinecap="round" />
      {/* ear + eye + cheek */}
      <circle cx="316" cy="128" r="20" fill="#A87B52" />
      <circle cx="316" cy="128" r="10" fill="#8F6844" />
      <path d="M322 186q12 10 26 0" fill="none" stroke="#3E2F21" strokeWidth="6" strokeLinecap="round" />
      <ellipse cx="306" cy="222" rx="17" ry="11" fill="#E3A98F" opacity=".75" />
      {/* orange on head */}
      <circle cx="356" cy="96" r="27" fill="#E8A04C" />
      <path d="M356 70q4-16 22-18-2 16-22 18z" fill="#263D32" />
      <circle cx="346" cy="88" r="6" fill="#F4C078" />
      {/* flowers */}
      <g>
        {[[108, 322], [150, 344], [404, 330], [442, 306]].map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            {[0, 72, 144, 216, 288].map((a) => (
              <ellipse key={a} cx="0" cy="-11" rx="7" ry="11" fill={i % 2 ? '#E7C9D2' : '#FAF8F3'} transform={`rotate(${a})`} />
            ))}
            <circle r="6" fill="#C3A66A" />
          </g>
        ))}
      </g>
      {/* sparkles */}
      <g fill="#C3A66A">
        <path d="M92 168l4 12 12 4-12 4-4 12-4-12-12-4 12-4z" />
        <path d="M440 200l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" />
        <path d="M398 62l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" />
      </g>
    </svg>
  );
}

interface Pick { id: string; title: string; description: string; imageUrl: string; affiliateLink: string; tag: string; cta: string }

function PickCard({ pick }: { pick: Pick }) {
  return (
    <article className="card">
      {pick.imageUrl
        ? <div className="article-img"><CardImage src={pick.imageUrl} alt={pick.title} width={800} height={600} sizes="(max-width: 640px) 92vw, (max-width: 900px) 50vw, 400px" /></div>
        : <div className="article-img capy-pick-art" role="img" aria-label={`Artwork for ${pick.title}`}>🦫</div>}
      <div className="card-body">
        <span className="tag">{pick.tag}</span>
        <h3>{pick.title}</h3>
        <p className="desc">{pick.description}</p>
        <div className="card-actions">
          <TrackedAmazonLink href={pick.affiliateLink} label={pick.title}>{pick.cta}</TrackedAmazonLink>
        </div>
        {/* Disclosure lives once in the hero + footer; repeating it under
            every card showed it 22× on this page (QA 2026-12-14). */}
      </div>
    </article>
  );
}

const hasCapybara = (...fields: (string | undefined)[]) =>
  fields.some((f) => (f || '').toLowerCase().includes('capybara'));

export default async function CapybaraPage() {
  const db = await fetchPublicContent({ products: true });
  const { settings } = db;

  // Real, published Capybara Collection products only — managed in
  // Admin -> Capybara Collection (lib/capybara-products.ts). Capybara
  // designs that lived in the removed Hoodies/Supplies sections were
  // migrated into this list (owner decision 2026-12-12). No books
  // here; books live in their own categories.
  const products = db.capybaraProducts
    .filter((x) => x.status === 'published' && x.amazonUrl)
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name));
  const shelfPicks = (kind: string): Pick[] => products
    .filter((x) => x.kind === kind)
    .map((x) => ({
      id: x.id, title: x.name, description: x.description, imageUrl: x.imageUrl,
      affiliateLink: x.amazonUrl,
      tag: capybaraKindLabel(x.kind),
      cta: capybaraKindCta(x.kind),
    }));
  const articles = db.articles.filter((a) => a.status === 'published'
    && hasCapybara(a.title, a.excerpt, a.focusKeyword, a.slug));
  const totalPicks = products.length;
  const gelPensVisible = (settings.capybaraSuppliesVisible || 'on').trim().toLowerCase() !== 'off';
  const gelPensHeading = settings.capybaraSuppliesHeading || 'Capybara Gel Pens & Writing';

  const heading = (!settings.capybaraHeading || settings.capybaraHeading === 'Capybara Corner') ? 'Capybara Collection' : settings.capybaraHeading;
  const intro = settings.capybaraIntro
    || 'Slow down with the world’s calmest animal. Cozy capybara plush, wearable blanket hoodies, mugs and gift sets for capybara lovers — every capybara pick in one cozy place, curated one careful pick at a time.';
  const instagramUrl = settings.capybaraInstagramUrl || settings.instagramUrl || '';

  const pickSection = (eyebrow: string, title: string, picks: Pick[], emptyHref: string, emptyLabel: string) => (
    <section className="section capy-section">
      <div className="section-head">
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
      </div>
      {picks.length ? (
        <div className="grid">{picks.map((p) => <PickCard key={p.id} pick={p} />)}</div>
      ) : (
        <div className="empty-state">
          <span className="motif" aria-hidden="true">🦫</span>
          <h3>Being curated with care</h3>
          <p>Our first capybara picks for this shelf are on their way. Meanwhile, browse <Link href={emptyHref}>{emptyLabel}</Link>.</p>
        </div>
      )}
    </section>
  );

  return (
    <>
      <TrackPage label="Capybara Collection" />
      <section className="hero capy-hero">
        <div className="hero-in capy-hero-in">
          <div>
            <p className="eyebrow">The Coloring Book Edit · Cozy Animals</p>
            <h1>{heading}</h1>
            <p>{intro}</p>
            <p className="meta" style={{ marginTop: 20 }}>{DISCLOSURE}</p>
          </div>
        </div>
      </section>

      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Capybara Collection' }]} />


        {CAPYBARA_KINDS.map((kind) => {
          const picks = shelfPicks(kind.slug);
          if (!picks.length) return null;
          if (kind.slug === 'gel-pens' && !gelPensVisible) return null;
          // 'other' label already contains "Capybara" — prefixing it again
          // read "Capybara More Capybara Finds" (QA 2026-12-14).
          const title = kind.slug === 'gel-pens' ? gelPensHeading
            : kind.slug === 'other' ? kind.label : `Capybara ${kind.label}`;
          return <div key={kind.slug}>{pickSection(kind.eyebrow, title, picks, '/capybara', 'the full collection')}</div>;
        })}
        {/* Empty shelves stay hidden (owner lean-pages rule): when no
            products are loaded yet, show stories only — never an
            empty "being curated" shelf. */}

        {/* Wildway Prints shelf (placement P1, owner-approved sample
            2026-12-21): our own capybara designs after the Amazon
            shelves, before Stories. Clearly labeled own shop — never
            mixed into an Amazon shelf. Hidden when no ads qualify. */}
        <WildwayAdsSection
          ads={db.wildwayAds}
          settings={settings}
          placement="P1"
          themes={['capybara']}
          max={4}
          heading="From Our Shop: Capybara Tees & Hoodies"
          intro="Our own capybara designs, printed to order on hoodies and tees. Wildway Prints is our own shop — not an Amazon listing."
        />

        <section className="section capy-section">
          <div className="section-head">
            <p className="eyebrow">Read &amp; relax</p>
            <h2>Capybara Stories &amp; Guides</h2>
          </div>
          {articles.length ? (
            <>
              {/* Latest 9 stories only (page-weight fix 2026-12-14):
                  rendering every capybara article put 47 images on
                  this page. The rest stay one tap away in search. */}
              <div className="grid">{articles.slice(0, 9).map((a) => <ArticleCard key={a.id} article={a} />)}</div>
              {articles.length > 9 && (
                <p style={{ marginTop: 18 }}>
                  <Link className="btn ghost" href="/search?q=capybara">Browse all {articles.length} capybara stories</Link>
                </p>
              )}
            </>
          ) : (
            <div className="empty-state">
              <span className="motif" aria-hidden="true">🌿</span>
              <h3>Stories are sprouting</h3>
              <p>Capybara articles are coming soon. Meanwhile, enjoy our <Link href="/blog">cozy coloring guides</Link>.</p>
            </div>
          )}
        </section>

        {instagramUrl && (
          <div className="cta-box capy-cta">
            <h2>Follow the Capybara on Instagram</h2>
            <p>Daily capybara calm, cozy coloring moments and new picks — come say hello.</p>
            <p style={{ marginTop: 18 }}>
              <a className="btn gold" href={instagramUrl} target="_blank" rel="noopener noreferrer">Visit Our Instagram</a>
            </p>
          </div>
        )}

        <div className="disclosure">
          <strong>Affiliate disclosure:</strong> {DISCLOSURE} We do Amazon affiliate marketing:
          links on this page go to Amazon, and we may earn a commission at no extra cost to you.
          Prices and availability change on Amazon, so we never display invented prices or ratings here.
        </div>
      </div>
    </>
  );
}
