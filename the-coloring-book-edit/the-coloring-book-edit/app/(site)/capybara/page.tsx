import type { Metadata } from 'next';
import { safeExternalUrl } from '@/lib/safe';
import Link from 'next/link';
import { fetchPublicContent } from '@/lib/data';
import { DISCLOSURE } from '@/lib/seed';
import { ArticleCard, BookCard, Breadcrumbs, Newsletter, TrackPage } from '@/components/site';
import { CAPYBARA_SUPPLIES_CATEGORIES, supplyCategoryLabel, supplyCtaLabel } from '@/lib/supplies';
import { audienceLabel } from '@/lib/types';

export const revalidate = 60; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)
export const metadata: Metadata = {
  title: 'Capybara Corner — Cozy Capybara Coloring Books, T-Shirts, Hoodies, Gel Pens, Mugs & Gifts',
  description: 'Our cozy capybara collection: capybara coloring books, cute capybara T-shirts and hoodies for women and men, tote bags, gel pens and coloring supplies, mugs and calm gift ideas for capybara lovers.',
  keywords: ['capybara', 'capybara coloring book', 'cute capybara', 'capybara shirt', 'capybara hoodie', 'capybara gel pens', 'capybara supplies', 'capybara mug', 'capybara gifts', 'cozy animal coloring books'],
  alternates: { canonical: '/capybara' },
  openGraph: {
    title: 'Capybara Corner | The Coloring Book Edit',
    description: 'Cozy capybara coloring books, T-shirts, hoodies, tote bags, gel pens, coloring supplies and mugs — curated calm for capybara lovers.',
    url: '/capybara', type: 'website',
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
        ? <div className="article-img"><img src={pick.imageUrl} alt={pick.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></div>
        : <div className="article-img capy-pick-art" role="img" aria-label={`Artwork for ${pick.title}`}>🦫</div>}
      <div className="card-body">
        <span className="tag">{pick.tag}</span>
        <h3>{pick.title}</h3>
        <p className="desc">{pick.description}</p>
        <div className="card-actions">
          <a className="btn gold" href={safeExternalUrl(pick.affiliateLink)} target="_blank" rel="nofollow sponsored noopener noreferrer">{pick.cta}</a>
        </div>
        <p className="meta">{DISCLOSURE}</p>
      </div>
    </article>
  );
}

const hasCapybara = (...fields: (string | undefined)[]) =>
  fields.some((f) => (f || '').toLowerCase().includes('capybara'));

export default async function CapybaraPage() {
  const db = await fetchPublicContent({ products: true });
  const { settings } = db;

  // Real, published capybara items only — added in admin, they appear here
  // automatically when the title/description/keywords mention capybara.
  const books = db.books.filter((b) => b.status === 'published' && !b.demo
    && hasCapybara(b.title, b.description, b.seoTitle, b.metaDescription, b.slug));
  const apparel = (items: typeof db.tshirts, noun: string): Pick[] => items
    .filter((x) => x.status === 'published' && x.affiliateLink
      && hasCapybara(x.title, x.description, x.searchKeywords))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
    .map((x) => ({
      id: x.id, title: x.title, description: x.description, imageUrl: x.imageUrl,
      affiliateLink: x.affiliateLink,
      tag: `${noun} · ${audienceLabel(x.audience)}`,
      cta: `Check This ${noun} on Amazon`,
    }));
  const tshirts = apparel(db.tshirts, 'T-Shirt');
  const hoodies = apparel(db.hoodies, 'Hoodie');
  const supplyPicks = (categories: string[], tag: string | ((category: string) => string), cta: string | ((category: string) => string)): Pick[] => db.supplies
    .filter((x) => x.status === 'published' && x.affiliateLink && categories.includes(x.category)
      && hasCapybara(x.title, x.description, x.searchKeywords))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
    .map((x) => ({
      id: x.id, title: x.title, description: x.description, imageUrl: x.imageUrl,
      affiliateLink: x.affiliateLink,
      tag: typeof tag === 'function' ? tag(x.category) : tag,
      cta: typeof cta === 'function' ? cta(x.category) : cta,
    }));
  const bags = supplyPicks(['tote-bags'], 'Tote Bags', 'Check This Bag on Amazon');
  const mugs = supplyPicks(['mugs'], 'Mugs', 'Check This Mug on Amazon');
  const plush = supplyPicks(['plush-gifts'], 'Plush & Cozy Gifts', 'Check This Plush on Amazon');
  // Gel pens, colored pencils, markers — and any future supply category
  // (see CAPYBARA_SUPPLIES_CATEGORIES) — surface here automatically
  // when an admin supplies item mentions capybara.
  const supplies = supplyPicks(
    CAPYBARA_SUPPLIES_CATEGORIES.map((c) => c.slug),
    (category) => supplyCategoryLabel(category),
    (category) => supplyCtaLabel(category),
  );
  const articles = db.articles.filter((a) => a.status === 'published'
    && hasCapybara(a.title, a.excerpt, a.focusKeyword, a.slug));
  const totalPicks = books.length + tshirts.length + hoodies.length + bags.length + mugs.length + plush.length + supplies.length;
  const suppliesVisible = (settings.capybaraSuppliesVisible || 'on').trim().toLowerCase() !== 'off';
  const suppliesHeading = settings.capybaraSuppliesHeading || 'Capybara Gel Pens & Coloring Supplies';

  const heading = settings.capybaraHeading || 'Capybara Corner';
  const intro = settings.capybaraIntro
    || 'Slow down with the world’s calmest animal. Cozy capybara coloring books, cute T-shirts and hoodies, tote bags, gel pens and coloring supplies, and mugs for capybara lovers — curated one careful pick at a time.';
  const instagramUrl = settings.capybaraInstagramUrl || settings.instagramUrl || '';

  const shelves = [
    { href: '/category/animal-coloring-books', icon: '📚', title: 'Capybara Coloring Books', text: 'Cozy, bold-and-easy animal pages to color slowly.' },
    { href: '/t-shirts/women', icon: '👕', title: 'Women T-Shirts', text: 'Cute capybara and cozy animal designs for her.' },
    { href: '/t-shirts/men', icon: '👕', title: 'Men T-Shirts', text: 'Relaxed capybara and nature designs for him.' },
    { href: '/hoodies/women', icon: '🧥', title: 'Women Hoodies', text: 'Soft, cozy hoodies for slow evenings.' },
    { href: '/hoodies/men', icon: '🧥', title: 'Men Hoodies', text: 'Warm nature and animal hoodies for him.' },
    { href: '/coloring-supplies/tote-bags', icon: '👜', title: 'Tote Bags', text: 'Carry your coloring books in capybara style.' },
    { href: '/coloring-supplies/mugs', icon: '☕', title: 'Capybara Mugs', text: 'A warm drink beside your coloring book.' },
    { href: '/coloring-supplies/gel-pens', icon: '🖊️', title: 'Gel Pens & Supplies', text: 'Capybara gel pens and cozy coloring tools.' },
    { href: '/blog', icon: '🌿', title: 'From the Blog', text: 'Cozy coloring guides and gift ideas to read.' },
  ];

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
      <TrackPage label="Capybara Corner" />
      <section className="hero capy-hero">
        <div className="hero-in capy-hero-in">
          <div>
            <p className="eyebrow">The Coloring Book Edit · Cozy Animals</p>
            <h1>{heading}</h1>
            <p>{intro}</p>
            <div className="hero-actions">
              <Link className="btn" href="/category/animal-coloring-books">Browse Animal Coloring Books</Link>
              <Link className="btn ghost" href="/blog">Read Cozy Guides</Link>
            </div>
            <p className="meta" style={{ marginTop: 20 }}>{DISCLOSURE}</p>
          </div>
          <CapybaraArt />
        </div>
      </section>

      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Capybara Corner' }]} />

        <section className="section capy-section">
          <div className="section-head">
            <p className="eyebrow">Shop the calm</p>
            <h2>Everything Capybara, One Cozy Place</h2>
            <p>{totalPicks
              ? 'Real picks only — every item below is a genuine product with a legitimate Amazon link. No invented prices or ratings; check Amazon for current details.'
              : 'Our capybara shelves are being curated now. Start with the cozy sections below — new capybara picks will appear here automatically as we add them.'}</p>
          </div>
          <div className="grid cats capy-shelves">
            {shelves.map((s) => (
              <article className="card cat-card" key={s.href + s.title}>
                <span className="motif" aria-hidden="true">{s.icon}</span>
                <h3>{s.title}</h3>
                <p className="desc">{s.text}</p>
                <Link className="btn ghost small card-stretch" href={s.href}>Explore</Link>
              </article>
            ))}
          </div>
        </section>

        <section className="section capy-section">
          <div className="section-head">
            <p className="eyebrow">Color slowly</p>
            <h2>Capybara Coloring Books</h2>
          </div>
          {books.length ? (
            <div className="grid">
              {books.map((b) => <BookCard key={b.id} book={b} categoryName="Animal Coloring Books" />)}
            </div>
          ) : (
            <div className="empty-state">
              <span className="motif" aria-hidden="true">🦫</span>
              <h3>Being curated with care</h3>
              <p>Our first capybara coloring book is on its way. Meanwhile, browse our <Link href="/category/animal-coloring-books">animal coloring books</Link>.</p>
            </div>
          )}
        </section>

        {pickSection('Wear the calm', 'Capybara T-Shirts', tshirts, '/t-shirts', 'all T-shirts')}
        {pickSection('Cozy layers', 'Capybara Hoodies', hoodies, '/hoodies', 'all hoodies')}
        {pickSection('Carry the calm', 'Capybara Tote Bags', bags, '/coloring-supplies/tote-bags', 'all tote bags')}
        {pickSection('Sip the calm', 'Capybara Mugs', mugs, '/coloring-supplies/mugs', 'all cozy mugs')}
        {pickSection('Cuddle the calm', 'Capybara Plush & Cozy Gifts', plush, '/coloring-supplies/plush-gifts', 'all plush & cozy gifts')}
        {suppliesVisible && pickSection('Write & color calmly', suppliesHeading, supplies, '/coloring-supplies', 'all coloring supplies')}

        <section className="section capy-section">
          <div className="section-head">
            <p className="eyebrow">Read &amp; relax</p>
            <h2>Capybara Stories &amp; Guides</h2>
          </div>
          {articles.length ? (
            <div className="grid">{articles.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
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
      <Newsletter />
    </>
  );
}
