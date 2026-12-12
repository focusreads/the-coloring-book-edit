import type { Metadata } from 'next';
import { SuppliesListing } from '@/components/supplies-page';

export const metadata: Metadata = {
  title: 'Floral Tote Bags for Coloring & Book Lovers',
  description: 'Floral and book-lover tote bags for coloring lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/coloring-supplies/tote-bags' },
  openGraph: {
    title: 'Floral Tote Bags for Coloring & Book Lovers | The Coloring Book Edit',
    description: 'Floral and book-lover tote bags for coloring lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function ToteBags() {
  return (
    <SuppliesListing
      category={'tote-bags'}
      trackLabel="Tote Bags"
      h1="Floral Tote Bags"
      intro="Carry your coloring book, pencils and a cozy drink in a floral or book-lover tote — bags chosen for garden lovers, readers and quiet coloring afternoons."
      picksHeading="Our Tote Bag Picks"
      emptyText="We are choosing floral and book-lover tote bags we would genuinely carry on coloring days."
    />
  );
}
