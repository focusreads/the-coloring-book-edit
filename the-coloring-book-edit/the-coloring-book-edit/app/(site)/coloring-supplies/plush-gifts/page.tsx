import type { Metadata } from 'next';
import { SuppliesListing } from '@/components/supplies-page';

export const metadata: Metadata = {
  title: 'Capybara Plush & Cozy Gifts for Coloring Lovers',
  description: 'Cuddly capybara plush toys and cozy comfort gifts for capybara lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
  keywords: ['capybara plush', 'weighted capybara plush', 'capybara stuffed animal', 'cozy capybara gifts', 'capybara gifts for women'],
  alternates: { canonical: '/coloring-supplies/plush-gifts' },
  openGraph: {
    title: 'Capybara Plush & Cozy Gifts | The Coloring Book Edit',
    description: 'Cuddly capybara plush toys and cozy comfort gifts for capybara lovers, curated by The Coloring Book Edit. As an Amazon Associate I earn from qualifying purchases.',
    type: 'website',
  },
};

export const revalidate = 300; // ISR: CDN-cached HTML, refreshed in background (perf fix 2026-12-12)

export default function PlushGifts() {
  return (
    <SuppliesListing
      category={'plush-gifts'}
      trackLabel="Plush & Cozy Gifts"
      h1="Plush & Cozy Gifts"
      intro="A soft companion for slow evenings — cuddly capybara plush and cozy comfort gifts chosen for reading chairs, coloring corners and calm nights in."
      picksHeading="Our Plush Picks"
      emptyText="We are choosing cuddly plush gifts we would genuinely keep beside our coloring chair."
    />
  );
}
