import type { Metadata } from 'next';
import { DISCLOSURE } from '@/lib/seed';
import { siteBase } from '@/lib/seo';
import { fetchPublicContent } from '@/lib/data';

export const dynamic = 'force-dynamic';
import { ArticleCard, Breadcrumbs, EmptyState, Newsletter, TrackPage } from '@/components/site';

export const metadata: Metadata = {
  title: { absolute: 'Adult Coloring Book Guides — Floral, Cozy & Mandala Coloring Books | The Coloring Book Edit' },
  description: 'Adult coloring book guides from The Coloring Book Edit: how to choose adult, floral, cozy and mandala coloring books, colored pencils vs markers, beginner tips, and cozy wildflower, book lover and cat lover t-shirts.',
  keywords: ['adult coloring books', 'floral coloring books', 'cozy coloring books', 'mandala coloring books', 'coloring books for beginners', 'coloring books for kids', 'adult coloring books for stress relief', 'coloring book gift for women', 'wildflower shirt', 'book lover shirt', 'cat lover shirt'],
  alternates: { canonical: '/blog' },
  openGraph: {
    title: 'Adult Coloring Book Guides | The Coloring Book Edit Blog',
    description: 'How to choose adult, floral, cozy and mandala coloring books — original guides, pencils vs markers, and beginner tips.',
    type: 'website', url: '/blog',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Adult Coloring Book Guides | The Coloring Book Edit Blog',
    description: 'How to choose adult, floral, cozy and mandala coloring books — original guides and beginner tips.',
  },
};

export default async function Blog() {
  const { articles } = await fetchPublicContent();
  const guides = articles.filter((a) => a.kind === 'article' && a.status === 'published');
  const base = siteBase();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Blog', name: 'The Coloring Book Edit Blog', url: `${base}/blog`,
        description: 'Adult coloring book guides: floral, cozy and mandala coloring books, tools and beginner tips.',
        publisher: { '@type': 'Organization', name: 'The Coloring Book Edit', url: base },
      },
      {
        '@type': 'ItemList', name: 'Coloring Book Guides',
        itemListElement: guides.map((a, i) => ({
          '@type': 'ListItem', position: i + 1, name: a.title, url: `${base}/articles/${a.slug}`,
        })),
      },
    ],
  };
  return (
    <>
      <TrackPage label="Blog" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="wrap">
        <Breadcrumbs items={[{ label: 'Blog' }]} />
        <section className="section" style={{ paddingTop: 28 }}>
          <div className="section-head">
            <p className="eyebrow">Learn &amp; color better</p>
            <h1 style={{ fontSize: 44 }}>The Coloring Book Edit Blog</h1>
            <p>Original guides to help you choose books you will actually finish — paper, tools, design styles and gentle beginner advice — plus our cozy wildflower, book lover and cat lover T-shirt guides.</p>
            <p className="meta">{DISCLOSURE}</p>
          </div>
          {guides.length
            ? <div className="grid">{guides.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
            : <EmptyState title="New guides are being written">Our next coloring guides will appear here soon. Check back shortly.</EmptyState>}
        </section>
      </div>
      <Newsletter />
    </>
  );
}
