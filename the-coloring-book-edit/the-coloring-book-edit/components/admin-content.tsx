'use client';
import Link from 'next/link';
import { useState } from 'react';
import { DB, Book, Article, Category, MediaFile, uid, slugify, hiddenCategorySlugs } from '@/lib/types';
import { CAPYBARA_KINDS, MAX_CAPYBARA_PER_KIND, capybaraKindLabel, type CapybaraProduct } from '@/lib/capybara-products';
import { logActivity } from '@/lib/store';
import { compressImageFile } from '@/lib/image';
import { displayArticleCategory } from '@/lib/article-category';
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

/* ---------------- Articles / Blog ----------------
 * The separate Book Reviews management section was removed (owner
 * decision 2026-12-12); the public /reviews page still shows guides
 * from these articles. */
export function ArticlesSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState(''); const [editing, setEditing] = useState<Article | null>(null);
  const list = db.articles.filter((a) => a.kind === 'article' && `${a.title} ${a.category}`.toLowerCase().includes(q.toLowerCase()));
  const blank = (): Article => ({ id: uid(), title: '', slug: '', category: 'Guides', featuredImage: '', excerpt: '', content: '', relatedBooks: '', relatedArticles: '', seoTitle: '', metaDescription: '', focusKeyword: '', pinTitle: '', pinDescription: '', pinImage: '', date: today(), author: 'The Coloring Book Edit', status: 'draft', kind: 'article', bookSlug: '', pros: '', cons: '', whoShouldBuy: '', verdict: '', revisions: [] });
  const save = (v: Record<string, unknown>) => {
    const art = { ...(editing as Article), ...v } as Article;
    art.slug = slugify(String(v.slug || v.title));
    if (db.articles.some((a) => a.slug === art.slug && a.id !== art.id)) return 'That slug is already used.';
    const prev = db.articles.find((a) => a.id === art.id);
    if (prev && prev.content !== art.content) art.revisions = [...(prev.revisions || []), `${today()}: ${prev.title}`].slice(-20);
    update((d) => logActivity({ ...d, articles: d.articles.some((a) => a.id === art.id) ? d.articles.map((a) => a.id === art.id ? art : a) : [art, ...d.articles] }, `Article saved: ${art.title}`));
    setEditing(null); notify(`Article saved as ${art.status}.`);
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
  /* Category options: "Guides" plus any non-legacy categories already in
   * use. Legacy labels from the removed T-Shirts/Hoodies/Supplies
   * sections are shown as "Guides" (see lib/article-category.ts). */
  const categoryOptions = [...new Set(['Guides', ...db.articles.map((a) => displayArticleCategory(a.category))])];
  const fields = [
    { key: 'title', label: 'Article Title', required: true },
    { key: 'slug', label: 'Slug (blank = from title)' },
    { key: 'category', label: 'Category', required: true, type: 'select' as const, options: categoryOptions },
    { key: 'status', label: 'Status', type: 'select' as const, options: ['draft', 'published'] },
    { key: 'featuredImage', label: 'Featured Image URL or site path (e.g. /images/floral-coloring-book.jpg)', type: 'url' as const, placeholder: 'https://… or /images/… or upload below' },
    { key: 'excerpt', label: 'Excerpt / Introduction', type: 'textarea' as const, required: true, rows: 3 },
    {
      key: 'content',
      label: 'Main Content (blank line = paragraph, ## = heading, - = bullet, [text](/page) = internal link)',
      type: 'textarea' as const, required: true, rows: 12,
      // One-click internal links, fully editable in the content afterwards.
      insertLinks: [
        { label: 'T-Shirt shop (WildWay Prints)', snippet: '[our T-Shirt shop, WildWay Prints](https://wildwayprints.com/)' },
        { label: 'Collections', snippet: '[our best book collections](/collections)' },
        { label: 'Blog', snippet: '[the Blog](/blog)' },
        ...db.categories.map((c) => ({ label: c.name, snippet: `[${c.name}](/category/${c.slug})` })),
        ...db.books.filter((b) => b.slug).map((b) => ({ label: `Book: ${b.title}`, snippet: `[${b.title}](/books/${b.slug})` })),
        ...db.articles.filter((a) => a.kind === 'article' && a.slug && a.id !== editing?.id)
          .map((a) => ({ label: `Article: ${a.title}`, snippet: `[${a.title}](/articles/${a.slug})` })),
      ],
    },
    { key: 'relatedBooks', label: 'Related Books (slugs, comma-separated)' },
    { key: 'relatedArticles', label: 'Related Articles (slugs, comma-separated)' },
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
      <h2>Articles / Blog</h2>
      <p className="hint">Original guides and collections. Schedule publishing is available only when a backend scheduler is connected; drafts stay private until published. Never fabricate personal experience or claim hands-on testing unless it actually happened.</p>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <SearchBar value={q} onChange={setQ} placeholder="Search articles…" />
        <button className="a-btn" onClick={() => setEditing(blank())}>+ Write New Article</button>
      </div>
      {editing && <div className="a-panel" style={{ background: '#171B24' }}>
        <h3 style={{ marginBottom: 8 }}>{db.articles.some((a) => a.id === editing.id) ? 'Edit Article' : 'New Article'}</h3>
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
          <Link className="a-btn dark" href={`/articles/${editing.slug}`} target="_blank">Preview (published version)</Link>
        </div>
      </div>}
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Title</th><th>Category</th><th>Date</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{list.map((a) => (
          <tr key={a.id}><td><strong>{a.title}</strong><br /><small style={{ color: '#A0A6B2' }}>/{a.slug}</small></td>
            <td>{displayArticleCategory(a.category)}</td><td>{a.date}</td><td>{badge(a.status)}</td>
            <td><div className="a-row">
              <Link className="a-btn dark small" href={`/articles/${a.slug}`} target="_blank">View</Link>
              <button className="a-btn dark small" onClick={() => setEditing({ ...a, category: displayArticleCategory(a.category) })}>Edit</button>
              <button className="a-btn dark small" onClick={() => { update((d) => ({ ...d, articles: d.articles.map((x) => x.id === a.id ? { ...x, status: x.status === 'published' ? 'draft' : 'published' } : x) })); notify(a.status === 'published' ? 'Moved to draft.' : 'Published.'); }}>{a.status === 'published' ? 'Unpublish' : 'Publish'}</button>
              <button className="a-btn danger small" onClick={() => confirm({ title: 'Delete this article?', message: `“${a.title}” will be permanently deleted. This cannot be undone.`, onConfirm: () => { update((d) => ({ ...d, articles: d.articles.filter((x) => x.id !== a.id) })); notify('Deleted.'); } })}>Delete</button>
            </div></td></tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>Nothing here yet.</p>}
    </div>
  );
}

/* ---------------- Capybara Collection (site_settings JSON, key 'capybaraProducts') ----------------
 * Owner decision 2026-12-12: T-Shirts/Hoodies/Supplies admin sections
 * were removed. Capybara designs from Hoodies/Supplies appear here
 * pre-migrated (lib/capybara-products.ts); the first save persists
 * 'capybaraProducts' and deletes the legacy settings keys (see
 * syncDiff in lib/data.ts). T-Shirts live on wildwayprints.com now. */
export function CapybaraSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState(''); const [editing, setEditing] = useState<CapybaraProduct | null>(null);
  const list = [...db.capybaraProducts]
    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name))
    .filter((x) => `${x.name} ${capybaraKindLabel(x.kind)}`.toLowerCase().includes(q.toLowerCase()));
  const counts = CAPYBARA_KINDS.map((k) => ({ ...k, n: db.capybaraProducts.filter((x) => x.kind === k.slug).length }));
  const atCap = counts.every((k) => k.n >= MAX_CAPYBARA_PER_KIND);
  const blank = (): CapybaraProduct => ({
    id: uid(), name: '', description: '', imageUrl: '', amazonUrl: '',
    status: 'draft', sortOrder: db.capybaraProducts.length + 1, kind: 'plush', searchKeywords: '',
  });
  const save = (v: Record<string, unknown>) => {
    const kinds = CAPYBARA_KINDS.map((k) => k.slug);
    const item = { ...(editing as CapybaraProduct), ...v, sortOrder: Number(v.sortOrder) || 0,
      name: String(v.name || '').trim(),
      kind: kinds.includes(String(v.kind)) ? String(v.kind) : 'other',
      status: (v.status === 'published' || v.status === 'hidden' ? v.status : 'draft') as CapybaraProduct['status'],
    } as CapybaraProduct;
    if (!item.name) return 'A product name is required.';
    const kindCount = db.capybaraProducts.filter((x) => x.id !== item.id && x.kind === item.kind).length;
    if (kindCount >= MAX_CAPYBARA_PER_KIND) return `Maximum ${MAX_CAPYBARA_PER_KIND} items on the ${capybaraKindLabel(item.kind)} shelf. Delete or replace an existing item first.`;
    if (!item.amazonUrl) return 'An Amazon affiliate Special Link is required (https://www.amazon.com/… with tag=). Save as draft after adding it.';
    let ok = false;
    try {
      const u = new URL(item.amazonUrl);
      ok = u.protocol === 'https:' && /(^|\.)amazon\.com$/i.test(u.hostname) && u.searchParams.has('tag');
    } catch { ok = false; }
    if (!ok) return 'Amazon link must be a full https://www.amazon.com SiteStripe Special Link containing tag= (your Associates ID).';
    update((d) => logActivity({
      ...d,
      capybaraProducts: d.capybaraProducts.some((x) => x.id === item.id)
        ? d.capybaraProducts.map((x) => x.id === item.id ? item : x)
        : [...d.capybaraProducts, item],
    }, `Capybara product saved: ${item.name}`));
    setEditing(null); notify(`Capybara product saved as ${item.status}: ${item.name}`);
  };
  const onImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file || !editing) return;
    if (!file.type.startsWith('image/')) { notify('Only image files are allowed.'); return; }
    if (file.size > 8000000) { notify('Image is larger than 8 MB. Please use a smaller file.'); return; }
    // Auto-compress before saving: base64 rows must stay small or pages load slowly.
    compressImageFile(file).then(({ dataUrl, size, type }) => {
      const media: MediaFile = {
        id: uid(), name: file.name, folder: 'Website Assets',
        alt: editing.name || file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
        size, type, dataUrl,
        uploadedAt: new Date().toISOString().slice(0, 10),
      };
      update((d) => logActivity({ ...d, media: [media, ...d.media] }, `Media uploaded: ${file.name}`));
      setEditing({ ...editing, imageUrl: dataUrl });
      notify('Artwork uploaded and added to the Media Library. Use only artwork you are authorized to use — never copied Amazon images.');
    }).catch((e) => notify(e instanceof Error ? e.message : 'Could not read that image file.'));
  };
  const setStatus = (item: CapybaraProduct, status: CapybaraProduct['status']) => {
    update((d) => ({ ...d, capybaraProducts: d.capybaraProducts.map((x) => x.id === item.id ? { ...x, status } : x) }));
    notify(status === 'published' ? 'Capybara product published.' : status === 'hidden' ? 'Capybara product hidden from the website.' : 'Capybara product unpublished.');
  };
  return (
    <div className="a-panel">
      <h2>Capybara Collection</h2>
      <p className="hint">
        {counts.map((k) => `${k.label}: ${k.n}/${MAX_CAPYBARA_PER_KIND}`).join(' · ')}.
        Every capybara product on the website lives here and shows on the Capybara Collection page
        under its kind shelf. Real items only, with a legitimate Amazon SiteStripe Special Link
        containing your tag=. No prices or ratings are shown.
      </p>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <SearchBar value={q} onChange={setQ} placeholder="Search capybara products…" />
        <button className="a-btn" disabled={atCap}
          onClick={() => atCap
            ? notify(`All capybara shelves are full (${MAX_CAPYBARA_PER_KIND} each). Delete or replace an existing item first.`)
            : setEditing(blank())}>
          + Add New Capybara Product
        </button>
        {atCap && <span className="a-badge amber">All shelves full</span>}
      </div>
      {editing && (
        <div className="a-panel" style={{ background: '#171B24' }}>
          <h3 style={{ marginBottom: 8 }}>{db.capybaraProducts.some((x) => x.id === editing.id) ? 'Edit Capybara Product' : 'Add New Capybara Product'}</h3>
          <EntityForm initial={{ ...editing }} externalValues={{ imageUrl: editing.imageUrl }} onCancel={() => setEditing(null)} saveLabel="Save Capybara Product"
            onSave={(v) => save(v)} fields={[
              { key: 'name', label: 'Product Name', required: true },
              { key: 'description', label: 'Short Description', type: 'textarea', rows: 3, required: true },
              { key: 'imageUrl', label: 'Artwork Image URL (original/authorized artwork only)', placeholder: 'https://… or upload below' },
              { key: 'amazonUrl', label: 'Amazon Affiliate Special Link (must contain tag=)', type: 'url', placeholder: 'https://www.amazon.com/…&tag=yourtag-20' },
              { key: 'kind', label: 'Kind (hoodie / mug / plush / gift / gel-pens / tote-bag / tshirt / other)', type: 'select', options: CAPYBARA_KINDS.map((k) => k.slug) },
              { key: 'searchKeywords', label: 'Search Keywords (extra words customers may type, comma separated)', placeholder: 'e.g. capybara gift, cozy, kawaii' },
              { key: 'status', label: 'Publication Status (hidden = kept in admin, not shown on website)', type: 'select', options: ['draft', 'published', 'hidden'] },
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
                <div className="a-thumb" style={{ maxWidth: 180 }}><img src={editing.imageUrl} alt={editing.name || 'Capybara product artwork'} /></div>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Artwork</th><th>Name</th><th>Kind</th><th>Order</th><th>Status</th><th>Amazon Link</th><th>Actions</th></tr></thead>
        <tbody>{list.map((item) => (
          <tr key={item.id}>
            <td><div className="a-cover">{item.imageUrl ? <img src={item.imageUrl} alt="" /> : '🦫'}</div></td>
            <td><strong>{item.name}</strong><br /><small style={{ color: '#A0A6B2' }}>{item.description}</small></td>
            <td>{capybaraKindLabel(item.kind)}</td>
            <td>{item.sortOrder}</td><td>{badge(item.status)}</td>
            <td>{item.amazonUrl ? badge('active') : <span className="a-badge amber">No link yet</span>}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => setEditing({ ...item })}>Edit</button>
              {item.status === 'published' ? (
                <>
                  <button className="a-btn dark small" onClick={() => setStatus(item, 'draft')}>Unpublish</button>
                  <button className="a-btn dark small" onClick={() => setStatus(item, 'hidden')}>Hide</button>
                </>
              ) : (
                <button className="a-btn dark small" onClick={() => setStatus(item, 'published')}>{item.status === 'hidden' ? 'Show' : 'Publish'}</button>
              )}
              <button className="a-btn danger small" onClick={() => confirm({
                title: 'Delete this Capybara Product?',
                message: `“${item.name}” will be permanently deleted. This cannot be undone.`,
                onConfirm: () => { update((d) => ({ ...d, capybaraProducts: d.capybaraProducts.filter((x) => x.id !== item.id) })); notify('Capybara product deleted.'); },
              })}>Delete</button>
            </div></td>
          </tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>
        No capybara products yet. Add your first real item with its Amazon SiteStripe link — the Capybara Collection page shows an honest empty state until one is published.
      </p>}
    </div>
  );
}
