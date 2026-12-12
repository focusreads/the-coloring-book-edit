import type { Metadata } from 'next';
import { SuppliesListing } from '@/components/supplies-page';

export const metadata: Metadata = {
  title: 'Gel Pens for Adult Coloring Books',
  description: 'Gel pens for adult coloring books — glitter, metallic and fine detail pens, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/coloring-supplies/gel-pens' },
  openGraph: {
    title: 'Gel Pens for Adult Coloring Books | The Coloring Book Edit',
    description: 'Gel pens for adult coloring books — glitter, metallic and fine detail pens, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
    type: 'website',
  },
};

export const revalidate = 60; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function GelPens() {
  return (
    <SuppliesListing
      category={'gel-pens'}
      trackLabel="Gel Pens"
      h1="Gel Pens for Coloring Detail"
      intro="Glitter, metallic and fine-tip gel pens for tiny mandala details, floral centers and sparkling accents in your coloring books."
      picksHeading="Our Gel Pen Picks"
      emptyText="We are choosing gel pen sets we would genuinely use for coloring detail."
    />
  );
}
