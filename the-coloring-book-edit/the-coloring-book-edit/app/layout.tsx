import type { Metadata } from 'next';
import './globals.css';
import { DISCLOSURE } from '@/lib/seed';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'The Coloring Book Edit — Beautiful Coloring Books', template: '%s | The Coloring Book Edit' },
  description: 'Discover adult, floral, cozy, mandala and kids coloring books with original reviews, comparisons and curated collections.',
  alternates: { canonical: '/' },
  openGraph: { type: 'website', siteName: 'The Coloring Book Edit', title: 'The Coloring Book Edit', description: 'Discover Beautiful Books. Find Your Next Favorite.' },
  twitter: { card: 'summary_large_image', title: 'The Coloring Book Edit', description: 'Discover Beautiful Books. Find Your Next Favorite.' },
  robots: { index: true, follow: true },
  other: { 'p:domain_verify': 'cbd5b5ecfba0f5fdb5d5f4f6e09a31ec' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'WebSite', name: 'The Coloring Book Edit',
    url: siteUrl, description: DISCLOSURE,
    potentialAction: { '@type': 'SearchAction', target: `${siteUrl}/search?q={query}`, 'query-input': 'required name=query' },
  };
  return (
    <html lang="en">
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        {children}
      </body>
    </html>
  );
}
