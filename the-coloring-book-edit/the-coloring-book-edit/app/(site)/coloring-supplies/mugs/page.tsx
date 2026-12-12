import type { Metadata } from 'next';
import { SuppliesListing } from '@/components/supplies-page';

export const metadata: Metadata = {
  title: 'Cozy Mugs for Coloring & Book Lovers',
  description: 'Cozy floral and capybara mugs for coloring lovers and book lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  keywords: ['capybara mug', 'cozy mug', 'floral mug', 'book lover mug', 'coloring gifts'],
  alternates: { canonical: '/coloring-supplies/mugs' },
  openGraph: {
    title: 'Cozy Mugs for Coloring & Book Lovers | The Coloring Book Edit',
    description: 'Cozy floral and capybara mugs for coloring lovers and book lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function Mugs() {
  return (
    <SuppliesListing
      category={'mugs'}
      trackLabel="Mugs"
      h1="Cozy Mugs"
      intro="A warm drink beside your coloring book — cozy floral, book-lover and capybara mugs chosen for quiet coloring breaks, slow mornings and calm evenings."
      picksHeading="Our Mug Picks"
      emptyText="We are choosing cozy mugs we would genuinely sip from on coloring days."
    />
  );
}
