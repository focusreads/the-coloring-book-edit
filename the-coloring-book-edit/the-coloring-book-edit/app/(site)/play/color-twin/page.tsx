import type { Metadata } from 'next';
import Link from 'next/link';
import { fetchPublicContent } from '@/lib/data';
import { fetchLicenseSettings } from '@/lib/license-settings.server';
import { Breadcrumbs, TrackPage } from '@/components/site';
import ColorTwin from '@/components/color-twin';
import { DEFAULT_GAME_SETTINGS, publicGameView } from '@/lib/coloring-game/game';
import { clampDescription } from '@/lib/seo';

// Color Twin (sir's order 2026-12-19) — side-by-side coloring
// sheets on one US Letter page: a fixed black-and-white panel and
// an editable twin panel. Generate applies curated,
// subject-appropriate colors prepared and visually verified by
// hand (no AI artwork); every press brings a different variation.
// One button flips landscape/portrait; the sheet downloads as a
// print-ready JPG at 600 DPI. Owner control lives in Admin →
// Coloring Game → Color Twin (zero-SQL settings JSON). If the
// database is unavailable the bundled starter set serves instead —
// this page never renders blank.
export const revalidate = 300;

const OG_IMAGE = 'https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/play-og.png'; // Supabase Storage (site rule: storage holds images)

const TITLE = 'Color Twin — Side-by-Side Coloring Pages to Print & Color Online';
const DESCRIPTION = 'Color Twin puts two copies of one coloring page on a single US Letter sheet: a black-and-white panel to keep, and a twin panel to color online or with one-tap Generate colors. Download your finished sheet as a print-ready JPG, or print a blank sheet to color by hand. Free, no sign-up.';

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
  const count = data?.pages.length || 45;
  return {
    title: TITLE,
    description: clampDescription(DESCRIPTION),
    keywords: ['color twin', 'side by side coloring pages', 'printable coloring sheet', 'color online', 'free coloring pages for kids', 'US Letter coloring page'],
    alternates: { canonical: '/play/color-twin' },
    openGraph: {
      title: `${TITLE} | The Coloring Book Edit`,
      description: clampDescription(`Free side-by-side coloring sheets: ${count} original pictures, one-tap Generate colors, print-ready US Letter JPG download.`),
      url: '/play/color-twin', type: 'website',
      images: [{ url: OG_IMAGE, alt: 'Color Twin side-by-side coloring sheet' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${TITLE} | The Coloring Book Edit`,
      description: 'Free side-by-side coloring sheets to color online and print.',
      images: [OG_IMAGE],
    },
  };
}

export default async function ColorTwinPage() {
  const [data, license] = await Promise.all([gameData(), fetchLicenseSettings()]);
  const settings = data?.settings || DEFAULT_GAME_SETTINGS;
  const pages = data?.pages || [];
  const categories = data?.categories || [];
  const parentLinks = data?.parentLinks || [];
  const bookTitles = data?.bookTitles || {};

  return (
    <div className="wrap">
      <TrackPage label="Color Twin" />
      <Breadcrumbs items={[{ label: settings.pageTitle, href: '/play' }, { label: 'Color Twin' }]} />
      <section className="section" style={{ paddingTop: 24 }}>
        <div className="section-head">
          <p className="eyebrow">Free Kids Coloring Sheets</p>
          <h1>Color Twin</h1>
          <p>
            One US Letter sheet, two copies of the same picture. The left panel stays
            black and white; the right panel is yours to color — tap by tap, or with
            Generate colors for a ready-made color idea. Download your finished sheet
            as a print-ready JPG, or print a blank sheet and color by hand.
          </p>
        </div>
        {!settings.enabled || !settings.colorTwinEnabled ? (
          <div className="narrow" style={{ textAlign: 'center', padding: '32px 0' }}>
            <h2>New sheets are on the way</h2>
            <p>Color Twin is taking a short break while we add fresh pictures. Please come back soon — and meanwhile, play <Link href="/play">Play &amp; Color</Link> or explore our <Link href="/category/kids-coloring-books">kids coloring books</Link>.</p>
          </div>
        ) : pages.length ? (
          <ColorTwin pages={pages} categories={categories} parentLinks={parentLinks} settings={settings} bookTitles={bookTitles} licenseEnabled={license.enabled} />
        ) : (
          <div className="narrow" style={{ textAlign: 'center', padding: '32px 0' }}>
            <h2>New pictures coming soon</h2>
            <p>We are preparing fresh Color Twin sheets. Please check back shortly.</p>
          </div>
        )}
        <div className="narrow" style={{ marginTop: 48 }}>
          <h2>How Color Twin works</h2>
          <p>
            Pick a picture and your twin sheet opens. The left panel is the classic
            black-and-white coloring page — it never changes. The right panel is your
            canvas: choose a color and tap any part to fill it, drag to paint many
            parts at once, or tap <strong>Generate colors</strong> and the right picture
            fills with colors chosen for that picture — a brown capybara, a blue sky,
            red Christmas berries. Every Generate tap brings a different variation
            (Natural, Bright Pop, Pastel Dream, Sunset Glow, Candy Fun), and you can
            still recolor any part afterwards. One button flips the sheet between
            landscape and portrait, keeping your colors exactly as they are.
          </p>
          <h2>Print your sheet</h2>
          <p>
            Tap <strong>Download sheet (JPG)</strong> to save the full US Letter sheet at
            print quality (600 DPI) — perfect for the fridge door or a gift. Tap{' '}
            <strong>Blank sheet (JPG)</strong> to print both panels in black and white
            and color by hand with pencils or markers. Finishing a sheet earns stars
            and a sticker, shared with our <Link href="/play">Play &amp; Color</Link> game,
            and your finished sheet is saved in My Gallery on your device. For more
            pages to print, see our <Link href="/articles/free-printable-coloring-pages">free printable coloring pages</Link>.
          </p>
          <h2>Safe for kids</h2>
          <p>
            Color Twin collects no personal information from children: no accounts, no
            chat, no photos, no location, and no ads inside the play area. Anything meant
            for grown-ups sits behind the parent gate. Stars, stickers and saved sheets
            stay on your device.
          </p>
        </div>
      </section>
    </div>
  );
}
