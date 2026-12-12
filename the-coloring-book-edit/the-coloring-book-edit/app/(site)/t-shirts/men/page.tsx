import type { Metadata } from 'next';
import { TShirtListing } from '@/components/tshirt-page';

export const metadata: Metadata = {
  title: 'Men Garden & Botanical T-Shirts',
  description: 'Garden, botanical and cozy reader T-shirts for men who love coloring and nature, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  alternates: { canonical: '/t-shirts/men' },
  openGraph: {
    title: 'Men Garden & Botanical T-Shirts | The Coloring Book Edit',
    description: 'Garden, botanical and cozy reader T-shirts for men who love coloring and nature.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function MenTShirts() {
  return (
    <TShirtListing
      audience="men"
      trackLabel="Men T-Shirts"
      h1="Men Garden & Botanical T-Shirts"
      intro="Garden, botanical and cozy reader tees for men who love nature, books and a quiet hour with colored pencils."
      picksHeading="Our Men T-Shirt Picks"
      emptyText="We are choosing garden, botanical and art-inspired men's tees we would genuinely wear on coloring days."
    />
  );
}
