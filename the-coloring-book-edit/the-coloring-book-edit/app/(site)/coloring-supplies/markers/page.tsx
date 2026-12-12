import type { Metadata } from 'next';
import { SuppliesListing } from '@/components/supplies-page';

export const metadata: Metadata = {
  title: 'Markers for Adult Coloring Books',
  description: 'Alcohol and water-based markers for adult coloring books, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/coloring-supplies/markers' },
  openGraph: {
    title: 'Markers for Adult Coloring Books | The Coloring Book Edit',
    description: 'Alcohol and water-based markers for adult coloring books, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function Markers() {
  return (
    <SuppliesListing
      category={'markers'}
      trackLabel="Markers"
      h1="Markers for Coloring Books"
      intro="Bold, juicy markers for large floral shapes, cozy scenes and vibrant mandalas — with honest notes on bleed-through so you can protect the next page."
      picksHeading="Our Marker Picks"
      emptyText="We are choosing marker sets we would genuinely use in our own coloring books."
    />
  );
}
