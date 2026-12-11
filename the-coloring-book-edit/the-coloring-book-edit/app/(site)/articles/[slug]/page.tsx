import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DISCLOSURE } from '@/lib/seed';
import { fetchPublicContent } from '@/lib/data';

export const dynamic = 'force-dynamic';
import { BookCard, Breadcrumbs, Newsletter, ShareRow, TrackPage } from '@/components/site';
import { renderContent } from '@/lib/content';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const { articles } = await fetchPublicContent();
  const a = articles.filter((x) => x.kind === 'article').find((x) => x.slug === params.slug);
  if (!a) return {};
  return { title: a.seoTitle || a.title, description: a.metaDescription || a.excerpt,
    alternates: { canonical: `/articles/${a.slug}` },
    openGraph: { title: a.pinTitle || a.title, description: a.pinDescription || a.excerpt, type: 'article' },
    twitter: { card: 'summary_large_image', title: a.pinTitle || a.title, description: a.pinDescription || a.excerpt } };
}
export default async function ArticlePage({ params }: { params: { slug: string } }) {
  const { articles, books } = await fetchPublicContent();
  const a = articles.filter((x) => x.kind === 'article').find((x) => x.slug === params.slug);
  if (!a) notFound();
  const related = books.filter((b) => b.featured).slice(0, 3);
  return (
    <>
      <div className="narrow">
        <TrackPage label={a.title} />
        <Breadcrumbs items={[{ label: 'Guides', href: '/reviews' }, { label: a.title }]} />
        <article style={{ padding: '30px 0 50px' }}>
          <span className="tag">{a.category}</span>
          <h1 style={{ fontSize: 42, margin: '14px 0 10px' }}>{a.title}</h1>
          <p className="meta">{a.date} · {a.author}</p>
          <div className="article-img" style={{ borderRadius: 18, margin: '24px 0' }} role="img" aria-label={`Vertical Pinterest image placeholder for ${a.title}. Recommended pin size 1000 by 1500 pixels.`}>
            <span aria-hidden="true">🌸</span>
          </div>
          <div className="prose">{renderContent(a.content)}</div>
          <div className="disclosure">{DISCLOSURE}</div>
          <ShareRow title={a.title} pinTitle={a.pinTitle} pinDescription={a.pinDescription} />
          <p><Link href="/reviews">← More reviews and guides</Link></p>
        </article>
      </div>
      <section className="section alt"><div className="wrap">
        <div className="section-head"><h2>Editor&apos;s Picks</h2></div>
        <div className="grid">{related.map((b) => <BookCard key={b.id} book={b} />)}</div>
      </div></section>
      <Newsletter />
    </>
  );
}
