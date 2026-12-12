import type { Metadata } from 'next';
import { TShirtListing } from '@/components/tshirt-page';

export const metadata: Metadata = {
  title: 'Coloring-Inspired T-Shirts',
  description: 'Floral, garden and art-inspired T-shirts for coloring lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/t-shirts' },
  openGraph: {
    title: 'Coloring-Inspired T-Shirts | The Coloring Book Edit',
    description: 'Floral, garden and art-inspired T-shirts for coloring lovers.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function TShirts() {
  return (
    <TShirtListing
      audience={null}
      trackLabel="T-Shirts"
      h1="Coloring-Inspired T-Shirts"
      intro="Soft tees for people who love gardens, flowers and a quiet hour with colored pencils — designs that sit happily beside your favorite coloring book, from botanical line art to cozy reading-day motifs. Choose Women or Men below, or browse every pick on this page."
      picksHeading="Our T-Shirt Picks"
      emptyText="We are choosing floral, garden and art-inspired tees we would genuinely wear on coloring days."
    />
  );
}
