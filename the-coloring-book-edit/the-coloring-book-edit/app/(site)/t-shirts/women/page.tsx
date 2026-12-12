import type { Metadata } from 'next';
import { TShirtListing } from '@/components/tshirt-page';

export const metadata: Metadata = {
  title: 'Women Floral & Cozy T-Shirts',
  description: 'Wildflower, floral, book lover and cozy cat T-shirts for women who love coloring, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/t-shirts/women' },
  openGraph: {
    title: 'Women Floral & Cozy T-Shirts | The Coloring Book Edit',
    description: 'Wildflower, floral, book lover and cozy cat T-shirts for women who love coloring.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function WomenTShirts() {
  return (
    <TShirtListing
      audience="women"
      trackLabel="Women T-Shirts"
      h1="Women Floral & Cozy T-Shirts"
      intro="Wildflower, garden and cozy reader tees for women who love a quiet hour with colored pencils — designs that sit happily beside your favorite coloring book."
      picksHeading="Our Women T-Shirt Picks"
      emptyText="We are choosing floral, garden and art-inspired women's tees we would genuinely wear on coloring days."
    />
  );
}
