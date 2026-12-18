import type { Metadata } from 'next';
import { DISCLOSURE } from '@/lib/seed';
import { Breadcrumbs, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'About Our Coloring Book Guides', description: 'About The Coloring Book Edit: original reviews, guides and curated collections for adult, floral, mandala and kids coloring books, with verified details only.', keywords: ['coloring books', 'coloring book reviews', 'adult coloring books', 'floral coloring books'], alternates: { canonical: '/about' } };
export default function About() {
  return (
    <div className="narrow"><TrackPage label="About Us" /><Breadcrumbs items={[{ label: 'About Us' }]} />
      <article style={{ padding: '30px 0 64px' }} className="prose">
        <h1 style={{ fontSize: 44 }}>About The Coloring Book Edit</h1>
        <p>Discover Beautiful Books. Find Your Next Favorite.</p>
        <p>The Coloring Book Edit is an editorial discovery site for people who love to color. We curate adult, floral, mandala and kids coloring books, write original reviews and guides, and help readers choose books they will actually finish and enjoy.</p>
        <h2>How we choose books</h2>
        <p>We look at design style, paper and binding information from the publisher, the audience a book is made for, and whether its pages invite real coloring sessions. We only publish verified details: we do not invent prices, ratings, page counts or testimonials, and we never copy Amazon customer reviews.</p>
        <h2>How we earn</h2>
        <p>We do Amazon affiliate marketing through the Amazon Associates Program. <strong>{DISCLOSURE}</strong> Product links on this site — for books and capybara gifts — go to Amazon. When you buy through one of those links, Amazon may pay us a commission at no extra cost to you; the price you pay does not change. This never changes what we recommend, and we label affiliate links clearly.</p>
        <h2>Our editorial standards</h2>
        <p>Everything on this site is real: real books, original editorial writing, and artwork we create ourselves. We do not publish placeholder entries, copied reviews, invented ratings or prices, or images we do not have the right to use. If a detail cannot be verified, we say so plainly rather than guessing.</p>
        <p>Our shelves grow slowly and deliberately. A smaller collection we can stand behind is worth more than a long list we cannot.</p>
      </article></div>
  );
}
