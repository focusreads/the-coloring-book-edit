import type { Metadata } from 'next';
import { DISCLOSURE } from '@/lib/seed';
import { Breadcrumbs, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'About Us', description: 'About The Coloring Book Edit, a premium editorial guide to beautiful coloring books.', alternates: { canonical: '/about' } };
export default function About() {
  return (
    <div className="narrow"><TrackPage label="About Us" /><Breadcrumbs items={[{ label: 'About Us' }]} />
      <article style={{ padding: '30px 0 64px' }} className="prose">
        <h1 style={{ fontSize: 44 }}>About The Coloring Book Edit</h1>
        <p>Discover Beautiful Books. Find Your Next Favorite.</p>
        <p>The Coloring Book Edit is an editorial discovery site for people who love to color. We curate adult, floral, cozy, mandala and kids coloring books, write original reviews and guides, and help readers choose books they will actually finish and enjoy.</p>
        <h2>How we choose books</h2>
        <p>We look at design style, paper and binding information from the publisher, the audience a book is made for, and whether its pages invite real coloring sessions. We only publish verified details: we do not invent prices, ratings, page counts or testimonials, and we never copy Amazon customer reviews.</p>
        <h2>How we earn</h2>
        <p>{DISCLOSURE} When you buy through a link on this site, Amazon may pay us a commission at no extra cost to you. That support keeps the guides free. It never changes what we recommend, and we will always label affiliate links clearly.</p>
        <h2>Demo entries</h2>
        <p>While the site is being set up, some book entries are clearly labeled demo entries with placeholder covers. They exist so the design and admin tools can be tested, and they will be replaced with real books before promotion.</p>
      </article></div>
  );
}
