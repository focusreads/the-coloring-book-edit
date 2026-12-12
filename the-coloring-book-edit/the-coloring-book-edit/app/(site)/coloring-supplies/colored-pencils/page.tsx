import type { Metadata } from 'next';
import { SuppliesListing } from '@/components/supplies-page';

export const metadata: Metadata = {
  title: 'Best Colored Pencils for Adult Coloring Books',
  description: 'Colored pencils for adult coloring books, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/coloring-supplies/colored-pencils' },
  openGraph: {
    title: 'Best Colored Pencils for Adult Coloring Books | The Coloring Book Edit',
    description: 'Colored pencils for adult coloring books, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function ColoredPencils() {
  return (
    <SuppliesListing
      category={'colored-pencils'}
      trackLabel="Colored Pencils"
      h1="Colored Pencils for Adult Coloring"
      intro="Soft, blendable colored pencils for floral, mandala and cozy coloring books — chosen for smooth laydown and gentle layering on coloring-book paper."
      picksHeading="Our Colored Pencil Picks"
      emptyText="We are choosing colored pencil sets we would genuinely use in our own coloring books."
    />
  );
}
