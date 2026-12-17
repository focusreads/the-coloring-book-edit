import type { Metadata } from 'next';
import { serializeJsonLd } from '@/lib/safe';
import './globals.css';
import { DEFAULT_OG_IMAGE, DISCLOSURE } from '@/lib/seed';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'The Coloring Book Edit — Beautiful Coloring Books', template: '%s | The Coloring Book Edit' },
  description: 'Discover adult, floral, mandala and kids coloring books with original reviews, comparisons and curated collections.',
  alternates: { canonical: '/' },
  openGraph: { type: 'website', siteName: 'The Coloring Book Edit', title: 'The Coloring Book Edit', description: 'Discover Beautiful Books. Find Your Next Favorite.', images: [{ url: DEFAULT_OG_IMAGE, alt: 'The Coloring Book Edit — beautiful coloring books' }] },
  twitter: { card: 'summary_large_image', title: 'The Coloring Book Edit', description: 'Discover Beautiful Books. Find Your Next Favorite.', images: [DEFAULT_OG_IMAGE] },
  robots: { index: true, follow: true },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
    ],
    apple: [{ url: '/icon.svg', type: 'image/svg+xml' }],
  },
  other: { 'p:domain_verify': '207fba710aa375847268b7a7ef53f263' },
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
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
        {children}
      </body>
    </html>
  );
}
