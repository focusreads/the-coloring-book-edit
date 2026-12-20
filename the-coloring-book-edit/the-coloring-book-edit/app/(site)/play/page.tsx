import type { Metadata } from 'next';
import { fetchPublicContent } from '@/lib/data';
import { fetchLicenseSettings } from '@/lib/license-settings.server';
import { Breadcrumbs, TrackPage } from '@/components/site';
import ColoringGame from '@/components/coloring-game';
import { DEFAULT_GAME_SETTINGS, publicGameView } from '@/lib/coloring-game/game';
import { clampDescription, clampTitle } from '@/lib/seo';

// Kids coloring game (sir approved 2026-12-18; Admin panel added
// 2026-12-18 — Admin → Coloring Game controls pictures, categories,
// parent-shelf links, SEO text and the on/off switch). Free,
// original line art, no accounts, no personal data collection, no
// ads in the play area. Commerce for parents sits behind a parent
// gate inside the game. If the database is unavailable the bundled
// starter set serves instead — this page never renders blank.
export const revalidate = 300;

const OG_IMAGE = 'https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/play-og.png'; // Supabase Storage (site rule: storage holds images)

async function gameData() {
  try {
    const db = await fetchPublicContent();
    const view = publicGameView(db.gamePages, db.gameCategories, db.gameParentLinks);
    const bookTitles: Record<string, string> = {};
    for (const b of db.books) if (b.status === 'published' && !b.demo) bookTitles[b.slug] = b.title;
    return { ...view, settings: db.gameSettings, bookTitles };
  } catch {
    return null; // fetchPublicContent guards its own fallbacks; belt-and-braces
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const data = await gameData();
  const settings = data?.settings || DEFAULT_GAME_SETTINGS;
  const count = data?.pages.length || 40;
  return {
    title: clampTitle(settings.seoTitle),
    description: clampDescription(settings.seoDescription),
    keywords: settings.seoKeywords.split(',').map((k) => k.trim()).filter(Boolean),
    alternates: { canonical: '/play' },
    openGraph: {
      title: `${clampTitle(settings.pageTitle)} | The Coloring Book Edit`,
      description: clampDescription(`Free tap-to-color game for kids: capybaras, animals, flowers and more. ${count} original pages, save your finished picture.`),
      url: '/play', type: 'website',
      images: [{ url: OG_IMAGE, alt: 'Kids coloring game — capybara coloring page' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${clampTitle(settings.pageTitle)} | The Coloring Book Edit`,
      description: 'Free tap-to-color game for kids: capybaras, animals, flowers and more.',
      images: [OG_IMAGE],
    },
  };
}

export default async function PlayPage() {
  const [data, license] = await Promise.all([gameData(), fetchLicenseSettings()]);
  const settings = data?.settings || DEFAULT_GAME_SETTINGS;
  const pages = data?.pages || [];
  const categories = data?.categories || [];
  const parentLinks = data?.parentLinks || [];
  const bookTitles = data?.bookTitles || {};

  return (
    <div className="wrap">
      <TrackPage label="Coloring Game" />
      <Breadcrumbs items={[{ label: settings.pageTitle }]} />
      <section className="section" style={{ paddingTop: 24 }}>
        <div className="section-head">
          <p className="eyebrow">Free Kids Coloring Game</p>
          <h1>{settings.pageHeading}</h1>
          <p>{settings.pageIntro.replace('{count}', String(pages.length))}</p>
        </div>
        {!settings.enabled ? (
          <div className="narrow" style={{ textAlign: 'center', padding: '32px 0' }}>
            <h2>New pictures are on the way</h2>
            <p>Our coloring game is taking a short break while we add fresh pictures. Please come back soon — and meanwhile, explore our <a href="/category/kids-coloring-books">kids coloring books</a>.</p>
          </div>
        ) : pages.length ? (
          <ColoringGame pages={pages} categories={categories} parentLinks={parentLinks} settings={settings} bookTitles={bookTitles} licenseEnabled={license.enabled} />
        ) : (
          <div className="narrow" style={{ textAlign: 'center', padding: '32px 0' }}>
            <h2>New pictures coming soon</h2>
            <p>We are preparing fresh coloring pages. Please check back shortly.</p>
          </div>
        )}
        <div className="narrow" style={{ marginTop: 48 }}>
          <h2>Try Color Twin</h2>
          <p>
            Want a sheet you can print? <a href="/play/color-twin">Color Twin</a> puts two
            copies of one picture on a single US Letter page — a black-and-white panel to
            keep and a twin panel to color online or with one-tap Generate colors — then
            downloads as a print-ready JPG.
          </p>
          <h2>How to play</h2>
          <p>
            Pick a picture, choose a color, then tap any part of the picture to fill it.
            Use Paint-drag to color many parts at once, Undo to fix a tap, Reset colors to
            start the picture over (tap it twice so little fingers cannot clear by accident),
            and Surprise colors when you want a happy surprise. Tap Download at any time to
            save your picture as an image you can keep or print — even before you finish. Pictures marked “Numbers” teach color matching:
            find the number on each part and tap the same number color. Finish a picture to
            earn stars and a sticker — stickers unlock bonus colors, and every finished
            picture is saved in My Gallery on your device.
          </p>
          <h2>Safe for kids</h2>
          <p>
            This game collects no personal information from children: no accounts, no chat,
            no photos, no location, and no ads inside the play area. Anything meant for
            grown-ups sits behind the parent gate. Stars, stickers and saved pictures stay
            on your device.
          </p>
        </div>
      </section>
    </div>
  );
}
