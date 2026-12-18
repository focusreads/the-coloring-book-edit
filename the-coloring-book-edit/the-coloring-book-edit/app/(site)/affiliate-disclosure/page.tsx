import type { Metadata } from 'next';
import { DISCLOSURE } from '@/lib/seed';
import { Breadcrumbs, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Affiliate Disclosure', description: 'Affiliate Disclosure for The Coloring Book Edit: how Amazon Associates links work, what commissions mean for readers, and our editorial promise.', alternates: { canonical: '/affiliate-disclosure' } };
export default function Disclosure() {
  return (
    <div className="narrow"><TrackPage label="Affiliate Disclosure" /><Breadcrumbs items={[{ label: 'Affiliate Disclosure' }]} />
      <article style={{ padding: '30px 0 64px' }} className="prose">
        <h1 style={{ fontSize: 44 }}>Affiliate Disclosure</h1>
        <div className="disclosure"><strong>{DISCLOSURE}</strong></div>
        <p>The Coloring Book Edit is a participant in the Amazon Associates Program, an affiliate advertising program designed to provide a means for sites to earn advertising fees by advertising and linking to Amazon.com.</p>
        <h2>What this means for you</h2>
        <p>We do Amazon affiliate marketing. Some links on this site — for coloring books and capybara gifts — are Amazon Special Links that take you to Amazon.com. If you click one and make a qualifying purchase, Amazon may pay us a commission at no extra cost to you. The price you pay does not change, and you buy directly from Amazon, not from us. Please only click a link if you are genuinely interested in the product — never click merely to support this website.</p>
        <h2>Our editorial promise</h2>
        <ul>
          <li>We write original reviews and guides; we do not copy Amazon customer reviews.</li>
          <li>We do not fabricate ratings, prices, testimonials or sales claims.</li>
          <li>Prices and availability change on Amazon, so we generally do not display prices; check Amazon for current details.</li>
          <li>We do not claim endorsement by Amazon, and we follow the Amazon Associates Operating Agreement and Program Policies.</li>
        </ul>
        <h2>Pinterest and social media</h2>
        <p>Our pins and social posts link to articles on this website, where affiliate disclosures appear near recommendations. Sponsored or affiliate content is labeled in line with each platform&apos;s policies.</p>
      </article></div>
  );
}
