import type { Metadata } from 'next';
import { SuppliesListing } from '@/components/supplies-page';

export const metadata: Metadata = {
  title: 'Gel Pens for Coloring & Writing',
  description: 'Gel pens for coloring and writing — glitter, metallic, fine detail and cute journaling pens, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/coloring-supplies/gel-pens' },
  openGraph: {
    title: 'Gel Pens for Coloring & Writing | The Coloring Book Edit',
    description: 'Gel pens for coloring and writing — glitter, metallic, fine detail and cute journaling pens, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function GelPens() {
  return (
    <SuppliesListing
      category={'gel-pens'}
      trackLabel="Gel Pens"
      h1="Gel Pens for Coloring & Writing"
      intro="Glitter, metallic and fine-tip gel pens for tiny mandala details and sparkling accents in your coloring books — plus cute writing and journaling pens for everyday notes. Each pick says clearly what it is for."
      picksHeading="Our Gel Pen Picks"
      emptyText="We are choosing gel pen sets we would genuinely use for coloring detail and writing."
    />
  );
}
