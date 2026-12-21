'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DB, GameCategory, GamePage, GameParentLink, GameSettings, slugify, uid } from '@/lib/types';
import { logActivity } from '@/lib/store';
import { getSupabase, supabaseConfigured } from '@/lib/supabase';
import { EntityForm, SearchBar, badge, useConfirm } from '@/components/admin-ui';
import {
  AGE_BANDS, gameSvgStorageUrl, sanitizeSvg, sortGameCategories, sortGamePages,
  sortParentLinks, validateColoringSvg, validateParentLink,
} from '@/lib/coloring-game/game';
import {
  TWIN_VARIANT_NAMES, twinPaletteSlugs, twinVariantFills,
} from '@/lib/coloring-game/color-twin';

/**
 * Admin → Coloring Game (2026-12-18, sir: "আগে Admin panel যোগ করো,
 * তারপর game live করো"). Full owner control over the Play & Color
 * game: pictures (add/edit/hide/show/delete, order, SEO), categories,
 * the parent-gated shelf links, and page settings. SVG files live
 * in Supabase Storage (bucket site-media, prefix game/); database
 * rows hold only the Storage URL + metadata. Until the game SQL is
 * run, the panel shows the bundled starter set and saves stay local
 * to this browser — the banner below says so honestly.
 */

interface SectionProps { db: DB; update: (fn: (d: DB) => DB) => void; notify: (m: string) => void }

type GameTab = 'pictures' | 'categories' | 'parents' | 'twin' | 'settings';

export function GameSection({ db, update, notify }: SectionProps) {
  const [tab, setTab] = useState<GameTab>('pictures');
  const published = db.gamePages.filter((p) => p.status === 'published').length;
  return (
    <div className="a-panel">
      <h2>Coloring Game — Play &amp; Color</h2>
      <p className="hint">
        {db.gamePages.length} pictures ({published} published) · {db.gameCategories.length} categories ·{' '}
        {db.gameParentLinks.length} parent-shelf links. Everything kids see on the Play &amp; Color page
        is controlled here. Picture files are stored in Supabase Storage; the database keeps only
        the file link and details, so the game stays fast.
      </p>
      {supabaseConfigured && db.gameSqlMissing && (
        <p className="a-msg err" role="alert">
          The game database tables were not found yet, so this panel is showing the built-in starter
          set and saves cannot reach the database. Run <strong>supabase/game-admin-panel-2026-12-18.sql</strong>{' '}
          in the Supabase SQL Editor, then the seed script, and this panel will control the live game.
        </p>
      )}
      {!supabaseConfigured && (
        <p className="a-msg err" role="status">
          Local mode: game changes save in this browser only. Connect Supabase to manage the live game.
        </p>
      )}
      <div className="a-row" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
        {([['pictures', 'Pictures'], ['categories', 'Categories'], ['parents', 'Parent Shelf'], ['twin', 'Color Twin'], ['settings', 'Game Settings']] as [GameTab, string][]).map(([id, label]) => (
          <button key={id} className={'a-btn ' + (tab === id ? '' : 'dark')} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'pictures' && <GamePictures db={db} update={update} notify={notify} />}
      {tab === 'categories' && <GameCategories db={db} update={update} notify={notify} />}
      {tab === 'parents' && <GameParentShelf db={db} update={update} notify={notify} />}
      {tab === 'twin' && <ColorTwinAdmin db={db} update={update} notify={notify} />}
      {tab === 'settings' && <GameSettingsForm db={db} update={update} notify={notify} />}
    </div>
  );
}

/* ---------------- Pictures ---------------- */

/* Admin picture thumbnail (fix 2026-12-21): Supabase Storage serves
 * the game SVGs with `Content-Disposition: attachment`, so an
 * <img src> pointing at the Storage URL renders as a broken image
 * in browsers. The public game avoids this by fetching the SVG text
 * and inlining it; Admin now does the same (fetch ignores the
 * disposition header). Fetches are lazy (only when the row scrolls
 * into view) and cached per URL for the session. */
const adminSvgCache = new Map<string, string>();

function GameThumb({ item, large }: { item: GamePage; large?: boolean }) {
  const [svg, setSvg] = useState(() => (item.svgUrl ? adminSvgCache.get(item.svgUrl) || '' : ''));
  const [visible, setVisible] = useState(Boolean(large));
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (visible || !ref.current || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); }
    }, { rootMargin: '200px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible || item.thumbUrl || item.svgInline || !item.svgUrl || svg) return;
    let alive = true;
    fetch(item.svgUrl)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((text) => {
        const clean = sanitizeSvg(text);
        if (clean) adminSvgCache.set(item.svgUrl, clean);
        if (alive) setSvg(clean);
      })
      .catch(() => { /* keep the palette placeholder; never a broken-image icon */ });
    return () => { alive = false; };
  }, [visible, item.thumbUrl, item.svgInline, item.svgUrl, svg]);

  if (item.thumbUrl) return <img src={item.thumbUrl} alt="" style={large ? { width: '100%' } : undefined} />;
  const inline = item.svgInline ? sanitizeSvg(item.svgInline) : svg;
  if (inline) {
    return (
      <svg viewBox="0 0 800 600" style={{ width: '100%', height: large ? 'auto' : '100%' }} aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: inline }} />
    );
  }
  return <span ref={ref} aria-hidden="true">🎨</span>;
}

function GamePictures({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [editing, setEditing] = useState<GamePage | null>(null);
  const [svgText, setSvgText] = useState('');
  const [svgNote, setSvgNote] = useState('');
  const [uploading, setUploading] = useState(false);

  const categories = sortGameCategories(db.gameCategories);
  const catName = (slug: string) => categories.find((c) => c.slug === slug)?.name || slug;
  const list = sortGamePages(db.gamePages).filter((p) =>
    (catFilter === 'all' || p.categorySlug === catFilter)
    && `${p.title} ${p.slug} ${catName(p.categorySlug)}`.toLowerCase().includes(q.toLowerCase()));

  const blank = (): GamePage => ({
    id: uid(), slug: '', title: '', categorySlug: categories[0]?.slug || '',
    ageBand: '6-8', svgUrl: '', thumbUrl: '', regionCount: 0, colorByNumber: true,
    unlockStickers: 0, status: 'draft', sortOrder: db.gamePages.length + 1,
    seoTitle: '', metaDescription: '', focusKeyword: '', svgInline: '',
  });

  const openEditor = (p: GamePage) => {
    setEditing({ ...p });
    setSvgText(p.svgInline || '');
    setSvgNote(p.svgInline ? 'Bundled starter artwork. Upload a new SVG to replace it.' : '');
  };

  const move = (item: GamePage, dir: -1 | 1) => {
    const ordered = sortGamePages(db.gamePages);
    const i = ordered.findIndex((x) => x.id === item.id);
    const j = i + dir;
    if (j < 0 || j >= ordered.length) return;
    const a = ordered[i]; const b = ordered[j];
    update((d) => logActivity({
      ...d,
      gamePages: d.gamePages.map((x) =>
        x.id === a.id ? { ...x, sortOrder: b.sortOrder } : x.id === b.id ? { ...x, sortOrder: a.sortOrder } : x),
    }, `Game picture order changed: ${item.title}`));
  };

  const setStatus = (item: GamePage, status: GamePage['status']) => {
    if (status === 'published' && !item.svgUrl && !item.svgInline) {
      notify('Add the picture artwork (SVG upload or Storage link) before publishing.');
      return;
    }
    update((d) => logActivity({
      ...d, gamePages: d.gamePages.map((x) => (x.id === item.id ? { ...x, status } : x)),
    }, `Game picture ${status}: ${item.title}`));
    notify(status === 'published' ? 'Picture published — kids can color it now.' : status === 'hidden' ? 'Picture hidden from the game.' : 'Picture moved to draft.');
  };

  const onSvgFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    if (!/\.svg$/i.test(file.name) && file.type !== 'image/svg+xml') { notify('Only SVG files are allowed for coloring pages.'); return; }
    if (file.size > 600_000) { notify('SVG is larger than 600 KB. Please simplify the artwork.'); return; }
    const text = await file.text();
    const check = validateColoringSvg(text);
    if (!check.ok) { notify(check.errors.join(' ')); return; }
    const clean = sanitizeSvg(text);
    const slug = editing.slug || slugify(editing.title) || slugify(file.name.replace(/\.svg$/i, ''));
    if (supabaseConfigured && !db.gameSqlMissing) {
      const sb = getSupabase();
      if (!sb) { notify('Supabase is not connected.'); return; }
      setUploading(true);
      try {
        const path = `game/${slug}.svg`;
        const { error } = await sb.storage.from('site-media')
          .upload(path, new Blob([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">${clean}</svg>`], { type: 'image/svg+xml' }),
            { contentType: 'image/svg+xml', upsert: true });
        if (error) throw new Error(error.message);
        const { data } = sb.storage.from('site-media').getPublicUrl(path);
        setEditing({ ...editing, slug, svgUrl: data.publicUrl, regionCount: check.regions, svgInline: '' });
        setSvgText(clean);
        setSvgNote(`Uploaded to Storage (${check.regions} regions). ${check.warnings.join(' ')}`.trim());
        notify('Artwork uploaded to Storage. Save the picture to finish.');
      } catch (err) {
        notify(`Storage upload failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally { setUploading(false); }
      return;
    }
    // Local / pre-SQL mode: keep the artwork inline in this browser
    // and pre-fill the future Storage URL (seed script uploads it).
    setEditing({ ...editing, slug, svgUrl: gameSvgStorageUrl(slug), regionCount: check.regions, svgInline: clean });
    setSvgText(clean);
    setSvgNote(`Artwork ready (${check.regions} regions). ${check.warnings.join(' ')} It will upload to Storage when the game goes live.`.trim());
    notify('Artwork ready. Save the picture to finish.');
  };

  const save = (v: Record<string, unknown>): string | void => {
    if (!editing) return 'Nothing to save.';
    const title = String(v.title || '').trim();
    if (!title) return 'A picture title is required.';
    const slug = slugify(String(v.slug || '') || title);
    if (!slug) return 'A URL slug is required.';
    if (db.gamePages.some((x) => x.id !== editing.id && x.slug === slug)) return `Another picture already uses the slug “${slug}”.`;
    const categorySlug = String(v.categorySlug || '');
    if (!categories.some((c) => c.slug === categorySlug)) return 'Choose a category.';
    const status = (v.status === 'published' || v.status === 'hidden' ? v.status : 'draft') as GamePage['status'];
    const svgUrl = String(v.svgUrl || '').trim() || editing.svgUrl;
    const svgInline = editing.svgInline || '';
    if (status === 'published' && !svgUrl && !svgInline) return 'Add the picture artwork (SVG upload or Storage link) before publishing.';
    if (svgInline) {
      const check = validateColoringSvg(svgInline);
      if (!check.ok) return check.errors.join(' ');
    }
    const item: GamePage = {
      ...editing,
      title, slug, categorySlug,
      ageBand: (v.ageBand === '3-5' || v.ageBand === '9-12' ? v.ageBand : '6-8') as GamePage['ageBand'],
      svgUrl, thumbUrl: String(v.thumbUrl || '').trim(),
      regionCount: editing.regionCount || validateColoringSvg(svgInline).regions,
      colorByNumber: Boolean(v.colorByNumber),
      unlockStickers: Math.max(0, Number(v.unlockStickers) || 0),
      status,
      sortOrder: Number(v.sortOrder) || 0,
      seoTitle: String(v.seoTitle || '').trim(),
      metaDescription: String(v.metaDescription || '').trim(),
      focusKeyword: String(v.focusKeyword || '').trim(),
      svgInline,
    };
    update((d) => logActivity({
      ...d,
      gamePages: d.gamePages.some((x) => x.id === item.id)
        ? d.gamePages.map((x) => (x.id === item.id ? item : x))
        : [...d.gamePages, item],
    }, `Game picture saved: ${item.title}`));
    setEditing(null);
    notify(`Picture saved as ${item.status}: ${item.title}`);
  };

  return (
    <div>
      <div className="a-row" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
        <SearchBar value={q} onChange={setQ} placeholder="Search pictures…" />
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} aria-label="Category filter"
          style={{ padding: 10, borderRadius: 10, background: '#171B24', color: '#F5F5F5', border: '1px solid #2C3345' }}>
          <option value="all">All categories</option>
          {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <button className="a-btn" onClick={() => openEditor(blank())}>+ Add New Picture</button>
      </div>
      {editing && (
        <div className="a-panel" style={{ background: '#171B24' }}>
          <h3 style={{ marginBottom: 8 }}>{db.gamePages.some((x) => x.id === editing.id) ? 'Edit Picture' : 'Add New Picture'}</h3>
          <EntityForm initial={{ ...editing }} externalValues={{ svgUrl: editing.svgUrl, slug: editing.slug }}
            onCancel={() => setEditing(null)} saveLabel="Save Picture" onSave={(v) => save(v)} fields={[
              { key: 'title', label: 'Picture Title', required: true, placeholder: 'e.g. Capybara by the Pond' },
              { key: 'slug', label: 'URL Slug (auto from title if empty)', placeholder: 'capybara-pond' },
              { key: 'categorySlug', label: 'Category', type: 'select', options: categories.map((c) => ({ value: c.slug, label: c.name })) },
              { key: 'ageBand', label: 'Age Group', type: 'select', options: AGE_BANDS.map((a) => ({ value: a.id, label: a.label })) },
              { key: 'colorByNumber', label: 'Color-by-Number Mode (learning mode, best for ages 6-8)', type: 'checkbox' },
              { key: 'unlockStickers', label: 'Bonus Picture — Stickers Needed to Unlock (0 = always open)', type: 'number' },
              { key: 'svgUrl', label: 'Artwork Storage Link (filled automatically on upload)', placeholder: 'https://…/site-media/game/picture.svg' },
              { key: 'thumbUrl', label: 'Thumbnail Link (optional; empty = use the artwork)', placeholder: 'https://…' },
              { key: 'status', label: 'Publication Status (hidden = kept in admin, not shown in game)', type: 'select', options: ['draft', 'published', 'hidden'] },
              { key: 'sortOrder', label: 'Sort Order (1 = first)', type: 'number' },
              { key: 'focusKeyword', label: 'Focus Keyword (short, e.g. capybara coloring)', placeholder: 'capybara coloring' },
              { key: 'seoTitle', label: 'SEO Title (optional)' },
              { key: 'metaDescription', label: 'SEO Description (optional)', type: 'textarea', rows: 2 },
            ]} />
          <div className="a-form" style={{ marginTop: 6 }}>
            <div>
              <label>Upload Coloring Page Artwork (SVG, max 600 KB)</label>
              <input type="file" accept="image/svg+xml,.svg" onChange={onSvgFile} disabled={uploading} />
              <p className="hint" style={{ marginTop: 6 }}>
                Every colorable area needs <code>class="region"</code> and <code>fill="#ffffff"</code>.
                Original artwork only — no scripts, links or embedded images.
                {editing.regionCount ? ` Current artwork: ${editing.regionCount} regions.` : ''}
              </p>
              {svgNote && <p className="a-msg ok" role="status">{svgNote}</p>}
              {uploading && <p className="hint">Uploading to Storage…</p>}
            </div>
            {(svgText || editing.svgUrl) && (
              <div>
                <label>Artwork Preview</label>
                <div className="a-thumb" style={{ maxWidth: 260, background: '#fff', padding: 8 }}>
                  {svgText
                    ? <svg viewBox="0 0 800 600" style={{ width: '100%', height: 'auto' }} dangerouslySetInnerHTML={{ __html: svgText }} />
                    : <GameThumb item={editing} large />}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Picture</th><th>Title</th><th>Category</th><th>Ages</th><th>Parts</th><th>Order</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{list.map((item) => (
          <tr key={item.id}>
            <td><div className="a-cover" style={{ background: '#fff' }}>
              <GameThumb item={item} />
            </div></td>
            <td><strong>{item.title}</strong><br /><small style={{ color: '#A0A6B2' }}>{item.slug}{item.colorByNumber ? ' · Numbers' : ''}{item.unlockStickers ? ` · Bonus (${item.unlockStickers} stickers)` : ''}</small></td>
            <td>{catName(item.categorySlug)}</td>
            <td>{item.ageBand}</td>
            <td>{item.regionCount || '—'}</td>
            <td>
              <div className="a-row" style={{ gap: 4 }}>
                <span>{item.sortOrder}</span>
                <button className="a-btn dark small" onClick={() => move(item, -1)} aria-label="Move up">↑</button>
                <button className="a-btn dark small" onClick={() => move(item, 1)} aria-label="Move down">↓</button>
              </div>
            </td>
            <td>{badge(item.status)}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => openEditor(item)}>Edit</button>
              {item.status === 'published' ? (
                <>
                  <button className="a-btn dark small" onClick={() => setStatus(item, 'draft')}>Unpublish</button>
                  <button className="a-btn dark small" onClick={() => setStatus(item, 'hidden')}>Hide</button>
                </>
              ) : (
                <button className="a-btn dark small" onClick={() => setStatus(item, 'published')}>{item.status === 'hidden' ? 'Show' : 'Publish'}</button>
              )}
              <button className="a-btn danger small" onClick={() => confirm({
                title: 'Delete this Picture?',
                message: `“${item.title}” will be permanently deleted from the game. This cannot be undone.`,
                onConfirm: () => {
                  update((d) => logActivity({ ...d, gamePages: d.gamePages.filter((x) => x.id !== item.id) }, `Game picture deleted: ${item.title}`));
                  notify('Picture deleted.');
                },
              })}>Delete</button>
            </div></td>
          </tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>No pictures match. Add your first coloring page with its SVG artwork.</p>}
    </div>
  );
}

/* ---------------- Categories ---------------- */

function GameCategories({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<GameCategory | null>(null);
  const list = sortGameCategories(db.gameCategories);
  const countFor = (slug: string) => db.gamePages.filter((p) => p.categorySlug === slug).length;

  const move = (item: GameCategory, dir: -1 | 1) => {
    const i = list.findIndex((x) => x.id === item.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const a = list[i]; const b = list[j];
    update((d) => ({
      ...d,
      gameCategories: d.gameCategories.map((x) =>
        x.id === a.id ? { ...x, sortOrder: b.sortOrder } : x.id === b.id ? { ...x, sortOrder: a.sortOrder } : x),
    }));
  };

  const save = (v: Record<string, unknown>): string | void => {
    if (!editing) return 'Nothing to save.';
    const name = String(v.name || '').trim();
    if (!name) return 'A category name is required.';
    const slug = slugify(String(v.slug || '') || name);
    if (db.gameCategories.some((x) => x.id !== editing.id && x.slug === slug)) return `Another category already uses the slug “${slug}”.`;
    const oldSlug = editing.slug;
    const item: GameCategory = {
      ...editing, name, slug,
      description: String(v.description || '').trim(),
      status: (v.status === 'hidden' ? 'hidden' : 'published') as GameCategory['status'],
      sortOrder: Number(v.sortOrder) || 0,
      seoTitle: String(v.seoTitle || '').trim(),
      seoDescription: String(v.seoDescription || '').trim(),
    };
    update((d) => logActivity({
      ...d,
      gameCategories: d.gameCategories.some((x) => x.id === item.id)
        ? d.gameCategories.map((x) => (x.id === item.id ? item : x))
        : [...d.gameCategories, item],
      // Keep pictures attached when a category slug changes.
      gamePages: oldSlug && oldSlug !== slug
        ? d.gamePages.map((p) => (p.categorySlug === oldSlug ? { ...p, categorySlug: slug } : p))
        : d.gamePages,
    }, `Game category saved: ${item.name}`));
    setEditing(null);
    notify(`Category saved: ${item.name}`);
  };

  return (
    <div>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <button className="a-btn" onClick={() => setEditing({
          id: uid(), name: '', slug: '', description: '', status: 'published',
          sortOrder: db.gameCategories.length + 1, seoTitle: '', seoDescription: '',
        })}>+ Add New Category</button>
      </div>
      {editing && (
        <div className="a-panel" style={{ background: '#171B24' }}>
          <h3 style={{ marginBottom: 8 }}>{db.gameCategories.some((x) => x.id === editing.id) ? 'Edit Category' : 'Add New Category'}</h3>
          <EntityForm initial={{ ...editing }} onCancel={() => setEditing(null)} saveLabel="Save Category"
            onSave={(v) => save(v)} fields={[
              { key: 'name', label: 'Category Name', required: true, placeholder: 'e.g. Capybara' },
              { key: 'slug', label: 'URL Slug (auto from name if empty)' },
              { key: 'description', label: 'Short Description', type: 'textarea', rows: 2 },
              { key: 'status', label: 'Visibility (hidden = category and its pictures leave the game)', type: 'select', options: ['published', 'hidden'] },
              { key: 'sortOrder', label: 'Sort Order (1 = first)', type: 'number' },
              { key: 'seoTitle', label: 'SEO Title (optional)' },
              { key: 'seoDescription', label: 'SEO Description (optional)', type: 'textarea', rows: 2 },
            ]} />
        </div>
      )}
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Name</th><th>Pictures</th><th>Order</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{list.map((item) => (
          <tr key={item.id}>
            <td><strong>{item.name}</strong><br /><small style={{ color: '#A0A6B2' }}>{item.slug}</small></td>
            <td>{countFor(item.slug)}</td>
            <td><div className="a-row" style={{ gap: 4 }}>
              <span>{item.sortOrder}</span>
              <button className="a-btn dark small" onClick={() => move(item, -1)} aria-label="Move up">↑</button>
              <button className="a-btn dark small" onClick={() => move(item, 1)} aria-label="Move down">↓</button>
            </div></td>
            <td>{badge(item.status)}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => setEditing({ ...item })}>Edit</button>
              <button className="a-btn dark small" onClick={() => {
                const status = item.status === 'hidden' ? 'published' : 'hidden';
                update((d) => ({ ...d, gameCategories: d.gameCategories.map((x) => (x.id === item.id ? { ...x, status } : x)) }));
                notify(status === 'hidden' ? 'Category hidden — its pictures leave the game until shown again.' : 'Category shown in the game.');
              }}>{item.status === 'hidden' ? 'Show' : 'Hide'}</button>
              <button className="a-btn danger small" onClick={() => {
                const n = countFor(item.slug);
                if (n > 0) { notify(`This category still holds ${n} picture(s). Move them to another category first, then delete.`); return; }
                confirm({
                  title: 'Delete this Category?',
                  message: `“${item.name}” will be permanently deleted. This cannot be undone.`,
                  onConfirm: () => {
                    update((d) => logActivity({ ...d, gameCategories: d.gameCategories.filter((x) => x.id !== item.id) }, `Game category deleted: ${item.name}`));
                    notify('Category deleted.');
                  },
                });
              }}>Delete</button>
            </div></td>
          </tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>No categories yet. Add one, then add pictures to it.</p>}
    </div>
  );
}

/* ---------------- Parent Shelf ---------------- */

function GameParentShelf({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<GameParentLink | null>(null);
  const list = sortParentLinks(db.gameParentLinks);
  const publishedBooks = useMemo(
    () => db.books.filter((b) => b.status === 'published' && !b.demo),
    [db.books],
  );

  const move = (item: GameParentLink, dir: -1 | 1) => {
    const i = list.findIndex((x) => x.id === item.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const a = list[i]; const b = list[j];
    update((d) => ({
      ...d,
      gameParentLinks: d.gameParentLinks.map((x) =>
        x.id === a.id ? { ...x, sortOrder: b.sortOrder } : x.id === b.id ? { ...x, sortOrder: a.sortOrder } : x),
    }));
  };

  const save = (v: Record<string, unknown>): string | void => {
    if (!editing) return 'Nothing to save.';
    const kind = (v.kind === 'book' || v.kind === 'amazon' ? v.kind : 'internal') as GameParentLink['kind'];
    const bookSlug = kind === 'book' ? String(v.bookSlug || '') : '';
    const href = kind === 'book' ? `/books/${bookSlug}` : String(v.href || '').trim();
    const label = String(v.label || '').trim()
      || (kind === 'book' ? publishedBooks.find((b) => b.slug === bookSlug)?.title || '' : '');
    const item: GameParentLink = {
      ...editing, label, href, kind, bookSlug,
      status: (v.status === 'published' || v.status === 'hidden' ? v.status : 'draft') as GameParentLink['status'],
      sortOrder: Number(v.sortOrder) || 0,
    };
    const err = validateParentLink(item);
    if (err) return err;
    update((d) => logActivity({
      ...d,
      gameParentLinks: d.gameParentLinks.some((x) => x.id === item.id)
        ? d.gameParentLinks.map((x) => (x.id === item.id ? item : x))
        : [...d.gameParentLinks, item],
    }, `Game parent link saved: ${item.label}`));
    setEditing(null);
    notify(`Parent-shelf link saved as ${item.status}: ${item.label}`);
  };

  return (
    <div>
      <p className="hint">
        These links appear only behind the parent gate (“For parents”) — kids never see them while playing.
        Book links open your real book pages; Amazon links must be SiteStripe Special Links containing tag=.
      </p>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <button className="a-btn" onClick={() => setEditing({
          id: uid(), label: '', href: '', kind: 'book', bookSlug: publishedBooks[0]?.slug || '',
          status: 'draft', sortOrder: db.gameParentLinks.length + 1,
        })}>+ Add Parent-Shelf Link</button>
      </div>
      {editing && (
        <div className="a-panel" style={{ background: '#171B24' }}>
          <h3 style={{ marginBottom: 8 }}>{db.gameParentLinks.some((x) => x.id === editing.id) ? 'Edit Link' : 'Add Link'}</h3>
          <EntityForm initial={{ ...editing }} onCancel={() => setEditing(null)} saveLabel="Save Link"
            onSave={(v) => save(v)} fields={[
              { key: 'kind', label: 'Link Type', type: 'select', options: [
                { value: 'book', label: 'Book page (opens a book on this site)' },
                { value: 'internal', label: 'Site page (e.g. /capybara)' },
                { value: 'amazon', label: 'Amazon (SiteStripe link with tag=)' },
              ] },
              { key: 'bookSlug', label: 'Book (for Book page links)', type: 'select',
                options: publishedBooks.map((b) => ({ value: b.slug, label: b.title })) },
              { key: 'label', label: 'Link Text (book links may leave empty to use the book title)' },
              { key: 'href', label: 'Link Address (site page / Amazon links)', placeholder: '/capybara or https://www.amazon.com/…&tag=yourtag-20' },
              { key: 'status', label: 'Publication Status', type: 'select', options: ['draft', 'published', 'hidden'] },
              { key: 'sortOrder', label: 'Sort Order (1 = first)', type: 'number' },
            ]} />
        </div>
      )}
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Link</th><th>Type</th><th>Order</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{list.map((item) => (
          <tr key={item.id}>
            <td><strong>{item.label}</strong><br /><small style={{ color: '#A0A6B2' }}>{item.href}</small></td>
            <td>{item.kind === 'book' ? 'Book page' : item.kind === 'amazon' ? 'Amazon' : 'Site page'}</td>
            <td><div className="a-row" style={{ gap: 4 }}>
              <span>{item.sortOrder}</span>
              <button className="a-btn dark small" onClick={() => move(item, -1)} aria-label="Move up">↑</button>
              <button className="a-btn dark small" onClick={() => move(item, 1)} aria-label="Move down">↓</button>
            </div></td>
            <td>{badge(item.status)}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => setEditing({ ...item })}>Edit</button>
              <button className="a-btn dark small" onClick={() => {
                const status = item.status === 'published' ? 'hidden' : 'published';
                update((d) => ({ ...d, gameParentLinks: d.gameParentLinks.map((x) => (x.id === item.id ? { ...x, status } : x)) }));
                notify(status === 'published' ? 'Link published on the parent shelf.' : 'Link hidden from the parent shelf.');
              }}>{item.status === 'published' ? 'Hide' : 'Show'}</button>
              <button className="a-btn danger small" onClick={() => confirm({
                title: 'Delete this Link?',
                message: `“${item.label}” will be permanently removed from the parent shelf.`,
                onConfirm: () => {
                  update((d) => logActivity({ ...d, gameParentLinks: d.gameParentLinks.filter((x) => x.id !== item.id) }, `Game parent link deleted: ${item.label}`));
                  notify('Link deleted.');
                },
              })}>Delete</button>
            </div></td>
          </tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>No parent-shelf links yet. Add your kids books and art supplies for parents.</p>}
    </div>
  );
}

/* ---------------- Color Twin ---------------- */

function ColorTwinAdmin({ db, update, notify }: SectionProps) {
  const [enabled, setEnabled] = useState(db.gameSettings.colorTwinEnabled !== false);
  const [disabled, setDisabled] = useState<string[]>(db.gameSettings.colorTwinDisabledSlugs || []);
  const [variants, setVariants] = useState<Record<string, number[]>>(db.gameSettings.colorTwinVariants || {});
  const paletteSlugs = useMemo(() => new Set(twinPaletteSlugs()), []);
  const twinPages = useMemo(
    () => sortGamePages(db.gamePages.filter((p) => p.status === 'published')),
    [db.gamePages],
  );
  const withPalettes = twinPages.filter((p) => paletteSlugs.has(p.slug));
  const withoutPalettes = twinPages.filter((p) => !paletteSlugs.has(p.slug));

  const togglePicture = (slug: string, on: boolean) =>
    setDisabled((d) => (on ? d.filter((s) => s !== slug) : [...new Set([...d, slug])]));
  const toggleVariant = (slug: string, idx: number, on: boolean) =>
    setVariants((v) => {
      const current = v[slug] || TWIN_VARIANT_NAMES.map((_, i) => i);
      const next = on ? [...new Set([...current, idx])].sort((a, b) => a - b) : current.filter((i) => i !== idx);
      return { ...v, [slug]: next.length ? next : [idx] };
    });
  const swatches = (slug: string, idx: number) => {
    const fills = Object.values(twinVariantFills(slug, idx));
    return [...new Set(fills)].slice(0, 8);
  };

  return (
    <div>
      <p className="hint">
        Color Twin puts two copies of one picture on a US Letter sheet at <strong>/play/color-twin</strong>:
        a fixed black-and-white panel and an editable twin. The Generate button applies curated,
        subject-appropriate colors (hand-prepared and visually verified — no AI artwork); each press
        moves to a different variation. {withPalettes.length} of {twinPages.length} published pictures
        have curated color variations ready.
      </p>
      <label className="toggle" style={{ display: 'block', margin: '14px 0' }}>
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        Color Twin is ON (uncheck to pause the Color Twin page)
      </label>
      {withPalettes.map((p) => {
        const included = !disabled.includes(p.slug);
        const chosen = variants[p.slug] || TWIN_VARIANT_NAMES.map((_, i) => i);
        return (
          <div key={p.slug} style={{ border: '1px solid #ddd', borderRadius: 10, padding: 12, marginBottom: 10 }}>
            <label className="toggle" style={{ fontWeight: 700 }}>
              <input type="checkbox" checked={included} onChange={(e) => togglePicture(p.slug, e.target.checked)} />
              {p.title} <span className="hint">({p.slug})</span>
            </label>
            {included && (
              <div style={{ marginTop: 8, display: 'grid', gap: 6 }}>
                {TWIN_VARIANT_NAMES.map((name, idx) => (
                  <label key={name} className="toggle" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input type="checkbox" checked={chosen.includes(idx)} onChange={(e) => toggleVariant(p.slug, idx, e.target.checked)} />
                    <span style={{ minWidth: 110 }}>{name}</span>
                    <span style={{ display: 'inline-flex', gap: 3 }}>
                      {swatches(p.slug, idx).map((hex) => (
                        <span key={hex} title={hex} style={{ width: 16, height: 16, borderRadius: 4, background: hex, border: '1px solid #ccc', display: 'inline-block' }} />
                      ))}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {withoutPalettes.length > 0 && (
        <p className="hint">
          Not in Color Twin yet (no curated colors prepared): {withoutPalettes.map((p) => p.title).join(', ')}.
          New pictures get their color variations prepared and verified before they join Color Twin.
        </p>
      )}
      <div className="a-row" style={{ marginTop: 16 }}>
        <button className="a-btn" type="button" onClick={() => {
          update((d) => logActivity({
            ...d,
            gameSettings: {
              ...d.gameSettings,
              colorTwinEnabled: enabled,
              colorTwinDisabledSlugs: disabled,
              colorTwinVariants: variants,
            },
          }, 'Color Twin settings updated'));
          notify(enabled ? 'Color Twin settings saved. Color Twin is on.' : 'Color Twin settings saved. The Color Twin page now shows a friendly “coming soon” note.');
        }}>Save Color Twin Settings</button>
      </div>
    </div>
  );
}

/* ---------------- Settings ---------------- */

function GameSettingsForm({ db, update, notify }: SectionProps) {
  const [form, setForm] = useState<GameSettings>({ ...db.gameSettings });
  const set = (k: keyof GameSettings, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));
  const setCount = (band: '3-5' | '6-8' | '9-12', v: string) =>
    setForm((f) => ({
      ...f,
      revealStartCounts: {
        ...(f.revealStartCounts || { '3-5': 3, '6-8': 4, '9-12': 6 }),
        [band]: Math.min(50, Math.max(1, parseInt(v, 10) || 1)),
      },
    }));
  const field = (label: string, k: keyof GameSettings, opts?: { rows?: number; hint?: string }) => (
    <div className={opts?.rows ? 'full' : ''}>
      <label htmlFor={`gs-${k}`}>{label}</label>
      {opts?.rows
        ? <textarea id={`gs-${k}`} rows={opts.rows} value={String(form[k])} onChange={(e) => set(k, e.target.value)} />
        : <input id={`gs-${k}`} value={String(form[k])} onChange={(e) => set(k, e.target.value)} />}
      {opts?.hint && <p className="hint" style={{ marginTop: 4 }}>{opts.hint}</p>}
    </div>
  );
  return (
    <form className="a-form" onSubmit={(e) => {
      e.preventDefault();
      update((d) => logActivity({ ...d, gameSettings: { ...form } }, 'Game settings updated'));
      notify(form.enabled ? 'Game settings saved. The game is on.' : 'Game settings saved. The game page now shows a friendly “coming soon” note.');
    }}>
      <div className="full">
        <label className="toggle">
          <input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} />
          Game is ON (uncheck to pause the game page)
        </label>
        <p className="hint" style={{ marginTop: 4 }}>The “Play &amp; Color” menu entry itself is renamed/hidden in Website Appearance → Menus.</p>
      </div>
      {field('Menu / Page Title', 'pageTitle')}
      {field('Page Heading (H1)', 'pageHeading')}
      {field('Intro Text', 'pageIntro', { rows: 3, hint: 'Use {count} for the number of published pictures.' })}
      {field('SEO Title', 'seoTitle')}
      {field('SEO Description', 'seoDescription', { rows: 3 })}
      {field('SEO Keywords (comma separated, short keywords)', 'seoKeywords', { rows: 2 })}
      {field('Parent Shelf Heading', 'parentsHeading')}
      {field('Parent Shelf Intro', 'parentsIntro', { rows: 2 })}
      <div className="full">
        <label className="toggle">
          <input type="checkbox" checked={form.revealEnabled !== false} onChange={(e) => set('revealEnabled', e.target.checked)} />
          Progressive reveal is ON (kids pick an age first; finishing a picture reveals the next surprise)
        </label>
        <p className="hint" style={{ marginTop: 4 }}>
          When ON, each age band starts with only a few pictures open and the rest stay hidden as
          surprises — kids see a count, never the hidden pictures. Finishing a picture reveals the
          next one. Research-backed starting counts: ages 3-5 → 3, ages 6-8 → 4, ages 9-12 → 6
          (younger children are overwhelmed by many choices; older children enjoy more).
          Colors and tools are never locked, and there are no streaks or countdowns.
          Turn OFF to show the full picture picker again. Applies to Play &amp; Color and Color Twin.
        </p>
      </div>
      <div>
        <label htmlFor="gs-reveal-3-5">Pictures open at start — Ages 3-5</label>
        <input id="gs-reveal-3-5" type="number" min={1} max={50}
          value={form.revealStartCounts?.['3-5'] ?? 3} onChange={(e) => setCount('3-5', e.target.value)} />
      </div>
      <div>
        <label htmlFor="gs-reveal-6-8">Pictures open at start — Ages 6-8</label>
        <input id="gs-reveal-6-8" type="number" min={1} max={50}
          value={form.revealStartCounts?.['6-8'] ?? 4} onChange={(e) => setCount('6-8', e.target.value)} />
      </div>
      <div>
        <label htmlFor="gs-reveal-9-12">Pictures open at start — Ages 9-12</label>
        <input id="gs-reveal-9-12" type="number" min={1} max={50}
          value={form.revealStartCounts?.['9-12'] ?? 6} onChange={(e) => setCount('9-12', e.target.value)} />
      </div>
      <div className="a-row full" style={{ marginTop: 20 }}>
        <button className="a-btn" type="submit">Save Game Settings</button>
      </div>
    </form>
  );
}
