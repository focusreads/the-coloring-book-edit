import type { Metadata } from 'next';
import { DISCLOSURE } from '@/lib/seed';
import { Breadcrumbs, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Terms & Conditions', description: 'Terms and Conditions for using The Coloring Book Edit, including original editorial content, Amazon affiliate links and acceptable use.', alternates: { canonical: '/terms' } };
export default function Terms() {
  return (
    <div className="narrow"><TrackPage label="Terms & Conditions" /><Breadcrumbs items={[{ label: 'Terms & Conditions' }]} />
      <article style={{ padding: '30px 0 64px' }} className="prose">
        <h1 style={{ fontSize: 44 }}>Terms &amp; Conditions</h1>
        <p>Last updated: December 11, 2026. By using The Coloring Book Edit, you agree to these terms.</p>
        <h2>Content</h2>
        <p>Articles, reviews and collections on this site are original editorial content for general information. Book details are verified as carefully as we can, but publishers may change editions, formats and availability; always confirm details on the retailer page before buying.</p>
        <h2>Affiliate links</h2>
        <p>{DISCLOSURE} Purchases are made on Amazon under Amazon&apos;s terms; we are not the seller and cannot handle orders, shipping or returns.</p>
        <h2>Acceptable use</h2>
        <ul><li>Do not copy our articles or images for commercial use without permission.</li><li>Do not attempt to access the admin area without authorization.</li><li>Do not submit spam or misleading information through our forms.</li></ul>
        <h2>Changes</h2>
        <p>We may update these terms as the site grows. Continued use of the site after changes means you accept the updated terms.</p>
      </article></div>
  );
}
