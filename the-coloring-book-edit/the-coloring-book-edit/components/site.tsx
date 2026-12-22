'use client';
import Link from 'next/link';
import Image from 'next/image';
import { safeExternalUrl } from '@/lib/safe';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Book, Article, Category, hiddenCategorySlugs, animationsEnabled } from '@/lib/types';
import { DISCLOSURE } from '@/lib/seed';
import { track, useDB } from '@/lib/store';
import { visibleMenu } from '@/lib/menus';
import { displayArticleCategory } from '@/lib/article-category';
import { formatDisplayDate } from '@/lib/blog';
import { SubscribeForm } from '@/components/subscribe-form';

export const MOTIFS: Record<string, string> = {
  'adult-coloring-books': '🌿', 'floral-coloring-books': '🌸',
  'mandala-coloring-books': '🌀', 'kids-coloring-books': '🎈', 'animal-coloring-books': '🦊',
};

export function TrackPage({ label }: { label: string }) {
  useEffect(() => { track('pageview', label); }, [label]);
  return null;
}

export function Header() {
  const [open, setOpen] = useState(false);
  const [dropOpen, setDropOpen] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [db] = useDB();
  const pathname = usePathname();
  // Audit 2026-12-15: the dropdown stayed open over the new page after
  // navigation. Close menu state on every route change.
  useEffect(() => { setOpen(false); setDropOpen(null); }, [pathname]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <>
      {db.maintenance && <div className="maintenance">{db.settings.maintenanceMessage}</div>}
      <header className={'site-header' + (scrolled ? ' scrolled' : '')}>
        <div className="header-in">
          <Link className="logo" href="/" aria-label="The Coloring Book Edit — coloring books for adults and kids" title="The Coloring Book Edit — coloring books for adults and kids" onClick={() => setOpen(false)}>The Coloring Book <em>Edit</em></Link>
          <button className="burger" aria-label="Open menu" onClick={() => setOpen(!open)}>☰</button>
          <nav className={'main-nav' + (open ? ' open' : '')} aria-label="Coloring books, reviews, capybara gifts, free coloring game and blog">
            {visibleMenu(db.settings, 'headerMenu').map((item) => {
              // Category dropdown entries follow the live DB categories:
              // a deleted/hidden category vanishes from the header too.
              const visibleCatSlugs = new Set(db.categories
                .filter((c) => !hiddenCategorySlugs(db.settings).includes(c.slug)).map((c) => c.slug));
              const kids = (item.children || []).filter((c) => {
                if (c.hidden || !c.label.trim() || !c.href.trim()) return false;
                const catMatch = c.href.match(/^\/category\/([^/]+)$/);
                return !catMatch || visibleCatSlugs.has(catMatch[1]);
              });
              if (!kids.length) {
                // External menu items (e.g. T-Shirts -> the owner's shop)
                // open the external site; internal ones use client routing.
                return /^https?:\/\//.test(item.href)
                  ? <a key={item.id} href={item.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>{item.label}</a>
                  : <Link key={item.id} href={item.href} onClick={() => setOpen(false)}>{item.label}</Link>;
              }
              const expanded = dropOpen === item.id;
              return (
                <span key={item.id} className={'nav-drop' + (expanded ? ' open' : '')}
                  onMouseEnter={() => setDropOpen(item.id)}
                  onMouseLeave={() => setDropOpen(null)}>
                  <button type="button" className="nav-drop-btn" aria-expanded={expanded}
                    onClick={() => setDropOpen(expanded ? null : item.id)}>
                    {item.label} <span aria-hidden="true">▾</span>
                  </button>
                  <span className="nav-drop-menu">
                    {kids.map((c) => (
                      <Link key={c.id} href={c.href} onClick={() => { setOpen(false); setDropOpen(null); }}>{c.label}</Link>
                    ))}
                  </span>
                </span>
              );
            })}
          </nav>
          <form className={'search-form' + (open ? ' open' : '')} action="/search" role="search">
            <input name="q" type="search" placeholder="Search books & gifts…" aria-label="Search coloring books, capybara gifts, reviews and guides" />
            <button type="submit" aria-label="Search">Search</button>
          </form>
        </div>
      </header>
    </>
  );
}

export function Footer({ licenseEnabled = false }: { licenseEnabled?: boolean }) {
  const [db] = useDB();
  // Commercial License link (2026-12-19): seeded from the server
  // layout prop, then re-checked against the public settings
  // endpoint so toggling the feature in Admin shows up at once.
  const [licenseOn, setLicenseOn] = useState(licenseEnabled);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/license/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (!cancelled && data) setLicenseOn(Boolean(data.enabled)); })
      .catch(() => { /* keep the server-seeded value */ });
    return () => { cancelled = true; };
  }, []);
  const moreName = db.settings.moreWebsiteName ?? 'Team IT Center';
  const moreUrl = db.settings.moreWebsiteUrl ?? 'https://teamitcenter.com';
  const moreDesc = db.settings.moreWebsiteDescription ?? 'Our training center for computer, design & digital skills.';
  // Sir 2026-12-13: the T-Shirts option moved from the header into this
  // footer block, below Team IT Center (admin-editable, clear URL to hide).
  // Sir 2026-12-20: the shop's footer label is "Wildway Prints", not
  // the legacy "T-Shirts" still stored in older settings rows — map
  // that one legacy value so the rename shows without a DB edit.
  const more2NameRaw = db.settings.moreWebsite2Name ?? 'Wildway Prints';
  const more2Name = more2NameRaw === 'T-Shirts' ? 'Wildway Prints' : more2NameRaw;
  const more2Url = db.settings.moreWebsite2Url ?? 'https://wildwayprints.com/';
  const more2Desc = db.settings.moreWebsite2Description ?? 'Our T-shirt shop — floral and cozy tees on WildWay Prints.';
  // Sir 2026-12-19: FindFreelancer joins the footer "Our More Websites"
  // block as entry #3 (admin-editable, clear URL to hide).
  const more3Name = db.settings.moreWebsite3Name ?? 'FindFreelancer';
  const more3Url = db.settings.moreWebsite3Url ?? 'https://findfreelancer.vercel.app';
  const more3Desc = db.settings.moreWebsite3Description ?? 'Our guide to hiring trusted freelancers — compare services, costs and reviews.';
  return (
    <footer>
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <h3>The Coloring Book Edit</h3>
            <p>{db.appearance.footerText}</p>
            <p style={{ marginTop: 8 }}>Adult, floral, mandala, animal and kids coloring books — plus honest reviews, comparisons, a free coloring game and cozy capybara gifts.</p>
            <p style={{ marginTop: 12 }}><strong>{DISCLOSURE}</strong></p>
            <p style={{ marginTop: 6 }}>We do Amazon affiliate marketing. Links to books and capybara gifts go to Amazon; we may earn a commission at no extra cost to you. <Link href="/affiliate-disclosure">Affiliate Disclosure</Link></p>
          </div>
          <div>
            <h3>Explore Coloring Books &amp; Gifts</h3>
            {visibleMenu(db.settings, 'footerExploreMenu').map((item) => (
              <Link key={item.id} href={item.href}>{item.label}</Link>
            ))}
            {licenseOn && <Link href="/license" data-testid="footer-license-link">Commercial License</Link>}
          </div>
          <div>
            <h3>Coloring Book Categories</h3>
            {db.categories.filter((c) => !hiddenCategorySlugs(db.settings).includes(c.slug)).slice(0, 6).map((c) => (
              <Link key={c.id} href={`/category/${c.slug}`}>{c.name}</Link>
            ))}
          </div>
          <div>
            <h3>Trust, Legal &amp; Social</h3>
            {visibleMenu(db.settings, 'footerTrustMenu').map((item) => (
              <Link key={item.id} href={item.href}>{item.label}</Link>
            ))}
            {/* Social fallbacks (QA 2026-12-14): the settings segment can
                deliver empty strings for pinterestUrl/instagramUrl, which
                hid both footer links. Fall back to the owner's known
                profiles whenever the setting is empty or missing; entering
                a different URL in Admin still overrides the fallback. */}
            <a href={safeExternalUrl(db.settings.pinterestUrl || 'https://www.pinterest.com/FocusReads/')} target="_blank" rel="noopener noreferrer">Pinterest</a>
            <a href={safeExternalUrl(db.settings.instagramUrl || 'https://www.instagram.com/capy_barawow/')} target="_blank" rel="noopener noreferrer">Instagram</a>
            {db.settings.facebookUrl && <a href={safeExternalUrl(db.settings.facebookUrl)} target="_blank" rel="noopener noreferrer">Facebook</a>}
          </div>
          {/* Email list (2026-12-19): compact signup in the footer so
              every page offers the free printable pack. */}
          <SubscribeForm source="footer" variant="compact" />
          {((moreName && moreUrl) || (more2Name && more2Url) || (more3Name && more3Url)) && (
            <div>
              <h3>Our More Websites</h3>
              {moreName && moreUrl && (<>
                <a href={safeExternalUrl(moreUrl)} target="_blank" rel="noopener noreferrer">{moreName}</a>
                {moreDesc && <p>{moreDesc}</p>}
              </>)}
              {more2Name && more2Url && (<>
                <a href={safeExternalUrl(more2Url)} target="_blank" rel="noopener noreferrer">{more2Name}</a>
                {more2Desc && <p>{more2Desc}</p>}
              </>)}
              {more3Name && more3Url && (<>
                <a href={safeExternalUrl(more3Url)} target="_blank" rel="noopener noreferrer">{more3Name}</a>
                {more3Desc && <p>{more3Desc}</p>}
              </>)}
            </div>
          )}
        </div>
        <p className="copyright">© {new Date().getFullYear()} The Coloring Book Edit. All rights reserved. Amazon and the Amazon logo are trademarks of Amazon.com, Inc. or its affiliates. This site is not endorsed by Amazon.</p>
      </div>
    </footer>
  );
}

// Public artwork is proxified to /api/img/... (lib/data.ts). Route those
// through next/image so Vercel serves resized WebP variants instead of the
// full-size originals (~110 KB each). Any other src shape (data:, external)
// keeps the plain <img> so an unusual stored value can never break a card.
// The /api/img route itself is unchanged and keeps serving direct requests
// (admin previews, og images).
export function CardImage({ src, alt, width, height, sizes, eager }: {
  src: string; alt: string; width: number; height: number; sizes: string; eager?: boolean;
}) {
  const style = { width: '100%', height: '100%', objectFit: 'contain' as const };
  // Image failure isolation (2026-12-13): one broken image must never
  // break its card. On load error the broken <img> is replaced by the
  // same cream placeholder treatment used for missing artwork, at the
  // same box size (containers carry the aspect ratio), so card text,
  // links and layout stay exactly as they were. The failed state is
  // keyed to the src so a later artwork fix renders again.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  // Improvement 05 mobile correction (2026-12-13): a transient image-route
  // failure (e.g. a slow database moment on mobile) must not permanently
  // swap a real cover for the placeholder. First failure retries once via
  // a plain <img> of the same resource; only a second failure falls back.
  const [retriedSrc, setRetriedSrc] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  if (retriedSrc === src && failedSrc !== src) {
    // Plain-<img> retries of the same resource (cache-busted on the last
    // attempt): transient 503s from the image route clear within a
    // second or two (Improvement 05, 2026-12-13).
    const retrySrc = retryCount >= 2 ? `${src}${src.includes('?') ? '&' : '?'}retry=2` : src;
    return <img key={retryCount} src={retrySrc} alt={alt} loading={eager ? 'eager' : 'lazy'} style={style}
      onError={() => { if (retryCount >= 2) setFailedSrc(src); else setTimeout(() => setRetryCount(retryCount + 1), 1200); }} />;
  }
  if (failedSrc === src) {
    return (
      <span role="img" aria-label={alt} style={{
        display: 'flex', width: '100%', height: '100%', aspectRatio: `${width} / ${height}`,
        alignItems: 'center', justifyContent: 'center',
        background: 'linear-gradient(150deg,#F6F1E4,#E9DFC8)', color: 'var(--forest)', fontSize: 40,
      }}>🎨</span>
    );
  }
  const onError = () => setRetriedSrc(src);
  if (src.startsWith('/api/img/') || src.startsWith('/images/') || src.startsWith('/media/')) {
    return <Image src={src} alt={alt} width={width} height={height} sizes={sizes} style={style} onError={onError}
      {...(eager ? { loading: 'eager' as const } : {})} />;
  }
  return <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} style={style} onError={onError} />;
}

export function BookCover({ book, motif, eager }: { book: Book; motif?: string; eager?: boolean }) {
  if (book.coverUrl) return <div className="cover" style={{ padding: 0 }}><CardImage src={book.coverUrl} alt={`Cover of ${book.title}`} width={600} height={680} sizes="(max-width: 640px) 92vw, (max-width: 900px) 50vw, 380px" eager={eager} /></div>;
  return (
    <div className="cover" role="img" aria-label={`Cover artwork for ${book.title}`}>
      <span className="motif" aria-hidden="true">{motif || MOTIFS[book.categorySlug] || '🎨'}</span>
      <span className="ct">{book.title}</span>
    </div>
  );
}

/**
 * Every outbound Amazon link on the site goes through this component
 * so the click is recorded (2026-12-14 fix: Capybara product cards
 * used a plain anchor with no tracking, so their Amazon clicks
 * never reached the admin count while Amazon counted them).
 */
export function TrackedAmazonLink({ href, label, className = 'btn gold', children }: {
  href: string; label: string; className?: string; children: React.ReactNode;
}) {
  return (
    <a className={className} href={safeExternalUrl(href)} target="_blank" rel="nofollow sponsored noopener noreferrer"
      onClick={() => track('amazon_click', label)}>{children}</a>
  );
}

export function AmazonButton({ book, label = 'View on Amazon' }: { book: Book; label?: string }) {
  if (!book.affiliateLink) {
    return <span className="btn disabled" aria-disabled="true" title="The owner has not added a legitimate Amazon Special Link for this book yet">{label} — link coming soon</span>;
  }
  return <TrackedAmazonLink href={book.affiliateLink} label={book.title}>{label}</TrackedAmazonLink>;
}

export function BookCard({ book, categoryName }: { book: Book; categoryName?: string }) {
  return (
    <article className="card">
      <BookCover book={book} />
      <div className="card-body">
        <span className="tag">{categoryName || (book.categorySlug ? book.categorySlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Coloring Books')}</span>
        <h3><Link className="card-title-link" href={`/books/${book.slug}`}>{book.title}</Link></h3>
        <p className="author">by {book.author}</p>
        <p className="desc">{book.description}</p>
        {book.editorialRating && <p className="meta">Our editorial rating: {book.editorialRating} (our own assessment, not a customer rating)</p>}
        <div className="card-actions">
          <Link className="btn ghost small card-stretch" href={`/books/${book.slug}`}>Read Full Review</Link>
          <AmazonButton book={book} />
        </div>
      </div>
    </article>
  );
}

export function ArticleCard({ article }: { article: Article }) {
  const href = article.kind === 'review' ? `/reviews/${article.slug}` : `/articles/${article.slug}`;
  return (
    <article className="card">
      {article.featuredImage
        ? <div className="article-img"><CardImage src={article.featuredImage} alt={article.title} width={800} height={600} sizes="(max-width: 640px) 92vw, (max-width: 900px) 50vw, 400px" /></div>
        : <div className="article-img" role="img" aria-label={`Illustration for ${article.title}`}>🎨</div>}
      <div className="card-body">
        <span className="tag">{displayArticleCategory(article.category)}</span>
        <h3><Link className="card-title-link" href={href}>{article.title}</Link></h3>
        <p className="meta">{formatDisplayDate(article.date)} · {article.author}</p>
        <p className="desc">{article.excerpt}</p>
        <div className="card-actions"><Link className="btn ghost small card-stretch" href={href}>{article.kind === 'review' ? 'Read Review' : 'Read Article'}</Link></div>
      </div>
    </article>
  );
}

export function CategoryCard({ category }: { category: Category }) {
  return (
    <article className="card cat-card">
      <span className="motif" aria-hidden="true">{MOTIFS[category.slug] || '🎨'}</span>
      <h3><Link className="card-title-link" href={`/category/${category.slug}`}>{category.name}</Link></h3>
      <p className="desc">{category.description}</p>
      <Link className="btn ghost small card-stretch" href={`/category/${category.slug}`}>Explore</Link>
    </article>
  );
}

export function ShareRow({ title, pinTitle, pinDescription, pinImage }: { title: string; pinTitle?: string; pinDescription?: string; pinImage?: string }) {
  const [copied, setCopied] = useState('');
  const share = async (kind: string) => {
    const url = window.location.href;
    if (kind === 'pinterest') {
      const media = pinImage ? (/^https?:\/\//i.test(pinImage) ? pinImage : `${window.location.origin}${pinImage}`) : '';
      const u = `https://www.pinterest.com/pin/create/button/?url=${encodeURIComponent(url)}&description=${encodeURIComponent(pinDescription || title)}${media ? `&media=${encodeURIComponent(media)}` : ''}`;
      window.open(u, '_blank', 'noopener,noreferrer,width=750,height=700');
      return;
    }
    if (kind === 'copy') {
      await navigator.clipboard.writeText(`${pinTitle || title}\n${pinDescription || ''}\n${url}`);
      setCopied('Pin title, description and link copied — paste them into Pinterest when you create your pin.');
      return;
    }
    if (navigator.share) { try { await navigator.share({ title, url }); } catch { /* user cancelled */ } }
  };
  return (
    <div>
      <div className="share-row">
        <button className="btn small" onClick={() => share('pinterest')}>📌 Save to Pinterest</button>
        <button className="btn ghost small" onClick={() => share('copy')}>Copy Pin Title &amp; Description</button>
        <button className="btn ghost small" onClick={() => share('share')}>Share</button>
      </div>
      {copied && <p className="notice" role="status">{copied}</p>}
    </div>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <Link href="/">Home</Link>
      {items.map((i) => (
        <span key={i.label}> {'›'} {i.href ? <Link href={i.href}>{i.label}</Link> : <span aria-current="page">{i.label}</span>}</span>
      ))}
    </nav>
  );
}

/* Single content renderer (supports safe internal links) lives in lib/content. */
export { renderContent } from '@/lib/content';

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="empty-state">
      <span className="motif" aria-hidden="true">🌿</span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

/** Tasteful, premium motion (sir's request): soft fade/slide-in as sections
 *  and cards enter the viewport. CSS does the animation; this only adds
 *  .reveal/.in classes via IntersectionObserver (no library, no layout
 *  shift — transforms/opacity only). Admin → Website Appearance →
 *  Animations can switch it fully off; prefers-reduced-motion also wins. */
const REVEAL_SELECTOR = '.section-head, .card, .empty-state, .hoodie-audience-card, .cta-box, .services-how, .pros-cons > div, .detail-grid > *';
export function SiteAnimations() {
  const [db] = useDB();
  const enabled = animationsEnabled(db.appearance);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('anim-on', enabled);
    root.classList.toggle('anim-off', !enabled);
    if (!enabled || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.querySelectorAll('.reveal').forEach((el) => el.classList.remove('reveal', 'in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    const scan = () => {
      document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((el) => {
        if (el.dataset.reveal) return;
        el.dataset.reveal = '1';
        const siblings = el.parentElement ? Array.from(el.parentElement.children).indexOf(el) : 0;
        el.style.transitionDelay = `${Math.min(siblings % 5, 4) * 70}ms`;
        el.classList.add('reveal');
        // Already on screen: show at once (no flash of hidden content).
        if (el.getBoundingClientRect().top < window.innerHeight * 0.92) el.classList.add('in');
        else { io.observe(el); window.setTimeout(() => el.classList.add('in'), 1600); }
      });
    };
    scan();
    // Content arrives async from Supabase — watch for new cards/sections.
    let queued = false;
    const mo = new MutationObserver(() => {
      if (queued) return; queued = true;
      requestAnimationFrame(() => { queued = false; scan(); });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [enabled]);
  return null;
}
