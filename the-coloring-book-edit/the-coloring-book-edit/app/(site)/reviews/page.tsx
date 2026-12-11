import type { Metadata } from 'next';
import { fetchPublicContent } from '@/lib/data';

export const dynamic = 'force-dynamic';
import { ArticleCard, Breadcrumbs, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Book Reviews', description: 'Original coloring book reviews and honest editorial notes from The Coloring Book Edit.', alternates: { canonical: '/reviews' } };
export default async function Reviews() {
  const { articles } = await fetchPublicContent();
  const list = articles.filter((a) => a.kind === 'review' && a.status === 'published');
  const guides = articles.filter((a) => a.kind === 'article' && a.status === 'published');
  return (
    <div className="wrap">
      <TrackPage label="Book Reviews" />
      <Breadcrumbs items={[{ label: 'Book Reviews' }]} />
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="section-head"><p className="eyebrow">Original editorial</p><h1 style={{ fontSize: 44 }}>Book Reviews</h1>
        <p>Honest, original reviews. We never copy Amazon customer reviews, invent ratings, or claim hands-on testing that did not happen.</p></div>
        <div className="grid">{list.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
      </section>
      <section className="section" style={{ paddingTop: 0 }}>
        <div className="section-head"><h2>Coloring Guides</h2></div>
        <div className="grid">{guides.map((a) => <ArticleCard key={a.id} article={a} />)}</div>
      </section>
    </div>
  );
}
