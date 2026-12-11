import Link from 'next/link';
import { DISCLOSURE } from '@/lib/seed';
import { hiddenCategorySlugs } from '@/lib/types';

/**
 * Homepage "What You'll Find Here" services section (sir's request
 * 2026-12-12): beautifully explains what customers can get from the
 * website, with every card landing on its matching real section.
 *
 * Admin control (Admin → Settings, stored in the existing site_settings
 * 'settings' JSON — no SQL): homeServicesVisible ('off' hides the whole
 * section; empty/'on' shows it), homeServicesEyebrow / Heading / Intro /
 * Note (empty = defaults below), and homeServicesHiddenCards (comma
 * separated card keys to hide: books, reviews, tshirts, hoodies,
 * supplies, mugs, capybara, blog).
 */
interface ServiceCard {
  key: string;
  motif: string;
  title: string;
  text: string;
  href: string;
  cta: string;
  chips?: { label: string; href: string; categorySlug?: string }[];
}

const CARDS: ServiceCard[] = [
  {
    key: 'books', motif: '📚', title: 'Coloring Books',
    text: 'Beautiful books chosen one at a time for grown-up coloring time — and gentle favorites for kids, too.',
    href: '/category/adult-coloring-books', cta: 'Explore coloring books',
    chips: [
      { label: 'Adult', href: '/category/adult-coloring-books', categorySlug: 'adult-coloring-books' },
      { label: 'Floral', href: '/category/floral-coloring-books', categorySlug: 'floral-coloring-books' },
      { label: 'Cozy', href: '/category/cozy-coloring-books', categorySlug: 'cozy-coloring-books' },
      { label: 'Mandala', href: '/category/mandala-coloring-books', categorySlug: 'mandala-coloring-books' },
      { label: 'Kids', href: '/category/kids-coloring-books', categorySlug: 'kids-coloring-books' },
      { label: 'Animal', href: '/category/animal-coloring-books', categorySlug: 'animal-coloring-books' },
    ],
  },
  {
    key: 'reviews', motif: '🌿', title: 'Honest Reviews & Comparisons',
    text: 'Original editorial notes on what each pick is really like — who it suits, and how favorites compare. No copied reviews, no invented ratings.',
    href: '/reviews', cta: 'Read book reviews',
    chips: [
      { label: 'Comparisons', href: '/comparisons' },
      { label: 'Collections', href: '/collections' },
    ],
  },
  {
    key: 'tshirts', motif: '👕', title: 'T-Shirts',
    text: 'Soft, nature-inspired tees for garden, book and cat lovers — separate shelves for women and men.',
    href: '/t-shirts', cta: 'Browse T-shirts',
    chips: [
      { label: 'Women', href: '/t-shirts/women' },
      { label: 'Men', href: '/t-shirts/men' },
    ],
  },
  {
    key: 'hoodies', motif: '🧥', title: 'Cozy Hoodies',
    text: 'Warm floral and cozy hoodies for slow evenings, reading corners and coloring sessions.',
    href: '/hoodies', cta: 'Browse hoodies',
    chips: [
      { label: 'Women', href: '/hoodies/women' },
      { label: 'Men', href: '/hoodies/men' },
    ],
  },
  {
    key: 'supplies', motif: '🎨', title: 'Coloring Supplies & Tote Bags',
    text: 'The tools that make coloring a pleasure — pencils, markers and gel pens — plus tote bags to carry it all.',
    href: '/coloring-supplies', cta: 'Browse supplies',
    chips: [
      { label: 'Tote Bags', href: '/coloring-supplies/tote-bags' },
      { label: 'Colored Pencils', href: '/coloring-supplies/colored-pencils' },
      { label: 'Markers', href: '/coloring-supplies/markers' },
      { label: 'Gel Pens', href: '/coloring-supplies/gel-pens' },
    ],
  },
  {
    key: 'mugs', motif: '☕', title: 'Cozy Mugs',
    text: 'A warm drink beside your coloring book — mugs picked for quiet mornings and cozy desks.',
    href: '/coloring-supplies/mugs', cta: 'Browse cozy mugs',
  },
  {
    key: 'capybara', motif: '🦫', title: 'Capybara Corner',
    text: 'Our calm little corner for capybara lovers — cozy capybara finds gathered in one happy place.',
    href: '/capybara', cta: 'Visit Capybara Corner',
  },
  {
    key: 'blog', motif: '✒️', title: 'Blog Guides',
    text: 'Friendly guides on choosing books, pencils vs. markers, and coloring better — written to help, not just to sell.',
    href: '/blog', cta: 'Read the blog',
  },
];

const DEFAULT_NOTE =
  'We do Amazon affiliate marketing. We curate the picks and write the guides here; when you find something you love, you check the current price and availability and buy it on Amazon through our link.';

export function HomeServices({ settings }: { settings: Record<string, string> }) {
  if ((settings.homeServicesVisible || 'on').trim().toLowerCase() === 'off') return null;
  const hiddenCards = (settings.homeServicesHiddenCards || '')
    .split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const hiddenCats = hiddenCategorySlugs(settings);
  const cards = CARDS.filter((c) => !hiddenCards.includes(c.key));
  if (!cards.length) return null;

  const eyebrow = settings.homeServicesEyebrow?.trim() || 'Welcome to The Coloring Book Edit';
  const heading = settings.homeServicesHeading?.trim() || "What You'll Find Here";
  const intro = settings.homeServicesIntro?.trim()
    || 'One cozy place for coloring lovers: beautiful books, honest guidance, and the cozy things that make coloring time complete.';
  const note = settings.homeServicesNote?.trim() || DEFAULT_NOTE;

  return (
    <section className="section services" aria-label={heading}>
      <div className="wrap">
        <div className="section-head">
          <p className="eyebrow">{eyebrow}</p>
          <h2>{heading}</h2>
          <p>{intro}</p>
        </div>

        <div className="services-grid">
          {cards.map((c) => {
            const chips = (c.chips || []).filter(
              (ch) => !ch.categorySlug || !hiddenCats.includes(ch.categorySlug));
            return (
              <article className="card service-card" key={c.key}>
                <span className="service-motif" aria-hidden="true">{c.motif}</span>
                <h3><Link href={c.href}>{c.title}</Link></h3>
                <p className="desc">{c.text}</p>
                {chips.length > 0 && (
                  <div className="service-chips">
                    {chips.map((ch) => (
                      <Link className="tag" key={ch.href} href={ch.href}>{ch.label}</Link>
                    ))}
                  </div>
                )}
                <Link className="service-cta card-stretch" href={c.href}>{c.cta} <span aria-hidden="true">→</span></Link>
              </article>
            );
          })}
        </div>

        <div className="services-how">
          <ol className="services-steps">
            <li><span className="step-num" aria-hidden="true">1</span>
              <div><strong>Browse our curated picks</strong>
              <p>Every book and cozy find is chosen one at a time and placed in the shelf where it belongs.</p></div></li>
            <li><span className="step-num" aria-hidden="true">2</span>
              <div><strong>Read honest notes &amp; guides</strong>
              <p>Original reviews and helpful articles, so you can choose with confidence — no fake ratings or prices.</p></div></li>
            <li><span className="step-num" aria-hidden="true">3</span>
              <div><strong>Check it on Amazon</strong>
              <p>See the current price and availability on Amazon and buy there, safely, whenever you are ready.</p></div></li>
          </ol>
          <p className="services-note">{note} <strong>{DISCLOSURE}</strong></p>
        </div>
      </div>
    </section>
  );
}
