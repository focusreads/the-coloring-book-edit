import type { Metadata } from 'next';
import { SuppliesListing } from '@/components/supplies-page';

export const metadata: Metadata = {
  title: 'Coloring Supplies for Adult Coloring Books',
  description: 'Colored pencils, markers, gel pens, floral tote bags and cozy mugs for adult coloring lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/coloring-supplies' },
  openGraph: {
    title: 'Coloring Supplies for Adult Coloring Books | The Coloring Book Edit',
    description: 'Colored pencils, markers, gel pens, floral tote bags and cozy mugs for adult coloring lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function ColoringSupplies() {
  return (
    <SuppliesListing
      category={null}
      trackLabel="Coloring Supplies"
      h1="Coloring Supplies"
      intro="Everything you need for a quiet hour of coloring, all on one page — floral tote bags to carry your books and pencils, cozy mugs for your coloring breaks, soft colored pencils, bold markers and detail gel pens, chosen to sit happily beside your favorite coloring book. Browse everything below, or jump to a category."
      picksHeading="All Our Coloring Supplies"
      emptyText="We are choosing pencils, markers, gel pens, floral tote bags and cozy mugs we would genuinely use on coloring days."
    />
  );
}
