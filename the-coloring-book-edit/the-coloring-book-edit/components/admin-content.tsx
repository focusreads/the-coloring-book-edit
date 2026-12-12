'use client';
import Link from 'next/link';
import { useState } from 'react';
import { DB, Book, Article, Category, AffiliateLink, MediaFile, Pin, TShirt, Supply, SupplyCategory, uid, slugify, hiddenCategorySlugs, audienceMatches, audienceLabel, normalizeAudience } from '@/lib/types';
import { MAX_TSHIRTS } from '@/lib/tshirts';
import { MAX_SUPPLIES_PER_CATEGORY, SUPPLY_CATEGORIES, supplyCategoryLabel } from '@/lib/supplies';
import { logActivity } from '@/lib/store';
import { compressImageFile } from '@/lib/image';
import { EntityForm, SearchBar, badge, useConfirm } from './admin-ui';

export type Update = (updater: (db: DB) => DB) => void;
export interface SectionProps { db: DB; update: Update; notify: (m: string) => void; }

const today = () => new Date().toISOString().slice(0, 10);

/* ---------------- Books ---------------- */
export function BooksSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState(''); const [editing, setEditing] = useState<Book | null>(null);
  const list = db.books.filter((b) => `${b.title} ${b.author} ${b.categorySlug}`.toLowerCase().includes(q.toLowerCase()));
  const blank = (): Book => ({ id: uid(), title: '', slug: '', author: '', isbn: '', description: '', categorySlug: db.categories[0]?.slug || '', coverUrl: '', interiorImages: '', format: '', pageCount: '', trimSize: '', amazonUrl: '', affiliateLink: '', editorialRating: '', seoTitle: '', metaDescription: '', featured: false, status: 'draft', demo: false, createdAt: today() });
  const save = (v: Record<string, unknown>, status?: string) => {
    const book = { ...(editing as Book), ...v, status: status || v.status } as Book;
    book.slug = slugify(String(v.slug || v.title));
    if (!book.slug) return 'A slug or title is required.';
    if (db.books.some((b) => b.slug === book.slug && b.id !== book.id)) return 'That slug is already used by another book.';
    update((d) => logActivity({ ...d, books: d.books.some((b) => b.id === book.id) ? d.books.map((b) => b.id === book.id ? book : b) : [book, ...d.books] }, `Book saved: ${book.title}`));
    setEditing(null); notify(`Book saved as ${book.status}: ${book.title}`);
  };
  return (
    <div className="a-panel">
      <h2>Books Management</h2>
      <p className="hint">Add real books with verified details only. Never invent metadata, ratings or prices. Every book here is a real, authentic entry.</p>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <SearchBar value={q} onChange={setQ} placeholder="Search books…" />
        <button className="a-btn" onClick={() => setEditing(blank())}>+ Add New Book</button>
      </div>
      {editing && (
        <div className="a-panel" style={{ background: '#171B24' }}>
          <h3 style={{ marginBottom: 8 }}>{db.books.some((b) => b.id === editing.id) ? 'Edit Book' : 'Add New Book'}</h3>
          <EntityForm initial={{ ...editing }} onCancel={() => setEditing(null)} saveLabel="Save Book"
            onSave={(v) => save(v)} fields={[
              { key: 'title', label: 'Book Title', required: true },
              { key: 'author', label: 'Author Name', required: true },
              { key: 'isbn', label: 'ISBN (optional)' },
              { key: 'slug', label: 'URL Slug (blank = from title)' },
              { key: 'description', label: 'Book Description', type: 'textarea', required: true },
              { key: 'categorySlug', label: 'Book Category', type: 'select', options: db.categories.map((c) => c.slug) },
              { key: 'status', label: 'Publication Status', type: 'select', options: ['draft', 'published'] },
              { key: 'coverUrl', label: 'Book Cover Image URL (authorized images only)', type: 'url' },
              { key: 'interiorImages', label: 'Interior Preview Images (only when authorized)', placeholder: 'Comma-separated URLs' },
              { key: 'format', label: 'Book Format', placeholder: 'Paperback / Kindle / Hardcover' },
              { key: 'pageCount', label: 'Page Count (verified only)' },
              { key: 'trimSize', label: 'Trim Size (verified only)' },
              { key: 'amazonUrl', label: 'Amazon Product URL', type: 'url' },
              { key: 'affiliateLink', label: 'Amazon Special Affiliate Link', type: 'url' },
              { key: 'editorialRating', label: 'Editorial Rating (optional, our own assessment)' },
              { key: 'seoTitle', label: 'SEO Title' },
              { key: 'metaDescription', label: 'Meta Description', type: 'textarea', rows: 2 },
              { key: 'featured', label: 'Featured Book (Editor’s Picks)', type: 'checkbox' },
            ]} />
          <div className="a-row" style={{ marginTop: 12 }}>
            <button className="a-btn dark" onClick={() => editing && save({ ...editing }, 'draft')}>Save Draft</button>
            <button className="a-btn dark" onClick={() => editing && save({ ...editing }, 'published')}>Publish</button>
            <Link className="a-btn dark" href={`/books/${editing.slug || 'preview'}`} target="_blank">Preview</Link>
          </div>
        </div>
      )}
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Cover</th><th>Book Title</th><th>Author</th><th>Category</th><th>Date</th><th>Status</th><th>Amazon Link</th><th>Actions</th></tr></thead>
        <tbody>{list.map((b) => (
          <tr key={b.id}>
            <td><div className="a-cover">{b.coverUrl ? <img src={b.coverUrl} alt="" /> : '🎨'}</div></td>
            <td><strong>{b.title}</strong><br /><small style={{ color: '#A0A6B2' }}>/{b.slug}</small></td>
            <td>{b.author}</td><td>{db.categories.find((c) => c.slug === b.categorySlug)?.name || b.categorySlug}</td>
            <td>{b.createdAt}</td><td>{badge(b.status)}</td>
            <td>{b.affiliateLink ? badge('active') : <span className="a-badge amber">No link yet</span>}</td>
            <td><div className="a-row">
              <Link className="a-btn dark small" href={`/books/${b.slug}`} target="_blank">View</Link>
              <button className="a-btn dark small" onClick={() => setEditing({ ...b })}>Edit</button>
              <button className="a-btn dark small" onClick={() => { const copy = { ...b, id: uid(), title: b.title + ' (Copy)', slug: b.slug + '-copy-' + uid().slice(0, 4), status: 'draft' as const }; update((d) => ({ ...d, books: [copy, ...d.books] })); notify('Book duplicated as draft.'); }}>Duplicate</button>
              <button className="a-btn dark small" onClick={() => { update((d) => ({ ...d, books: d.books.map((x) => x.id === b.id ? { ...x, status: x.status === 'published' ? 'draft' : 'published' } : x) })); notify(b.status === 'published' ? 'Book unpublished.' : 'Book published.'); }}>{b.status === 'published' ? 'Unpublish' : 'Publish'}</button>
              <button className="a-btn danger small" onClick={() => confirm({ title: 'Delete this book?', message: `“${b.title}” will be permanently deleted. This cannot be undone.`, onConfirm: () => { update((d) => ({ ...d, books: d.books.filter((x) => x.id !== b.id) })); notify('Book deleted.'); } })}>Delete</button>
            </div></td>
          </tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>No books match your search.</p>}
    </div>
  );
}

/* ---------------- Categories ---------------- */
export function CategoriesSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Category | null>(null);
  const blank = (): Category => ({ id: uid(), name: '', slug: '', description: '', imageUrl: '', seoTitle: '', seoDescription: '' });
  return (
    <div className="a-panel">
      <h2>Categories</h2>
      <p className="hint">Categories still in use by books cannot be deleted until those books are reassigned.</p>
      <button className="a-btn" onClick={() => setEditing(blank())}>+ Add Category</button>
      {editing && <div className="a-panel" style={{ background: '#171B24', marginTop: 18 }}>
        <EntityForm initial={{ ...editing }} onCancel={() => setEditing(null)} saveLabel="Save Category"
          onSave={(v) => {
            const cat = { ...editing, ...v } as Category;
            cat.slug = slugify(String(v.slug || v.name));
            if (db.categories.some((c) => c.slug === cat.slug && c.id !== cat.id)) return 'That slug is already used.';
            update((d) => ({ ...d, categories: d.categories.some((c) => c.id === cat.id) ? d.categories.map((c) => c.id === cat.id ? cat : c) : [...d.categories, cat] }));
            setEditing(null); notify(`Category saved: ${cat.name}`);
          }} fields={[
            { key: 'name', label: 'Category Name', required: true },
            { key: 'slug', label: 'Category Slug (blank = from name)' },
            { key: 'description', label: 'Category Description', type: 'textarea', required: true },
            { key: 'imageUrl', label: 'Category Image URL', type: 'url' },
            { key: 'seoTitle', label: 'SEO Title' },
            { key: 'seoDescription', label: 'SEO Description', type: 'textarea', rows: 2 },
          ]} />
      </div>}
      <div className="a-table-wrap" style={{ marginTop: 18 }}><table className="a-table">
        <thead><tr><th>Category</th><th>Slug</th><th>Books</th><th>Articles</th><th>Actions</th></tr></thead>
        <tbody>{db.categories.map((c) => {
          const bookCount = db.books.filter((b) => b.categorySlug === c.slug).length;
          const artCount = db.articles.filter((a) => a.category === c.name).length;
          return <tr key={c.id}><td><strong>{c.name}</strong>{hiddenCategorySlugs(db.settings).includes(c.slug) ? ' (Hidden)' : ''}<br /><small style={{ color: '#A0A6B2' }}>{c.description}</small></td>
            <td>/{c.slug}</td><td>{bookCount}</td><td>{artCount}</td>
            <td><div className="a-row">
              <Link className="a-btn dark small" href={`/category/${c.slug}`} target="_blank">View</Link>
              <button className="a-btn dark small" onClick={() => setEditing({ ...c })}>Edit</button>
              <button className="a-btn dark small" onClick={() => {
                const hidden = hiddenCategorySlugs(db.settings);
                const next = hidden.includes(c.slug) ? hidden.filter((x) => x !== c.slug) : [...hidden, c.slug];
                update((d) => ({ ...d, settings: { ...d.settings, hiddenCategories: next.join(',') } }));
                notify(hidden.includes(c.slug) ? `Category shown: ${c.name}` : `Category hidden from website and search: ${c.name}`);
              }}>{hiddenCategorySlugs(db.settings).includes(c.slug) ? 'Show' : 'Hide'}</button>
              <button className="a-btn danger small" onClick={() => {
                if (bookCount > 0) { notify(`Cannot delete: ${bookCount} book(s) still use this category. Reassign them first.`); return; }
                confirm({ title: 'Delete this category?', message: `“${c.name}” will be permanently deleted. This cannot be undone.`, onConfirm: () => { update((d) => ({ ...d, categories: d.categories.filter((x) => x.id !== c.id) })); notify('Category deleted.'); } });
              }}>Delete</button>
            </div></td></tr>;
        })}</tbody></table></div>
    </div>
  );
}

/* ---------------- Articles & Reviews ---------------- */
export function ArticlesSection({ db, update, notify, kind }: SectionProps & { kind: 'article' | 'review' }) {
  const confirm = useConfirm();
  const [q, setQ] = useState(''); const [editing, setEditing] = useState<Article | null>(null);
  const list = db.articles.filter((a) => a.kind === kind && `${a.title} ${a.category}`.toLowerCase().includes(q.toLowerCase()));
  const blank = (): Article => ({ id: uid(), title: '', slug: '', category: kind === 'review' ? 'Book Reviews' : 'Guides', featuredImage: '', excerpt: '', content: '', relatedBooks: '', relatedArticles: '', seoTitle: '', metaDescription: '', focusKeyword: '', pinTitle: '', pinDescription: '', pinImage: '', date: today(), author: 'The Coloring Book Edit', status: 'draft', kind, bookSlug: db.books[0]?.slug || '', pros: '', cons: '', whoShouldBuy: '', verdict: '', revisions: [] });
  const save = (v: Record<string, unknown>) => {
    const art = { ...(editing as Article), ...v } as Article;
    art.slug = slugify(String(v.slug || v.title));
    if (db.articles.some((a) => a.slug === art.slug && a.id !== art.id)) return 'That slug is already used.';
    const prev = db.articles.find((a) => a.id === art.id);
    if (prev && prev.content !== art.content) art.revisions = [...(prev.revisions || []), `${today()}: ${prev.title}`].slice(-20);
    update((d) => logActivity({ ...d, articles: d.articles.some((a) => a.id === art.id) ? d.articles.map((a) => a.id === art.id ? art : a) : [art, ...d.articles] }, `${kind === 'review' ? 'Review' : 'Article'} saved: ${art.title}`));
    setEditing(null); notify(`${kind === 'review' ? 'Review' : 'Article'} saved as ${art.status}.`);
  };
  const onFeaturedImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file || !editing) return;
    if (!file.type.startsWith('image/')) { notify('Only image files are allowed.'); return; }
    if (file.size > 8000000) { notify('Image is larger than 8 MB. Please use a smaller file.'); return; }
    // Auto-compress before saving: base64 rows must stay small or pages load slowly.
    compressImageFile(file).then(({ dataUrl, size, type }) => {
      const item: MediaFile = {
        id: uid(), name: file.name, folder: 'Blog Featured Images',
        alt: editing.title || file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
        size, type, dataUrl,
        uploadedAt: new Date().toISOString().slice(0, 10),
      };
      update((d) => logActivity({ ...d, media: [item, ...d.media] }, `Media uploaded: ${file.name}`));
      setEditing({ ...editing, featuredImage: dataUrl });
      notify('Featured image uploaded and added to the Media Library. Use only artwork you are authorized to use — never copied Amazon images.');
    }).catch((e) => notify(e instanceof Error ? e.message : 'Could not read that image file.'));
  };
  const fields = [
    { key: 'title', label: kind === 'review' ? 'Review Title' : 'Article Title', required: true },
    { key: 'slug', label: 'Slug (blank = from title)' },
    ...(kind === 'review' ? [{ key: 'bookSlug', label: 'Book Selection', type: 'select' as const, options: db.books.map((b) => b.slug) }] : []),
    { key: 'category', label: 'Category', required: true },
    { key: 'status', label: 'Status', type: 'select' as const, options: ['draft', 'published'] },
    { key: 'featuredImage', label: 'Featured Image URL or site path (e.g. /images/wildflower-floral-hoodie.jpg)', type: 'url' as const, placeholder: 'https://… or /images/… or upload below' },
    { key: 'excerpt', label: 'Excerpt / Introduction', type: 'textarea' as const, required: true, rows: 3 },
    {
      key: 'content',
      label: kind === 'review'
        ? 'Book Overview & Review (blank line = paragraph, ## = heading, [text](/page) = internal link)'
        : 'Main Content (blank line = paragraph, ## = heading, - = bullet, [text](/page) = internal link)',
      type: 'textarea' as const, required: true, rows: 12,
      // One-click internal links, fully editable in the content afterwards.
      insertLinks: [
        { label: 'T-Shirts page', snippet: '[our curated T-Shirts page](/t-shirts)' },
        { label: 'Collections', snippet: '[our best book collections](/collections)' },
        { label: 'Blog', snippet: '[the Blog](/blog)' },
        ...db.categories.map((c) => ({ label: c.name, snippet: `[${c.name}](/category/${c.slug})` })),
        ...db.books.filter((b) => b.slug).map((b) => ({ label: `Book: ${b.title}`, snippet: `[${b.title}](/books/${b.slug})` })),
        ...db.articles.filter((a) => a.kind === 'article' && a.slug && a.id !== editing?.id)
          .map((a) => ({ label: `Article: ${a.title}`, snippet: `[${a.title}](/articles/${a.slug})` })),
      ],
    },
    ...(kind === 'review' ? [
      { key: 'pros', label: 'Pros (one per line)', type: 'textarea' as const, rows: 4 },
      { key: 'cons', label: 'Cons (one per line)', type: 'textarea' as const, rows: 4 },
      { key: 'whoShouldBuy', label: 'Who Should Buy This Book?', type: 'textarea' as const, rows: 3 },
      { key: 'verdict', label: 'Editorial Verdict', type: 'textarea' as const, rows: 3 },
    ] : [
      { key: 'relatedBooks', label: 'Related Books (slugs, comma-separated)' },
      { key: 'relatedArticles', label: 'Related Articles (slugs, comma-separated)' },
    ]),
    { key: 'author', label: 'Author' },
    { key: 'date', label: 'Publication Date', type: 'date' as const },
    { key: 'seoTitle', label: 'SEO Title' },
    { key: 'metaDescription', label: 'Meta Description', type: 'textarea' as const, rows: 2 },
    { key: 'focusKeyword', label: 'Focus Keyword' },
    { key: 'pinTitle', label: 'Pinterest Pin Title' },
    { key: 'pinDescription', label: 'Pinterest Description', type: 'textarea' as const, rows: 2 },
    { key: 'pinImage', label: 'Pinterest Image URL (1000×1500 recommended)', type: 'url' as const },
  ];
  return (
    <div className="a-panel">
      <h2>{kind === 'review' ? 'Book Reviews' : 'Articles / Blog'}</h2>
      <p className="hint">{kind === 'review'
        ? 'Write original reviews only. Never fabricate personal experience or claim hands-on testing unless it actually happened. Affiliate disclosure is added automatically near the Amazon button.'
        : 'Original guides and collections. Schedule publishing is available only when a backend scheduler is connected; drafts stay private until published.'}</p>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <SearchBar value={q} onChange={setQ} placeholder={`Search ${kind}s…`} />
        <button className="a-btn" onClick={() => setEditing(blank())}>+ {kind === 'review' ? 'Write New Review' : 'Write New Article'}</button>
      </div>
      {editing && <div className="a-panel" style={{ background: '#171B24' }}>
        <h3 style={{ marginBottom: 8 }}>{db.articles.some((a) => a.id === editing.id) ? 'Edit' : 'New'} {kind === 'review' ? 'Review' : 'Article'}</h3>
        {editing.revisions?.length > 0 && <p className="hint">Revision history: {editing.revisions.join(' · ')}</p>}
        <EntityForm initial={{ ...editing }} externalValues={{ featuredImage: editing.featuredImage }} onCancel={() => setEditing(null)} saveLabel="Save" onSave={save} fields={fields} />
        <div className="a-form" style={{ marginTop: 6 }}>
          <div>
            <label>Or Upload Featured Image (max 1.5 MB, original/authorized artwork only)</label>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onFeaturedImageFile} />
          </div>
          {editing.featuredImage && (
            <div>
              <label>Current Featured Image</label>
              <div className="a-thumb" style={{ maxWidth: 220 }}><img src={editing.featuredImage} alt={editing.title || 'Featured image'} /></div>
            </div>
          )}
        </div>
        <div className="a-row" style={{ marginTop: 12 }}>
          <Link className="a-btn dark" href={kind === 'review' ? `/reviews/${editing.slug}` : `/articles/${editing.slug}`} target="_blank">Preview (published version)</Link>
        </div>
      </div>}
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Title</th><th>Category</th><th>Date</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{list.map((a) => (
          <tr key={a.id}><td><strong>{a.title}</strong><br /><small style={{ color: '#A0A6B2' }}>/{a.slug}</small></td>
            <td>{a.category}</td><td>{a.date}</td><td>{badge(a.status)}</td>
            <td><div className="a-row">
              <Link className="a-btn dark small" href={kind === 'review' ? `/reviews/${a.slug}` : `/articles/${a.slug}`} target="_blank">View</Link>
              <button className="a-btn dark small" onClick={() => setEditing({ ...a })}>Edit</button>
              <button className="a-btn dark small" onClick={() => { update((d) => ({ ...d, articles: d.articles.map((x) => x.id === a.id ? { ...x, status: x.status === 'published' ? 'draft' : 'published' } : x) })); notify(a.status === 'published' ? 'Moved to draft.' : 'Published.'); }}>{a.status === 'published' ? 'Unpublish' : 'Publish'}</button>
              <button className="a-btn danger small" onClick={() => confirm({ title: kind === 'review' ? 'Delete this review?' : 'Delete this article?', message: `“${a.title}” will be permanently deleted. This cannot be undone.`, onConfirm: () => { update((d) => ({ ...d, articles: d.articles.filter((x) => x.id !== a.id) })); notify('Deleted.'); } })}>Delete</button>
            </div></td></tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>Nothing here yet.</p>}
    </div>
  );
}

/* ---------------- Affiliate Links ---------------- */
export function AffiliateSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<AffiliateLink | null>(null);
  const blank = (): AffiliateLink => ({ id: uid(), bookName: '', asin: '', productUrl: '', specialLink: '', trackingId: db.settings.trackingId || '', bookSlug: db.books[0]?.slug || '', articleSlug: '', status: 'unchecked', lastChecked: '' });
  const clicksFor = (slug: string) => db.events.filter((e) => e.type === 'amazon_click' && db.books.find((b) => b.slug === slug)?.title === e.label).length;
  return (
    <div className="a-panel">
      <h2>Affiliate Links</h2>
      <p className="hint">Use only legitimate Amazon Special Links created in your Amazon Associates account. Never generate or modify links in ways Amazon prohibits. Clicks are not purchases or earnings.</p>
      <button className="a-btn" onClick={() => setEditing(blank())}>+ Add Affiliate Link</button>
      {editing && <div className="a-panel" style={{ background: '#171B24', marginTop: 18 }}>
        <EntityForm initial={{ ...editing }} onCancel={() => setEditing(null)} saveLabel="Save Link"
          onSave={(v) => {
            const link = { ...editing, ...v } as AffiliateLink;
            update((d) => {
              const books = d.books.map((b) => b.slug === link.bookSlug ? { ...b, affiliateLink: link.specialLink, amazonUrl: link.productUrl || b.amazonUrl } : b);
              return logActivity({ ...d, books, affiliateLinks: d.affiliateLinks.some((l) => l.id === link.id) ? d.affiliateLinks.map((l) => l.id === link.id ? link : l) : [link, ...d.affiliateLinks] }, `Affiliate link saved for ${link.bookName}`);
            });
            setEditing(null); notify('Affiliate link saved and assigned to the book.');
          }} fields={[
            { key: 'bookName', label: 'Book Name', required: true },
            { key: 'asin', label: 'Amazon ASIN' },
            { key: 'productUrl', label: 'Amazon Product URL', type: 'url' },
            { key: 'specialLink', label: 'Amazon Special Link', type: 'url', required: true },
            { key: 'trackingId', label: 'Tracking ID' },
            { key: 'bookSlug', label: 'Associated Book', type: 'select', options: db.books.map((b) => b.slug) },
            { key: 'articleSlug', label: 'Assign to Article (slug, optional)' },
            { key: 'status', label: 'Link Status', type: 'select', options: ['active', 'inactive', 'unchecked'] },
            { key: 'lastChecked', label: 'Last Checked Date', type: 'date' },
          ]} />
      </div>}
      <div className="a-table-wrap" style={{ marginTop: 18 }}><table className="a-table">
        <thead><tr><th>Book</th><th>ASIN</th><th>Tracking ID</th><th>Status</th><th>Last Checked</th><th>Outbound Clicks</th><th>Actions</th></tr></thead>
        <tbody>{db.affiliateLinks.map((l) => (
          <tr key={l.id}><td><strong>{l.bookName}</strong><br /><small style={{ color: '#A0A6B2' }}>{l.bookSlug}</small></td>
            <td>{l.asin || '—'}</td><td>{l.trackingId || '—'}</td><td>{badge(l.status)}</td><td>{l.lastChecked || 'Never'}</td>
            <td>{clicksFor(l.bookSlug)}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={async () => { await navigator.clipboard.writeText(l.specialLink); notify('Special Link copied.'); }}>Copy Link</button>
              <button className="a-btn dark small" onClick={() => setEditing({ ...l })}>Edit</button>
              <button className="a-btn dark small" onClick={() => {
                const hiding = l.status !== 'inactive';
                update((d) => ({ ...d,
                  affiliateLinks: d.affiliateLinks.map((x) => x.id === l.id ? { ...x, status: hiding ? 'inactive' as const : 'active' as const } : x),
                  books: d.books.map((b) => b.slug === l.bookSlug ? { ...b, affiliateLink: hiding ? '' : l.specialLink } : b) }));
                notify(hiding ? 'Link hidden: Amazon button removed from the book page.' : 'Link shown again on the book page.');
              }}>{l.status === 'inactive' ? 'Show' : 'Hide'}</button>
              <button className="a-btn dark small" onClick={() => {
                const ok = /^https:\/\/(www\.)?amazon\.[a-z.]+/i.test(l.specialLink);
                update((d) => ({ ...d, affiliateLinks: d.affiliateLinks.map((x) => x.id === l.id ? { ...x, status: ok ? 'active' : 'inactive', lastChecked: today() } : x) }));
                notify(ok ? 'Link format looks like an Amazon link; marked active. Full broken-link checks run server-side in production.' : 'This does not look like an Amazon link; marked inactive.');
              }}>Check Link</button>
              <button className="a-btn danger small" onClick={() => confirm({ title: 'Delete this affiliate link?', message: 'This affiliate link will be permanently deleted. This cannot be undone.', onConfirm: () => { update((d) => ({ ...d, affiliateLinks: d.affiliateLinks.filter((x) => x.id !== l.id) })); notify('Link deleted.'); } })}>Delete</button>
            </div></td></tr>))}
        </tbody></table></div>
      {!db.affiliateLinks.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>No affiliate links yet. Add your first legitimate Amazon Special Link after Associates approval.</p>}
      <p className="hint" style={{ marginTop: 16 }}>Total outbound clicks recorded: {db.events.filter((e) => e.type === 'amazon_click').length}. Confirmed purchases and earnings appear only in your Amazon Associates reports.</p>
    </div>
  );
}

/* ---------------- Pinterest ---------------- */
export function PinterestSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Pin | null>(null);
  const [newBoard, setNewBoard] = useState('');
  const blank = (): Pin => ({ id: uid(), title: '', description: '', imageUrl: '', destinationUrl: '', board: db.boards[0] || '', articleSlug: '', bookSlug: '', status: 'draft' });
  return (
    <div className="a-panel">
      <h2>Pinterest Manager</h2>
      <p className="hint">Plan pins here (1000 × 1500 px, vertical 2:3). Pins are <strong>not</strong> published automatically — publish them yourself on Pinterest, or connect the official Pinterest API with authorization later. Remember affiliate disclosure on destination pages.</p>
      <div className="a-row">
        <button className="a-btn" onClick={() => setEditing(blank())}>+ Create New Pin</button>
        <input className="a-search" style={{ marginLeft: 0 }} value={newBoard} onChange={(e) => setNewBoard(e.target.value)} placeholder="New board name" aria-label="New board name" />
        <button className="a-btn dark" onClick={() => { if (!newBoard.trim()) return; update((d) => ({ ...d, boards: [...d.boards, newBoard.trim()] })); setNewBoard(''); notify('Board added.'); }}>Add Board</button>
      </div>
      <div style={{ marginTop: 14 }}>
        <p className="hint">Boards (rename or delete here; deleting a board does not delete pins):</p>
        <div className="a-row" style={{ flexWrap: 'wrap' }}>
          {db.boards.map((board) => (
            <span key={board} className="a-badge" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
              {board}
              <button className="a-btn dark small" onClick={() => {
                const name = window.prompt('Rename board', board)?.trim();
                if (!name || name === board) return;
                if (db.boards.includes(name)) { notify('That board name already exists.'); return; }
                update((d) => ({ ...d, boards: d.boards.map((x) => x === board ? name : x),
                  pins: d.pins.map((x) => x.board === board ? { ...x, board: name } : x) }));
                notify(`Board renamed to ${name}.`);
              }}>Rename</button>
              <button className="a-btn danger small" onClick={() => confirm({ title: 'Delete this board?', message: `“${board}” will be removed from the board list. Pins on it are kept.`, onConfirm: () => { update((d) => ({ ...d, boards: d.boards.filter((x) => x !== board) })); notify('Board deleted.'); } })}>Delete</button>
            </span>
          ))}
        </div>
      </div>
      {editing && <div className="a-panel" style={{ background: '#171B24', marginTop: 8 }}>
        <EntityForm initial={{ ...editing }} onCancel={() => setEditing(null)} saveLabel="Save Pin Draft"
          onSave={(v) => {
            const pin = { ...editing, ...v } as Pin;
            update((d) => ({ ...d, pins: d.pins.some((p) => p.id === pin.id) ? d.pins.map((p) => p.id === pin.id ? pin : p) : [pin, ...d.pins] }));
            setEditing(null); notify('Pin saved.');
          }} fields={[
            { key: 'title', label: 'Pin Title', required: true },
            { key: 'board', label: 'Related Board', type: 'select', options: db.boards },
            { key: 'description', label: 'Pin Description', type: 'textarea', required: true },
            { key: 'imageUrl', label: 'Pin Image URL (1000×1500)', type: 'url' },
            { key: 'destinationUrl', label: 'Destination Website URL', type: 'url', required: true },
            { key: 'articleSlug', label: 'Associated Article (slug)' },
            { key: 'bookSlug', label: 'Associated Book (slug)' },
            { key: 'status', label: 'Status', type: 'select', options: ['draft', 'published'] },
          ]} />
      </div>}
      <div className="a-cards" style={{ marginTop: 20 }}>
        {db.pins.map((p) => (
          <div className="a-card" key={p.id}>
            <div className="a-thumb" style={{ aspectRatio: '2/3' }}>{p.imageUrl ? <img src={p.imageUrl} alt={p.title} /> : '📌 1000×1500'}</div>
            <h3 style={{ margin: '14px 0 6px', fontSize: 17 }}>{p.title}</h3>
            <p style={{ color: '#A0A6B2', fontSize: 14 }}>{p.description}</p>
            <p style={{ margin: '10px 0' }}>{badge(p.status)} <span className="a-badge">{p.board}</span></p>
            <div className="a-row">
              <button className="a-btn dark small" onClick={async () => { await navigator.clipboard.writeText(`${p.title}\n${p.description}\n${p.destinationUrl}`); notify('Pin content copied.'); }}>Copy Pin Content</button>
              <button className="a-btn dark small" onClick={() => setEditing({ ...p })}>Edit</button>
              <button className="a-btn dark small" onClick={() => { update((d) => ({ ...d, pins: d.pins.map((x) => x.id === p.id ? { ...x, status: x.status === 'published' ? 'draft' : 'published' } : x) })); notify(p.status === 'published' ? 'Pin marked as draft.' : 'Pin marked as published (published by you on Pinterest).'); }}>{p.status === 'published' ? 'Mark Draft' : 'Mark Published'}</button>
              <button className="a-btn danger small" onClick={() => confirm({ title: 'Delete this pin?', message: 'This pin draft will be permanently deleted. This cannot be undone.', onConfirm: () => { update((d) => ({ ...d, pins: d.pins.filter((x) => x.id !== p.id) })); notify('Pin deleted.'); } })}>Delete</button>
            </div>
          </div>
        ))}
      </div>
      {!db.pins.length && <p style={{ color: '#A0A6B2' }}>No pins planned yet. Create your first pin draft above.</p>}
    </div>
  );
}

/* ---------------- T-Shirts (stored in site_settings JSON, key 'tshirts') ---------------- */
export function TShirtsSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState(''); const [editing, setEditing] = useState<TShirt | null>(null);
  const list = [...db.tshirts]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
    .filter((x) => x.title.toLowerCase().includes(q.toLowerCase()));
  const womenCount = db.tshirts.filter((x) => audienceMatches(x.audience, 'women')).length;
  const menCount = db.tshirts.filter((x) => audienceMatches(x.audience, 'men')).length;
  const atCap = womenCount >= MAX_TSHIRTS && menCount >= MAX_TSHIRTS;
  const blank = (): TShirt => ({
    id: uid(), title: '', description: '', imageUrl: '', affiliateLink: '',
    status: 'draft', sortOrder: db.tshirts.length + 1, audience: 'women',
  });
  const save = (v: Record<string, unknown>) => {
    const tee = { ...(editing as TShirt), ...v, sortOrder: Number(v.sortOrder) || 0,
      audience: normalizeAudience(String(v.audience || '')) } as TShirt;
    for (const page of ['women', 'men'] as const) {
      if (!audienceMatches(tee.audience, page)) continue;
      const audienceCount = db.tshirts.filter((x) => x.id !== tee.id && audienceMatches(x.audience, page)).length;
      if (audienceCount >= MAX_TSHIRTS) return `Maximum ${MAX_TSHIRTS} T-shirts on the ${page === 'men' ? 'Men' : 'Women'} page. Delete or replace an existing design first.`;
    }
    if (tee.affiliateLink) {
      let ok = false;
      try {
        const u = new URL(tee.affiliateLink);
        ok = /(^|\.)amazon\.com$/i.test(u.hostname) && u.searchParams.has('tag');
      } catch { ok = false; }
      if (!ok) return 'Affiliate link must be a full amazon.com SiteStripe Special Link containing tag= (your Associates ID).';
    }
    if (tee.status === 'published' && !tee.affiliateLink) {
      return 'Add the Amazon affiliate Special Link before publishing, or save as draft.';
    }
    update((d) => logActivity({
      ...d,
      tshirts: d.tshirts.some((x) => x.id === tee.id)
        ? d.tshirts.map((x) => x.id === tee.id ? tee : x)
        : [...d.tshirts, tee],
    }, `T-Shirt saved: ${tee.title}`));
    setEditing(null); notify(`T-Shirt saved as ${tee.status}: ${tee.title}`);
  };
  const onImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file || !editing) return;
    if (!file.type.startsWith('image/')) { notify('Only image files are allowed.'); return; }
    if (file.size > 8000000) { notify('Image is larger than 8 MB. Please use a smaller file.'); return; }
    // Auto-compress before saving: base64 rows must stay small or pages load slowly.
    compressImageFile(file).then(({ dataUrl, size, type }) => {
      const item: MediaFile = {
        id: uid(), name: file.name, folder: 'Website Assets',
        alt: editing.title || file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
        size, type, dataUrl,
        uploadedAt: new Date().toISOString().slice(0, 10),
      };
      update((d) => logActivity({ ...d, media: [item, ...d.media] }, `Media uploaded: ${file.name}`));
      setEditing({ ...editing, imageUrl: dataUrl });
      notify('Design image uploaded and added to the Media Library. Use only artwork you are authorized to use — never copied Amazon images.');
    }).catch((e) => notify(e instanceof Error ? e.message : 'Could not read that image file.'));
  };
  return (
    <div className="a-panel">
      <h2>T-Shirts</h2>
      <p className="hint">
        Women page: {womenCount}/{MAX_TSHIRTS} designs. Men page: {menCount}/{MAX_TSHIRTS} designs.
        Real designs only, with a legitimate Amazon SiteStripe Special Link containing your tag=.
        No prices or ratings are shown. Stored in site settings — no extra setup needed.
      </p>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <SearchBar value={q} onChange={setQ} placeholder="Search T-shirts…" />
        <button className="a-btn" disabled={atCap}
          onClick={() => atCap
            ? notify(`Both T-shirt pages are full (${MAX_TSHIRTS} each). Delete or replace an existing design first.`)
            : setEditing(blank())}>
          + Add New T-Shirt
        </button>
        {atCap && <span className="a-badge amber">Both pages full — {MAX_TSHIRTS} each</span>}
      </div>
      {editing && (
        <div className="a-panel" style={{ background: '#171B24' }}>
          <h3 style={{ marginBottom: 8 }}>{db.tshirts.some((x) => x.id === editing.id) ? 'Edit T-Shirt' : 'Add New T-Shirt'}</h3>
          <EntityForm initial={{ ...editing }} externalValues={{ imageUrl: editing.imageUrl }} onCancel={() => setEditing(null)} saveLabel="Save T-Shirt"
            onSave={(v) => save(v)} fields={[
              { key: 'title', label: 'T-Shirt Title', required: true },
              { key: 'description', label: 'Short Description', type: 'textarea', rows: 3, required: true },
              { key: 'imageUrl', label: 'Design Image URL (original/authorized artwork only)', placeholder: 'https://… or upload below' },
              { key: 'affiliateLink', label: 'Amazon Affiliate Special Link (must contain tag=)', type: 'url', placeholder: 'https://www.amazon.com/…&tag=yourtag-20' },
              { key: 'audience', label: 'Audience Page', type: 'select', options: [{ value: 'women', label: 'Women' }, { value: 'men', label: 'Men' }, { value: 'both', label: 'Both (Women & Men)' }] },
              { key: 'searchKeywords', label: 'Search Keywords (extra words customers may type, comma separated)', placeholder: 'e.g. wildflower, cottagecore, gift for mom' },
              { key: 'status', label: 'Publication Status', type: 'select', options: ['draft', 'published'] },
              { key: 'sortOrder', label: 'Sort Order (1 = first)', type: 'number' },
            ]} />
          <div className="a-form" style={{ marginTop: 6 }}>
            <div>
              <label>Or Upload Design Image (max 1.5 MB)</label>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onImageFile} />
            </div>
            {editing.imageUrl && (
              <div>
                <label>Current Image</label>
                <div className="a-thumb" style={{ maxWidth: 180 }}><img src={editing.imageUrl} alt={editing.title || 'T-Shirt design'} /></div>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Design</th><th>Title</th><th>Audience</th><th>Order</th><th>Status</th><th>Amazon Link</th><th>Actions</th></tr></thead>
        <tbody>{list.map((tee) => (
          <tr key={tee.id}>
            <td><div className="a-cover">{tee.imageUrl ? <img src={tee.imageUrl} alt="" /> : '👕'}</div></td>
            <td><strong>{tee.title}</strong><br /><small style={{ color: '#A0A6B2' }}>{tee.description}</small></td>
            <td>{audienceLabel(tee.audience)}</td>
            <td>{tee.sortOrder}</td><td>{badge(tee.status)}</td>
            <td>{tee.affiliateLink ? badge('active') : <span className="a-badge amber">No link yet</span>}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => setEditing({ ...tee, audience: normalizeAudience(tee.audience) })}>Edit</button>
              <button className="a-btn dark small" onClick={() => {
                if (tee.status !== 'published' && !tee.affiliateLink) { notify('Add the Amazon affiliate Special Link before publishing.'); return; }
                update((d) => ({ ...d, tshirts: d.tshirts.map((x) => x.id === tee.id ? { ...x, status: x.status === 'published' ? 'draft' as const : 'published' as const } : x) }));
                notify(tee.status === 'published' ? 'T-Shirt unpublished.' : 'T-Shirt published.');
              }}>{tee.status === 'published' ? 'Unpublish' : 'Publish'}</button>
              <button className="a-btn danger small" onClick={() => confirm({
                title: 'Delete this T-Shirt?',
                message: `“${tee.title}” will be permanently deleted. This cannot be undone.`,
                onConfirm: () => { update((d) => ({ ...d, tshirts: d.tshirts.filter((x) => x.id !== tee.id) })); notify('T-Shirt deleted.'); },
              })}>Delete</button>
            </div></td>
          </tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>
        No T-shirts yet. Add your first real design with its Amazon SiteStripe link — the public page shows an honest empty state until one is published.
      </p>}
    </div>
  );
}

/* ---------------- Hoodies (stored in site_settings JSON, key 'hoodies') ---------------- */
export function HoodiesSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState(''); const [editing, setEditing] = useState<TShirt | null>(null);
  const list = [...db.hoodies]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
    .filter((x) => x.title.toLowerCase().includes(q.toLowerCase()));
  const atCap = db.hoodies.length >= MAX_TSHIRTS;
  const blank = (): TShirt => ({
    id: uid(), title: '', description: '', imageUrl: '', affiliateLink: '',
    status: 'draft', sortOrder: db.hoodies.length + 1, audience: 'women',
  });
  const save = (v: Record<string, unknown>) => {
    const hoodie = { ...(editing as TShirt), ...v, sortOrder: Number(v.sortOrder) || 0, audience: normalizeAudience(String(v.audience || '')) } as TShirt;
    const isNew = !db.hoodies.some((x) => x.id === hoodie.id);
    if (isNew && atCap) return `Maximum ${MAX_TSHIRTS} Hoodies on one page. Delete or replace an existing design first.`;
    if (hoodie.affiliateLink) {
      let ok = false;
      try {
        const u = new URL(hoodie.affiliateLink);
        ok = /(^|\.)amazon\.com$/i.test(u.hostname) && u.searchParams.has('tag');
      } catch { ok = false; }
      if (!ok) return 'Affiliate link must be a full amazon.com SiteStripe Special Link containing tag= (your Associates ID).';
    }
    if (hoodie.status === 'published' && !hoodie.affiliateLink) {
      return 'Add the Amazon affiliate Special Link before publishing, or save as draft.';
    }
    update((d) => logActivity({
      ...d,
      hoodies: d.hoodies.some((x) => x.id === hoodie.id)
        ? d.hoodies.map((x) => x.id === hoodie.id ? hoodie : x)
        : [...d.hoodies, hoodie].slice(0, MAX_TSHIRTS),
    }, `Hoodie saved: ${hoodie.title}`));
    setEditing(null); notify(`Hoodie saved as ${hoodie.status}: ${hoodie.title}`);
  };
  const onImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file || !editing) return;
    if (!file.type.startsWith('image/')) { notify('Only image files are allowed.'); return; }
    if (file.size > 8000000) { notify('Image is larger than 8 MB. Please use a smaller file.'); return; }
    // Auto-compress before saving: base64 rows must stay small or pages load slowly.
    compressImageFile(file).then(({ dataUrl, size, type }) => {
      const item: MediaFile = {
        id: uid(), name: file.name, folder: 'Website Assets',
        alt: editing.title || file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
        size, type, dataUrl,
        uploadedAt: new Date().toISOString().slice(0, 10),
      };
      update((d) => logActivity({ ...d, media: [item, ...d.media] }, `Media uploaded: ${file.name}`));
      setEditing({ ...editing, imageUrl: dataUrl });
      notify('Design image uploaded and added to the Media Library. Use only artwork you are authorized to use — never copied Amazon images.');
    }).catch((e) => notify(e instanceof Error ? e.message : 'Could not read that image file.'));
  };
  return (
    <div className="a-panel">
      <h2>Hoodies</h2>
      <p className="hint">
        One page, maximum {MAX_TSHIRTS} designs ({db.hoodies.length}/{MAX_TSHIRTS} added).
        Real designs only, with a legitimate Amazon SiteStripe Special Link containing your tag=.
        No prices or ratings are shown. Stored in site settings — no extra setup needed.
      </p>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <SearchBar value={q} onChange={setQ} placeholder="Search Hoodies…" />
        <button className="a-btn" disabled={atCap}
          onClick={() => atCap
            ? notify(`Maximum ${MAX_TSHIRTS} Hoodies reached. Delete or replace an existing design first.`)
            : setEditing(blank())}>
          + Add New Hoodie
        </button>
        {atCap && <span className="a-badge amber">Page full — {MAX_TSHIRTS}/{MAX_TSHIRTS}</span>}
      </div>
      {editing && (
        <div className="a-panel" style={{ background: '#171B24' }}>
          <h3 style={{ marginBottom: 8 }}>{db.hoodies.some((x) => x.id === editing.id) ? 'Edit Hoodie' : 'Add New Hoodie'}</h3>
          <EntityForm initial={{ ...editing }} externalValues={{ imageUrl: editing.imageUrl }} onCancel={() => setEditing(null)} saveLabel="Save Hoodie"
            onSave={(v) => save(v)} fields={[
              { key: 'title', label: 'Hoodie Title', required: true },
              { key: 'description', label: 'Short Description', type: 'textarea', rows: 3, required: true },
              { key: 'imageUrl', label: 'Design Image URL (original/authorized artwork only)', placeholder: 'https://… or upload below' },
              { key: 'affiliateLink', label: 'Amazon Affiliate Special Link (must contain tag=)', type: 'url', placeholder: 'https://www.amazon.com/…&tag=yourtag-20' },
              { key: 'audience', label: 'Audience Page', type: 'select', options: [{ value: 'women', label: 'Women' }, { value: 'men', label: 'Men' }, { value: 'both', label: 'Both (Women & Men)' }] },
              { key: 'searchKeywords', label: 'Search Keywords (extra words customers may type, comma separated)', placeholder: 'e.g. wildflower, cottagecore, gift for mom' },
              { key: 'status', label: 'Publication Status', type: 'select', options: ['draft', 'published'] },
              { key: 'sortOrder', label: 'Sort Order (1 = first)', type: 'number' },
            ]} />
          <div className="a-form" style={{ marginTop: 6 }}>
            <div>
              <label>Or Upload Design Image (max 1.5 MB)</label>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onImageFile} />
            </div>
            {editing.imageUrl && (
              <div>
                <label>Current Image</label>
                <div className="a-thumb" style={{ maxWidth: 180 }}><img src={editing.imageUrl} alt={editing.title || 'Hoodie design'} /></div>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Design</th><th>Title</th><th>Audience</th><th>Order</th><th>Status</th><th>Amazon Link</th><th>Actions</th></tr></thead>
        <tbody>{list.map((hoodie) => (
          <tr key={hoodie.id}>
            <td><div className="a-cover">{hoodie.imageUrl ? <img src={hoodie.imageUrl} alt="" /> : '🧥'}</div></td>
            <td><strong>{hoodie.title}</strong><br /><small style={{ color: '#A0A6B2' }}>{hoodie.description}</small></td>
            <td>{audienceLabel(hoodie.audience)}</td>
            <td>{hoodie.sortOrder}</td><td>{badge(hoodie.status)}</td>
            <td>{hoodie.affiliateLink ? badge('active') : <span className="a-badge amber">No link yet</span>}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => setEditing({ ...hoodie, audience: normalizeAudience(hoodie.audience) })}>Edit</button>
              <button className="a-btn dark small" onClick={() => {
                if (hoodie.status !== 'published' && !hoodie.affiliateLink) { notify('Add the Amazon affiliate Special Link before publishing.'); return; }
                update((d) => ({ ...d, hoodies: d.hoodies.map((x) => x.id === hoodie.id ? { ...x, status: x.status === 'published' ? 'draft' as const : 'published' as const } : x) }));
                notify(hoodie.status === 'published' ? 'Hoodie unpublished.' : 'Hoodie published.');
              }}>{hoodie.status === 'published' ? 'Unpublish' : 'Publish'}</button>
              <button className="a-btn danger small" onClick={() => confirm({
                title: 'Delete this Hoodie?',
                message: `“${hoodie.title}” will be permanently deleted. This cannot be undone.`,
                onConfirm: () => { update((d) => ({ ...d, hoodies: d.hoodies.filter((x) => x.id !== hoodie.id) })); notify('Hoodie deleted.'); },
              })}>Delete</button>
            </div></td>
          </tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>
        No Hoodies yet. Add your first real design with its Amazon SiteStripe link — the public page shows an honest empty state until one is published.
      </p>}
    </div>
  );
}

/* ---------------- Coloring Supplies (site_settings JSON, key 'supplies') ---------------- */
export function SuppliesSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState(''); const [editing, setEditing] = useState<Supply | null>(null);
  const list = [...db.supplies]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
    .filter((x) => x.title.toLowerCase().includes(q.toLowerCase()));
  const counts = SUPPLY_CATEGORIES.map((c) => ({ ...c, n: db.supplies.filter((x) => x.category === c.slug).length }));
  const atCap = counts.every((c) => c.n >= MAX_SUPPLIES_PER_CATEGORY);
  const blank = (): Supply => ({
    id: uid(), title: '', description: '', imageUrl: '', affiliateLink: '',
    status: 'draft', sortOrder: db.supplies.length + 1, category: 'tote-bags',
  });
  const save = (v: Record<string, unknown>) => {
    const cats = SUPPLY_CATEGORIES.map((c) => c.slug) as string[];
    const item = { ...(editing as Supply), ...v, sortOrder: Number(v.sortOrder) || 0,
      category: (cats.includes(String(v.category)) ? v.category : 'tote-bags') as SupplyCategory } as Supply;
    const catCount = db.supplies.filter((x) => x.id !== item.id && x.category === item.category).length;
    if (catCount >= MAX_SUPPLIES_PER_CATEGORY) return `Maximum ${MAX_SUPPLIES_PER_CATEGORY} items on the ${supplyCategoryLabel(item.category)} page. Delete or replace an existing item first.`;
    if (item.affiliateLink) {
      let ok = false;
      try {
        const u = new URL(item.affiliateLink);
        ok = /(^|\.)amazon\.com$/i.test(u.hostname) && u.searchParams.has('tag');
      } catch { ok = false; }
      if (!ok) return 'Affiliate link must be a full amazon.com SiteStripe Special Link containing tag= (your Associates ID).';
    }
    if (item.status === 'published' && !item.affiliateLink) {
      return 'Add the Amazon affiliate Special Link before publishing, or save as draft.';
    }
    update((d) => logActivity({
      ...d,
      supplies: d.supplies.some((x) => x.id === item.id)
        ? d.supplies.map((x) => x.id === item.id ? item : x)
        : [...d.supplies, item],
    }, `Coloring Supply saved: ${item.title}`));
    setEditing(null); notify(`Supply saved as ${item.status}: ${item.title}`);
  };
  const onImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file || !editing) return;
    if (!file.type.startsWith('image/')) { notify('Only image files are allowed.'); return; }
    if (file.size > 8000000) { notify('Image is larger than 8 MB. Please use a smaller file.'); return; }
    // Auto-compress before saving: base64 rows must stay small or pages load slowly.
    compressImageFile(file).then(({ dataUrl, size, type }) => {
      const media: MediaFile = {
        id: uid(), name: file.name, folder: 'Website Assets',
        alt: editing.title || file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
        size, type, dataUrl,
        uploadedAt: new Date().toISOString().slice(0, 10),
      };
      update((d) => logActivity({ ...d, media: [media, ...d.media] }, `Media uploaded: ${file.name}`));
      setEditing({ ...editing, imageUrl: dataUrl });
      notify('Artwork uploaded and added to the Media Library. Use only artwork you are authorized to use — never copied Amazon images.');
    }).catch((e) => notify(e instanceof Error ? e.message : 'Could not read that image file.'));
  };
  return (
    <div className="a-panel">
      <h2>Coloring Supplies</h2>
      <p className="hint">
        {counts.map((c) => `${c.label}: ${c.n}/${MAX_SUPPLIES_PER_CATEGORY}`).join(' · ')}.
        Main page lists all supplies together, tote bags first. Real items only, with a legitimate
        Amazon SiteStripe Special Link containing your tag=. No prices or ratings are shown.
      </p>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <SearchBar value={q} onChange={setQ} placeholder="Search supplies…" />
        <button className="a-btn" disabled={atCap}
          onClick={() => atCap
            ? notify(`All supply categories are full (${MAX_SUPPLIES_PER_CATEGORY} each). Delete or replace an existing item first.`)
            : setEditing(blank())}>
          + Add New Supply
        </button>
        {atCap && <span className="a-badge amber">All categories full</span>}
      </div>
      {editing && (
        <div className="a-panel" style={{ background: '#171B24' }}>
          <h3 style={{ marginBottom: 8 }}>{db.supplies.some((x) => x.id === editing.id) ? 'Edit Supply' : 'Add New Supply'}</h3>
          <EntityForm initial={{ ...editing }} externalValues={{ imageUrl: editing.imageUrl }} onCancel={() => setEditing(null)} saveLabel="Save Supply"
            onSave={(v) => save(v)} fields={[
              { key: 'title', label: 'Supply Title', required: true },
              { key: 'description', label: 'Short Description', type: 'textarea', rows: 3, required: true },
              { key: 'imageUrl', label: 'Artwork Image URL (original/authorized artwork only)', placeholder: 'https://… or upload below' },
              { key: 'affiliateLink', label: 'Amazon Affiliate Special Link (must contain tag=)', type: 'url', placeholder: 'https://www.amazon.com/…&tag=yourtag-20' },
              { key: 'category', label: 'Category (tote-bags / mugs / plush-gifts / colored-pencils / markers / gel-pens)', type: 'select', options: SUPPLY_CATEGORIES.map((c) => c.slug) },
              { key: 'searchKeywords', label: 'Search Keywords (extra words customers may type, comma separated)', placeholder: 'e.g. wildflower, cottagecore, gift for mom' },
              { key: 'status', label: 'Publication Status', type: 'select', options: ['draft', 'published'] },
              { key: 'sortOrder', label: 'Sort Order (1 = first)', type: 'number' },
            ]} />
          <div className="a-form" style={{ marginTop: 6 }}>
            <div>
              <label>Or Upload Artwork Image (max 1.5 MB)</label>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onImageFile} />
            </div>
            {editing.imageUrl && (
              <div>
                <label>Current Image</label>
                <div className="a-thumb" style={{ maxWidth: 180 }}><img src={editing.imageUrl} alt={editing.title || 'Supply artwork'} /></div>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Artwork</th><th>Title</th><th>Category</th><th>Order</th><th>Status</th><th>Amazon Link</th><th>Actions</th></tr></thead>
        <tbody>{list.map((item) => (
          <tr key={item.id}>
            <td><div className="a-cover">{item.imageUrl ? <img src={item.imageUrl} alt="" /> : '🎨'}</div></td>
            <td><strong>{item.title}</strong><br /><small style={{ color: '#A0A6B2' }}>{item.description}</small></td>
            <td>{supplyCategoryLabel(item.category)}</td>
            <td>{item.sortOrder}</td><td>{badge(item.status)}</td>
            <td>{item.affiliateLink ? badge('active') : <span className="a-badge amber">No link yet</span>}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => setEditing({ ...item })}>Edit</button>
              <button className="a-btn dark small" onClick={() => {
                if (item.status !== 'published' && !item.affiliateLink) { notify('Add the Amazon affiliate Special Link before publishing.'); return; }
                update((d) => ({ ...d, supplies: d.supplies.map((x) => x.id === item.id ? { ...x, status: x.status === 'published' ? 'draft' as const : 'published' as const } : x) }));
                notify(item.status === 'published' ? 'Supply unpublished.' : 'Supply published.');
              }}>{item.status === 'published' ? 'Unpublish' : 'Publish'}</button>
              <button className="a-btn danger small" onClick={() => confirm({
                title: 'Delete this Supply?',
                message: `“${item.title}” will be permanently deleted. This cannot be undone.`,
                onConfirm: () => { update((d) => ({ ...d, supplies: d.supplies.filter((x) => x.id !== item.id) })); notify('Supply deleted.'); },
              })}>Delete</button>
            </div></td>
          </tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>
        No supplies yet. Add your first real item with its Amazon SiteStripe link — the public page shows an honest empty state until one is published.
      </p>}
    </div>
  );
}
