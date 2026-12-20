import type { Metadata } from 'next';
import { fetchLicenseSettings } from '@/lib/license-settings.server';
import { Breadcrumbs, TrackPage } from '@/components/site';
import LicensePage from '@/components/license-page';

// Commercial License (2026-12-19): one-time license to use our
// coloring page designs in products the buyer sells. Settings
// (price, payment emails, terms, on/off) are owner-controlled in
// Admin → Commercial License; this page always renders fresh so a
// price or method change shows immediately.
export const dynamic = 'force-dynamic';

const TITLE = 'Commercial License — Use Our Coloring Pages in Your Products | The Coloring Book Edit';
const DESCRIPTION = 'Buy a one-time commercial license to use The Coloring Book Edit coloring page designs in products you sell: coloring books, printable packs, worksheets and classroom materials. Includes a licensed pack PDF, certificate and watermark-free downloads.';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/license' },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/license',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default async function LicenseRoute({ searchParams }: { searchParams?: { cancelled?: string } }) {
  const settings = await fetchLicenseSettings();
  return (
    <div className="narrow">
      <TrackPage label="Commercial License" />
      <Breadcrumbs items={[{ label: 'Commercial License' }]} />
      <div style={{ padding: '24px 0 64px' }}>
        <LicensePage settings={settings} cancelled={searchParams?.cancelled === '1'} />
      </div>
    </div>
  );
}
