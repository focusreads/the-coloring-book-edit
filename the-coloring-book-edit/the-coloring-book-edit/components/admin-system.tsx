'use client';
import { useEffect, useState } from 'react';
import { fetchFeedback, setFeedbackStatus } from '@/lib/data';
import type { Feedback } from '@/lib/types';
import { DB, AdminUser, MediaFile, uid } from '@/lib/types';
import { seedDB } from '@/lib/seed';
import { logActivity } from '@/lib/store';
import { compressImageFile } from '@/lib/image';
import { getSupabase, supabaseConfigured } from '@/lib/supabase';
import { parseCountryLockSettings, validateCountryListInput } from '@/lib/country-lock/core';
import { isValidAdsensePublisherId, isValidAdsenseSlotId } from '@/lib/adsense';
import { EntityForm, SearchBar, badge, download, useConfirm } from './admin-ui';
import { DEFAULT_MENUS, parseMenu, type MenuItem, type MenuKey } from '@/lib/menus';
import type { SectionProps } from './admin-content';

const FOLDERS = ['Book Covers', 'Floral Images', 'Kids Images', 'Pinterest Pins', 'Blog Featured Images', 'Website Assets'];

function SettingsForm({ db, update, notify, storeKey, fields, title, hint, validate, initialOverride }: SectionProps & {
  storeKey: 'settings' | 'seo' | 'appearance'; title: string; hint: string;
  fields: { key: string; label: string; type?: 'text' | 'textarea' | 'url' | 'email' | 'select'; options?: string[]; rows?: number; placeholder?: string }[];
  validate?: (values: Record<string, unknown>) => string | void;
  initialOverride?: Record<string, unknown>;
}) {
  return (
    <div className="a-panel">
      <h2>{title}</h2><p className="hint">{hint}</p>
      <EntityForm initial={{ ...db[storeKey], ...initialOverride }} onCancel={() => notify('No changes saved.')} saveLabel="Save Changes"
        onSave={(v) => {
          const err = validate?.(v);
          if (err) return err;
          const { animations: _ownedByToggle, ...values } = v as Record<string, unknown>;
          update((d) => {
            const next = { ...d, [storeKey]: { ...d[storeKey], ...values } };
            /* SEO Manager is the single editor for Google Analytics /
             * Search Console. Mirror its values to the legacy Settings
             * keys so nothing that read them breaks. */
            if (storeKey === 'seo') {
              next.settings = {
                ...next.settings,
                gaId: String(values.gaId ?? next.settings.gaId ?? ''),
                searchConsole: String(values.searchConsoleVerification ?? next.settings.searchConsole ?? ''),
              };
            }
            return logActivity(next, `${title} updated`);
          });
          notify(`${title} saved.`);
        }}
        fields={fields} />
    </div>
  );
}

export function SeoSection(props: SectionProps) {
  const { db } = props;
  const checklist = [
    ['Homepage SEO title set', Boolean(db.seo.homeSeoTitle)],
    ['Homepage meta description set', Boolean(db.seo.homeMetaDescription)],
    ['Canonical URL configured', Boolean(db.seo.canonicalUrl)],
    ['Google Analytics ID added', Boolean(db.seo.gaId || db.settings.gaId)],
    ['Search Console verification added', Boolean(db.seo.searchConsoleVerification || db.settings.searchConsole)],
    ['All published books have descriptions', db.books.filter((b) => b.status === 'published').every((b) => b.description)],
    ['No fake Review/AggregateRating schema', true],
    ['Sitemap available at /sitemap.xml', true],
    ['Robots rules available at /robots.txt', true],
  ] as const;
  return (
    <>
      <SettingsForm {...props} storeKey="seo" title="SEO Manager"
        initialOverride={{
          gaId: db.seo.gaId || db.settings.gaId || '',
          searchConsoleVerification: db.seo.searchConsoleVerification || db.settings.searchConsole || '',
        }}
        hint="Global SEO settings, including Google Analytics and Search Console (edited only here). Per-book, per-article and per-category SEO fields live in their editors. Structured data is limited to accurate WebSite data — no fake review schema."
        fields={[
          { key: 'siteTitle', label: 'Website Title' },
          { key: 'siteDescription', label: 'Website Description', type: 'textarea', rows: 2 },
          { key: 'homeSeoTitle', label: 'Homepage SEO Title' },
          { key: 'homeMetaDescription', label: 'Homepage Meta Description', type: 'textarea', rows: 2 },
          { key: 'ogImage', label: 'Default Open Graph Image URL', type: 'url' },
          { key: 'canonicalUrl', label: 'Canonical URL', type: 'url' },
          { key: 'gaId', label: 'Google Analytics ID (G-…)' },
          { key: 'searchConsoleVerification', label: 'Search Console Verification Code' },
          { key: 'robots', label: 'Robots.txt Rules', type: 'textarea', rows: 3 },
          { key: 'popularSearches', label: 'Search Settings — Popular Searches (comma separated, shown on the search page)', placeholder: 'floral, mandala, capybara, kids' },
          { key: 'searchSynonyms', label: 'Search Settings — Extra Synonyms (one per line: word = synonym1, synonym2)', type: 'textarea', rows: 3, placeholder: 'bag = tote, carryall' },
        ]} />
      <div className="a-panel"><h2>SEO Checklist</h2>
        <p className="hint">XML sitemap status: generated automatically at <code>/sitemap.xml</code> from published books, categories and articles.</p>
        {checklist.map(([label, ok]) => (
          <p key={label} style={{ margin: '9px 0' }}>{ok ? '✅' : '⚠️'} {label}</p>
        ))}
      </div>
    </>
  );
}

/* Duplicate detection: admin media rows carry proxy URLs, so identical
 * images have different dataUrl strings. Group by size+type first, then
 * compare the actual image bytes (SHA-256) so only true duplicates are
 * offered for removal. */
async function mediaHash(m: MediaFile): Promise<string> {
  const res = await fetch(m.dataUrl);
  const buf = await res.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function rewriteMediaRefs(value: unknown, fromId: string, toId: string): unknown {
  if (typeof value === 'string') return value.split(`/api/img/media/${fromId}`).join(`/api/img/media/${toId}`);
  if (Array.isArray(value)) return value.map((v) => rewriteMediaRefs(v, fromId, toId));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, rewriteMediaRefs(v, fromId, toId)]));
  }
  return value;
}

export function MediaSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState(''); const [folder, setFolder] = useState('All');
  const [alt, setAlt] = useState(''); const [upFolder, setUpFolder] = useState(FOLDERS[0]);
  const [editingMedia, setEditingMedia] = useState<MediaFile | null>(null);
  const [dupGroups, setDupGroups] = useState<MediaFile[][] | null>(null);
  const [scanning, setScanning] = useState(false);
  const list = db.media.filter((m) => (folder === 'All' || m.folder === folder) && m.name.toLowerCase().includes(q.toLowerCase()));
  const findDuplicates = async () => {
    setScanning(true);
    try {
      const bySize = new Map<string, MediaFile[]>();
      for (const m of db.media) {
        const key = `${m.size}|${m.type}`;
        bySize.set(key, [...(bySize.get(key) || []), m]);
      }
      const groups: MediaFile[][] = [];
      for (const candidates of bySize.values()) {
        if (candidates.length < 2) continue;
        const byHash = new Map<string, MediaFile[]>();
        for (const m of candidates) {
          try {
            const h = await mediaHash(m);
            byHash.set(h, [...(byHash.get(h) || []), m]);
          } catch { /* unreadable image: never treated as a duplicate */ }
        }
        for (const g of byHash.values()) if (g.length > 1) groups.push(g);
      }
      setDupGroups(groups);
      notify(groups.length ? `Found ${groups.length} duplicate group(s). Review them below before removing anything.` : 'No duplicate images found — every image in the library is unique.');
    } finally { setScanning(false); }
  };
  const removeDuplicates = () => {
    if (!dupGroups?.length) return;
    const removals = dupGroups.flatMap((g) => g.slice(1).map((dup) => ({ dup, keep: g[0] })));
    confirm({
      title: 'Remove duplicate images?',
      message: `The first copy of each image is kept. These ${removals.length} duplicate(s) will be deleted, and any book/article/product using one is re-pointed to the kept copy:\n${removals.map(({ dup, keep }) => `• “${dup.name}” → kept copy “${keep.name}”`).join('\n')}`,
      confirmLabel: 'Remove duplicates',
      onConfirm: () => {
        update((d) => {
          let next = { ...d, media: d.media.filter((m) => !removals.some(({ dup }) => dup.id === m.id)) };
          for (const { dup, keep } of removals) {
            next = {
              ...next,
              books: rewriteMediaRefs(next.books, dup.id, keep.id) as typeof next.books,
              articles: rewriteMediaRefs(next.articles, dup.id, keep.id) as typeof next.articles,
              capybaraProducts: rewriteMediaRefs(next.capybaraProducts, dup.id, keep.id) as typeof next.capybaraProducts,
              categories: rewriteMediaRefs(next.categories, dup.id, keep.id) as typeof next.categories,
              appearance: rewriteMediaRefs(next.appearance, dup.id, keep.id) as typeof next.appearance,
              seo: rewriteMediaRefs(next.seo, dup.id, keep.id) as typeof next.seo,
              settings: rewriteMediaRefs(next.settings, dup.id, keep.id) as typeof next.settings,
            };
          }
          return logActivity(next, `Removed ${removals.length} duplicate media image(s)`);
        });
        setDupGroups(null);
        notify(`Removed ${removals.length} duplicate image(s). Kept copies and all references updated.`);
      },
    });
  };
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    if (!file.type.startsWith('image/')) { notify('Only image files are allowed.'); return; }
    if (file.size > 8000000) { notify('Image is larger than 8 MB. Please use a smaller file.'); return; }
    // Auto-compress before saving: base64 rows must stay small or pages load slowly.
    compressImageFile(file).then(({ dataUrl, size, type }) => {
      const item: MediaFile = { id: uid(), name: file.name, folder: upFolder, alt: alt || file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '), size, type, dataUrl, uploadedAt: new Date().toISOString().slice(0, 10) };
      update((d) => logActivity({ ...d, media: [item, ...d.media] }, `Media uploaded: ${file.name}`));
      notify(`Uploaded ${file.name} to ${upFolder}. Use only images you are authorized to use.`);
    }).catch((e) => notify(e instanceof Error ? e.message : 'Could not read that image file.'));
  };
  return (
    <div className="a-panel">
      <h2>Media Library</h2>
      <p className="hint">Authorized images only. Locally, uploads are stored in this browser; in production they move to Supabase Storage.</p>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <SearchBar value={q} onChange={setQ} placeholder="Search images…" />
        <select value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Filter by folder"
          style={{ padding: '11px 14px', borderRadius: 999, background: '#171B24', color: '#F5F5F5', border: '1px solid #2C3345' }}>
          <option>All</option>{FOLDERS.map((f) => <option key={f}>{f}</option>)}
        </select>
      </div>
      <div className="a-panel" style={{ background: '#171B24' }}>
        <h3 style={{ marginBottom: 12 }}>Upload Image</h3>
        <div className="a-form">
          <div><label>Folder</label>
            <select value={upFolder} onChange={(e) => setUpFolder(e.target.value)}>{FOLDERS.map((f) => <option key={f}>{f}</option>)}</select></div>
          <div><label>Image ALT Text</label>
            <input value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="Describe the image for accessibility & SEO" /></div>
          <div className="full"><label>Image File</label><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onFile} /></div>
        </div>
      </div>
      <div className="a-panel" style={{ background: '#171B24', marginTop: 18 }}>
        <h3 style={{ marginBottom: 8 }}>Duplicate Images</h3>
        <p className="hint">Scans the library and compares actual image bytes. Nothing is deleted until you review the list and confirm; the first copy of each image is always kept, and anything using a removed copy is re-pointed to the kept one.</p>
        <div className="a-row" style={{ marginTop: 10 }}>
          <button className="a-btn dark" onClick={findDuplicates} disabled={scanning}>{scanning ? 'Scanning…' : 'Find Duplicates'}</button>
          {dupGroups && dupGroups.length > 0 && <button className="a-btn danger" onClick={removeDuplicates}>Remove Duplicates (keep first copy)</button>}
        </div>
        {dupGroups && dupGroups.length > 0 && (
          <div style={{ marginTop: 14 }}>
            {dupGroups.map((g) => (
              <div key={g[0].id} className="a-row" style={{ alignItems: 'center', gap: 12, marginBottom: 10 }}>
                <div className="a-thumb" style={{ width: 72, height: 72 }}><img src={g[0].dataUrl} alt={g[0].alt} /></div>
                <p style={{ color: '#A0A6B2', fontSize: 14, margin: 0 }}>
                  <strong style={{ color: '#F5F5F5' }}>{g.length} identical copies</strong> ({(g[0].size / 1024).toFixed(0)} KB)<br />
                  Keep: “{g[0].name}” ({g[0].folder})<br />
                  Remove: {g.slice(1).map((m) => `“${m.name}” (${m.folder})`).join(', ')}
                </p>
              </div>
            ))}
          </div>
        )}
        {dupGroups && dupGroups.length === 0 && <p style={{ color: '#A0A6B2', marginTop: 10 }}>No duplicates — every image is unique.</p>}
      </div>
      {editingMedia && (
        <div className="a-panel" style={{ background: '#171B24', marginTop: 18 }}>
          <h3 style={{ marginBottom: 8 }}>Edit Image</h3>
          <EntityForm initial={{ ...editingMedia }} onCancel={() => setEditingMedia(null)} saveLabel="Save Image"
            onSave={(v) => {
              const item = { ...editingMedia, ...v } as MediaFile;
              update((d) => ({ ...d, media: d.media.map((x) => x.id === item.id ? item : x) }));
              setEditingMedia(null); notify('Image updated.');
            }} fields={[
              { key: 'name', label: 'File Name', required: true },
              { key: 'folder', label: 'Folder', type: 'select', options: FOLDERS },
              { key: 'alt', label: 'ALT Text (accessibility & SEO)', type: 'textarea', rows: 2 },
            ]} />
        </div>
      )}
      <div className="a-cards" style={{ marginTop: 20 }}>
        {list.map((m) => (
          <div className="a-card" key={m.id}>
            <div className="a-thumb"><img src={m.dataUrl} alt={m.alt} /></div>
            <h3 style={{ fontSize: 15, margin: '12px 0 4px', wordBreak: 'break-all' }}>{m.name}</h3>
            <p style={{ color: '#A0A6B2', fontSize: 13 }}>{m.folder} · {(m.size / 1024).toFixed(0)} KB · {m.type} · {m.uploadedAt}<br />ALT: {m.alt}</p>
            <div className="a-row" style={{ marginTop: 12 }}>
              <button className="a-btn dark small" onClick={async () => { await navigator.clipboard.writeText(m.dataUrl || m.name); notify('Image reference copied. Paste it into a cover or image URL field.'); }}>Copy Reference</button>
              <button className="a-btn dark small" onClick={() => setEditingMedia({ ...m })}>Edit</button>
              <button className="a-btn danger small" onClick={() => confirm({ title: 'Delete this image?', message: `“${m.name}” will be permanently deleted. This cannot be undone.`, onConfirm: () => { update((d) => ({ ...d, media: d.media.filter((x) => x.id !== m.id) })); notify('Image deleted.'); } })}>Delete</button>
            </div>
          </div>
        ))}
      </div>
      {!list.length && <p style={{ color: '#A0A6B2' }}>No images in this view yet.</p>}
    </div>
  );
}

/* ---------------- Header / Footer Menus (site_settings JSON, no SQL) ---------------- */
function MenuManager({ db, update, notify, menuKey, title }: SectionProps & { menuKey: MenuKey; title: string }) {
  const confirm = useConfirm();
  const items = parseMenu(db.settings, menuKey);
  const [newLabel, setNewLabel] = useState('');
  const [newHref, setNewHref] = useState('');
  const save = (next: MenuItem[], msg: string) => {
    update((d) => logActivity({ ...d, settings: { ...d.settings, [menuKey]: JSON.stringify(next) } }, `${title} updated`));
    notify(msg);
  };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    const next = [...items]; [next[i], next[j]] = [next[j], next[i]];
    save(next, 'Menu order saved.');
  };
  return (
    <div className="a-panel">
      <h2>{title}</h2>
      <p className="hint">Add, rename, reorder, hide/show or delete menu items. Built-in items can be hidden (the page itself still works); custom items can be deleted. Changes show on the website after saving.</p>
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Label</th><th>URL</th><th>Type</th><th>Visible</th><th>Actions</th></tr></thead>
        <tbody>{items.flatMap((item, i) => [
          <tr key={item.id}>
            <td><strong>{item.label}</strong>{item.children?.length ? <><br /><small style={{ color: '#A0A6B2' }}>Dropdown menu — {item.children.length} item(s) inside</small></> : null}</td><td>{item.href}</td>
            <td>{item.builtin ? 'Built-in' : 'Custom'}</td>
            <td>{item.hidden ? 'Hidden' : 'Shown'}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => move(i, -1)} disabled={i === 0}>↑ Up</button>
              <button className="a-btn dark small" onClick={() => move(i, 1)} disabled={i === items.length - 1}>↓ Down</button>
              <button className="a-btn dark small" onClick={() => {
                const label = window.prompt('Edit menu label', item.label)?.trim();
                if (!label) return;
                const href = window.prompt('Edit menu URL (start with / for this website)', item.href)?.trim();
                if (!href || !(/^(\/|https:\/\/)/.test(href))) { notify('URL must start with / or https://'); return; }
                save(items.map((x) => x.id === item.id ? { ...x, label, href } : x), 'Menu item saved.');
              }}>Edit</button>
              <button className="a-btn dark small" onClick={() =>
                save(items.map((x) => x.id === item.id ? { ...x, hidden: !x.hidden } : x),
                  item.hidden ? `Shown in menu: ${item.label}` : `Hidden from menu (page still works): ${item.label}`)}>
                {item.hidden ? 'Show' : 'Hide'}</button>
              {item.builtin
                ? <button className="a-btn danger small" onClick={() =>
                    save(items.map((x) => x.id === item.id ? { ...x, hidden: true } : x),
                      `Built-in item hidden: ${item.label}. Use Show to bring it back.`)}>Delete (Hide)</button>
                : <button className="a-btn danger small" onClick={() => confirm({
                    title: 'Delete this menu item?', message: `“${item.label}” will be removed from this menu.`,
                    onConfirm: () => save(items.filter((x) => x.id !== item.id), 'Menu item deleted.'),
                  })}>Delete</button>}
            </div></td>
          </tr>,
          ...(item.children || []).map((child) => (
            <tr key={child.id}>
              <td style={{ paddingLeft: 28 }}>↳ {child.label}</td><td>{child.href}</td>
              <td>{child.builtin ? 'Built-in' : 'Custom'}</td>
              <td>{child.hidden ? 'Hidden' : 'Shown'}</td>
              <td><div className="a-row">
                <button className="a-btn dark small" onClick={() => {
                  const label = window.prompt('Edit menu label', child.label)?.trim();
                  if (!label) return;
                  const href = window.prompt('Edit menu URL (start with / for this website)', child.href)?.trim();
                  if (!href || !(/^(\/|https:\/\/)/.test(href))) { notify('URL must start with / or https://'); return; }
                  save(items.map((x) => x.id === item.id ? { ...x, children: (x.children || []).map((c) => c.id === child.id ? { ...c, label, href } : c) } : x), 'Menu item saved.');
                }}>Edit</button>
                <button className="a-btn dark small" onClick={() =>
                  save(items.map((x) => x.id === item.id ? { ...x, children: (x.children || []).map((c) => c.id === child.id ? { ...c, hidden: !c.hidden } : c) } : x),
                    child.hidden ? `Shown in menu: ${child.label}` : `Hidden from menu (page still works): ${child.label}`)}>
                  {child.hidden ? 'Show' : 'Hide'}</button>
              </div></td>
            </tr>
          )),
        ])}</tbody></table></div>
      <div className="a-row" style={{ marginTop: 16, flexWrap: 'wrap' }}>
        <input className="a-search" style={{ marginLeft: 0 }} value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="New item label" aria-label="New menu item label" />
        <input className="a-search" style={{ marginLeft: 0 }} value={newHref} onChange={(e) => setNewHref(e.target.value)} placeholder="/page or https://…" aria-label="New menu item URL" />
        <button className="a-btn" onClick={() => {
          const label = newLabel.trim(); const href = newHref.trim();
          if (!label || !(/^(\/|https:\/\/)/.test(href))) { notify('Enter a label and a URL starting with / or https://'); return; }
          save([...items, { id: uid(), label, href }], `Menu item added: ${label}`);
          setNewLabel(''); setNewHref('');
        }}>+ Add Menu Item</button>
        <button className="a-btn dark" onClick={() => confirm({
          title: 'Reset this menu?', message: 'This menu returns to the original default items and order.',
          onConfirm: () => save(DEFAULT_MENUS[menuKey], 'Menu reset to defaults.'),
        })}>Reset to Default</button>
      </div>
    </div>
  );
}

export function MenusSection(props: SectionProps) {
  return (
    <>
      <MenuManager {...props} menuKey="headerMenu" title="Header Menu" />
      <MenuManager {...props} menuKey="footerExploreMenu" title="Footer Menu — Explore" />
      <MenuManager {...props} menuKey="footerTrustMenu" title="Footer Menu — Trust & Legal" />
      <div className="a-panel">
        <h2>Footer — Categories &amp; Our More Websites</h2>
        <p className="hint">Footer Categories follow Categories management (Hide a category there to remove it here and from search). “Our More Websites” and social links are edited in Settings; clear a name/URL there to hide it.</p>
      </div>
    </>
  );
}

export function AppearanceSection(props: SectionProps) {
  const { db, update, notify } = props;
  const animationsOn = (db.appearance.animations || 'on').toLowerCase() !== 'off';
  const setAnimations = (on: boolean) => {
    update((d) => logActivity({ ...d, appearance: { ...d.appearance, animations: on ? 'on' : 'off' } },
      `Website animations turned ${on ? 'ON (subtle)' : 'OFF'}`));
    notify(on ? 'Animations ON — subtle fade/slide-in, gentle card hover lift and image zoom.' : 'Animations OFF — the website will be completely still.');
  };
  return (
    <>
      <SettingsForm {...props} storeKey="appearance" title="Website Appearance"
        hint="Logo, hero and footer content. The preview below updates from your saved values."
        fields={[
          { key: 'logoText', label: 'Website Logo Text' },
          { key: 'faviconUrl', label: 'Favicon URL', type: 'url' },
          { key: 'heroHeading', label: 'Hero Heading' },
          { key: 'heroDescription', label: 'Hero Description', type: 'textarea', rows: 2 },
          { key: 'heroImage', label: 'Homepage Hero Image URL', type: 'url' },
          { key: 'footerText', label: 'Footer Content', type: 'textarea', rows: 2 },
        ]} />
      <div className="a-panel">
        <h2>Animations</h2>
        <p className="hint">Subtle, premium motion only: sections and cards fade/slide in gently while scrolling, cards lift on hover, images zoom slowly, hero enters softly. No popups, nothing heavy. Visitors who prefer reduced motion always get a still website.</p>
        <p style={{ margin: '12px 0' }}>Current setting: <strong>{animationsOn ? 'On — Subtle' : 'Off — No animations'}</strong></p>
        <div className="a-row">
          <button className="a-btn" onClick={() => setAnimations(true)} disabled={animationsOn}>Turn Animations On (Subtle)</button>
          <button className="a-btn dark" onClick={() => setAnimations(false)} disabled={!animationsOn}>Turn Animations Off</button>
        </div>
      </div>
      <MenusSection {...props} />
      <div className="a-panel"><h2>Live Preview</h2>
        <div style={{ background: '#FAF8F3', color: '#263D32', borderRadius: 16, padding: 36, textAlign: 'center' }}>
          <p style={{ letterSpacing: '.18em', fontSize: 12, fontWeight: 700, color: '#C3A66A' }}>{db.appearance.logoText.toUpperCase()}</p>
          <h2 style={{ fontFamily: 'Georgia,serif', color: '#263D32', fontSize: 38, margin: '12px 0' }}>{db.appearance.heroHeading}</h2>
          <p style={{ color: '#4A4A44' }}>{db.appearance.heroDescription}</p>
          <p style={{ marginTop: 18 }}><span style={{ background: '#263D32', color: '#fff', padding: '12px 24px', borderRadius: 999, fontWeight: 700 }}>Explore Coloring Books</span></p>
          <p style={{ marginTop: 22, color: '#6B6A63', fontSize: 14 }}>{db.appearance.footerText}</p>
        </div>
        <p className="hint" style={{ marginTop: 14 }}>Homepage featured categories and books are controlled with the Featured toggle in Books Management and the category list.</p>
      </div>
    </>
  );
}

export function UsersSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const blank = (): AdminUser => ({ id: uid(), name: '', email: '', role: 'Author', status: 'invited' });
  return (
    <div className="a-panel">
      <h2>User Management</h2>
      <p className="hint">Roles: <strong>Super Admin</strong> (full access), <strong>Editor</strong> (content &amp; books), <strong>Author</strong> (own articles &amp; drafts).
        In production these map to Supabase Auth users with Row Level Security from <code>supabase/schema.sql</code>. No passwords are stored here.</p>
      <button className="a-btn" onClick={() => setEditing(blank())}>+ Add User</button>
      {editing && <div className="a-panel" style={{ background: '#171B24', marginTop: 18 }}>
        <EntityForm initial={{ ...editing }} onCancel={() => setEditing(null)} saveLabel="Save User"
          onSave={(v) => {
            const user = { ...editing, ...v } as AdminUser;
            if (db.users.some((u) => u.email === user.email && u.id !== user.id)) return 'That email already has a user record.';
            update((d) => logActivity({ ...d, users: d.users.some((u) => u.id === user.id) ? d.users.map((u) => u.id === user.id ? user : u) : [...d.users, user] }, `User saved: ${user.email} (${user.role})`));
            setEditing(null); notify('User saved. In production, invite them through Supabase Auth.');
          }} fields={[
            { key: 'name', label: 'Full Name', required: true },
            { key: 'email', label: 'Email', type: 'email', required: true },
            { key: 'role', label: 'Role', type: 'select', options: ['Super Admin', 'Editor', 'Author'] },
            { key: 'status', label: 'Status', type: 'select', options: ['active', 'invited', 'disabled'] },
          ]} />
      </div>}
      <div className="a-table-wrap" style={{ marginTop: 18 }}><table className="a-table">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{db.users.map((u) => (
          <tr key={u.id}><td><strong>{u.name}</strong></td><td>{u.email}</td><td>{u.role}</td><td>{badge(u.status)}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => setEditing({ ...u })}>Edit</button>
              <button className="a-btn dark small" onClick={() => { update((d) => ({ ...d, users: d.users.map((x) => x.id === u.id ? { ...x, status: x.status === 'disabled' ? 'active' : 'disabled' } : x) })); notify(u.status === 'disabled' ? 'User enabled.' : 'User disabled (hidden from active access).'); }}>{u.status === 'disabled' ? 'Enable' : 'Disable'}</button>
              <button className="a-btn danger small" onClick={() => confirm({ title: 'Remove this user?', message: `${u.email} will be permanently removed. This cannot be undone.`, confirmLabel: 'Remove permanently', onConfirm: () => { update((d) => ({ ...d, users: d.users.filter((x) => x.id !== u.id) })); notify('User removed.'); } })}>Delete</button>
            </div></td></tr>))}
        </tbody></table></div>
      {!db.users.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>No admin profiles yet. The first Supabase Auth account becomes Super Admin; add editors and authors here (they also need a Supabase Auth account with the same email to sign in).</p>}
      <div className="a-panel" style={{ background: '#171B24', marginTop: 20 }}>
        <h3>Security</h3>
        <p className="hint" style={{ marginTop: 8 }}>{supabaseConfigured ? 'Supabase Auth login, session logout, role-based profiles, Row Level Security on every table, input validation on every form, and activity logging. Secrets are never exposed in frontend code.' : 'Local mode: hashed-password gate in this browser, session logout, role-based access, input validation and activity logging. Set the Supabase env vars for production Auth + RLS.'}</p>
      </div>
    </div>
  );
}

/* Country Lock status (2026-12-20): shows the live lock state and
 * whether THIS browser currently holds the owner's bypass cookie,
 * so the owner can confirm his full access at a glance. The lock
 * itself is edited in the two Country Lock fields above. */
function CountryLockStatusPanel({ db, notify }: SectionProps) {
  const lock = parseCountryLockSettings(db.settings);
  const [status, setStatus] = useState<{ configured: boolean; bypassActive: boolean; expiresAt: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const res = await fetch('/api/country-lock/bypass');
      if (res.ok) setStatus(await res.json());
    } catch { /* status stays unknown; panel says so */ }
  };
  useEffect(() => { void load(); }, []);
  const refreshAccess = async () => {
    setBusy(true);
    try {
      let token: string | undefined;
      if (supabaseConfigured) {
        const { data } = await getSupabase()?.auth.getSession() ?? { data: { session: null } };
        token = data.session?.access_token;
      }
      const res = await fetch('/api/country-lock/bypass', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) notify('Owner access refreshed on this browser. Customer pages will open from Bangladesh for 30 days.');
      else notify('Owner access could not be refreshed. Check the server secret note below, then try again.');
      await load();
    } finally { setBusy(false); }
  };
  const fmt = (iso: string | null) => iso
    ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }) + ' (Asia/Dhaka)' : '—';
  return (
    <div className="a-panel">
      <h2>Country Lock Status</h2>
      <p className="hint">Visitors from blocked countries see a polite “Not available in your region” page instead of the website. The Admin panel always stays reachable, and after you sign in here this browser can also open customer pages from Bangladesh. Turn the lock off above at any time to open the site to everyone again.</p>
      <p style={{ margin: '9px 0' }}>{lock.enabled ? '🔒' : '🔓'} Lock: <strong>{lock.enabled ? 'ON' : 'OFF'}</strong>{lock.enabled ? ` — blocked countries: ${lock.countries.join(', ')}` : ''}</p>
      <p style={{ margin: '9px 0' }}>{status?.bypassActive ? '✅' : '⚠️'} Owner access on this browser: <strong>{status === null ? 'checking…' : status.bypassActive ? `Active until ${fmt(status.expiresAt)}` : 'Not active'}</strong></p>
      <p style={{ margin: '9px 0' }}>{status?.configured ? '✅' : '⚠️'} Server secret: <strong>{status === null ? 'checking…' : status.configured ? 'Configured' : 'Missing — set COUNTRY_LOCK_SECRET in Vercel env vars (long random value), then redeploy'}</strong></p>
      <div className="a-row" style={{ marginTop: 12 }}>
        <button className="a-btn" onClick={refreshAccess} disabled={busy}>{busy ? 'Refreshing…' : 'Refresh Owner Access on This Browser'}</button>
      </div>
    </div>
  );
}

export function SettingsSection(props: SectionProps) {
  return (
    <>
    <SettingsForm {...props} storeKey="settings" title="Settings"
      hint="General, affiliate, social, email and integration settings. Google Analytics and Search Console are managed in SEO Manager. Header/footer menus are managed in Website Appearance. Sensitive values (API keys, SMTP passwords) belong in server environment variables — see .env.example — never in this form or frontend code."
      fields={[
        { key: 'siteName', label: 'Website Name' },
        { key: 'siteUrl', label: 'Website URL', type: 'url' },
        { key: 'timezone', label: 'Time Zone' },
        { key: 'language', label: 'Default Language' },
        { key: 'currency', label: 'Currency' },
        { key: 'amazonAssociatesId', label: 'Amazon Associates ID (provided by owner)' },
        { key: 'trackingId', label: 'Default Tracking ID' },
        { key: 'disclosure', label: 'Affiliate Disclosure Text', type: 'textarea', rows: 2 },
        { key: 'pinterestUrl', label: 'Pinterest URL', type: 'url' },
        { key: 'instagramUrl', label: 'Instagram URL', type: 'url' },
        { key: 'capybaraHeading', label: 'Capybara Page (/capybara) — Heading (empty = “Capybara Corner”)' },
        { key: 'capybaraIntro', label: 'Capybara Page — Intro Text (empty = default)', type: 'textarea', rows: 3 },
        { key: 'capybaraInstagramUrl', label: 'Capybara Page — Capybara Instagram URL (empty = main Instagram URL)', type: 'url', placeholder: 'https://www.instagram.com/your-capybara-page' },
        { key: 'capybaraSuppliesVisible', label: 'Capybara Page — Gel Pens & Writing Shelf: Show? (empty or on = show, off = hide; gel-pen products from Admin → Capybara Collection appear there)', placeholder: 'on' },
        { key: 'capybaraSuppliesHeading', label: 'Capybara Page — Gel Pens & Writing Shelf Heading (empty = “Capybara Gel Pens & Writing”)' },
        { key: 'homeServicesVisible', label: 'Homepage “What You’ll Find Here” Section — Show? (empty or on = show, off = hide)', placeholder: 'on' },
        { key: 'homeServicesEyebrow', label: 'Homepage Services Section — Small Top Line (empty = default)' },
        { key: 'homeServicesHeading', label: 'Homepage Services Section — Heading (empty = “What You’ll Find Here”)' },
        { key: 'homeServicesIntro', label: 'Homepage Services Section — Intro Text (empty = default)', type: 'textarea', rows: 3 },
        { key: 'homeServicesNote', label: 'Homepage Services Section — Amazon Affiliate Note (empty = default; disclosure line always shows)', type: 'textarea', rows: 3 },
        { key: 'homeServicesHiddenCards', label: 'Homepage Services Section — Hide Cards (comma list: books, reviews, capybara, blog)', placeholder: 'e.g. capybara, blog' },
        { key: 'facebookUrl', label: 'Facebook URL', type: 'url' },
        { key: 'moreWebsiteName', label: 'Footer “Our More Websites” — Website Name (clear to hide)' },
        { key: 'moreWebsiteUrl', label: 'Footer “Our More Websites” — Website URL', type: 'url', placeholder: 'https://teamitcenter.com' },
        { key: 'moreWebsiteDescription', label: 'Footer “Our More Websites” — Short Description' },
        { key: 'moreWebsite2Name', label: 'Footer “Our More Websites” #2 — Website Name (clear to hide)' },
        { key: 'moreWebsite2Url', label: 'Footer “Our More Websites” #2 — Website URL', type: 'url', placeholder: 'https://wildwayprints.com/' },
        { key: 'moreWebsite2Description', label: 'Footer “Our More Websites” #2 — Short Description' },
        { key: 'moreWebsite3Name', label: 'Footer “Our More Websites” #3 — Website Name (clear to hide)' },
        { key: 'moreWebsite3Url', label: 'Footer “Our More Websites” #3 — Website URL', type: 'url', placeholder: 'https://findfreelancer.vercel.app' },
        { key: 'moreWebsite3Description', label: 'Footer “Our More Websites” #3 — Short Description' },
        { key: 'adminEmail', label: 'Admin Email', type: 'email' },
        { key: 'adsensePublisherId', label: 'Google AdSense Publisher ID (leave empty until approved; ads show on blog articles only)', placeholder: 'ca-pub-0000000000000000' },
        { key: 'adsenseSlotId', label: 'Google AdSense Article Ad Slot ID (optional, numbers only)', placeholder: '1234567890' },
        { key: 'countryLockEnabled', label: 'Country Lock — Block Listed Countries from the Website (on = block, off = open to everyone)', placeholder: 'on' },
        { key: 'countryLockCountries', label: 'Country Lock — Blocked Countries (2-letter codes, comma separated; empty = BD)', placeholder: 'BD' },
      ]}
      validate={(v) => {
        const pub = String(v.adsensePublisherId || '').trim();
        if (pub && !isValidAdsensePublisherId(pub)) return 'AdSense Publisher ID must look like ca-pub-1234567890123456, or be left empty.';
        const slot = String(v.adsenseSlotId || '').trim();
        if (slot && !isValidAdsenseSlotId(slot)) return 'AdSense Slot ID must be numbers only, or be left empty.';
        const moreUrl = String(v.moreWebsiteUrl || '').trim();
        if (moreUrl && !/^https:\/\/[^\s]+$/.test(moreUrl)) return '“Our More Websites” URL must start with https://, or be left empty to hide it.';
        const capyUrl = String(v.capybaraInstagramUrl || '').trim();
        if (capyUrl && !/^https:\/\/[^\s]+$/.test(capyUrl)) return 'Capybara Instagram URL must start with https://, or be left empty.';
        const capySuppliesVisible = String(v.capybaraSuppliesVisible || '').trim().toLowerCase();
        if (capySuppliesVisible && capySuppliesVisible !== 'on' && capySuppliesVisible !== 'off')
          return 'Capybara gel pens shelf visibility must be on, off, or left empty.';
        const svcVisible = String(v.homeServicesVisible || '').trim().toLowerCase();
        if (svcVisible && svcVisible !== 'on' && svcVisible !== 'off')
          return 'Homepage services section visibility must be on, off, or left empty.';
        const svcKeys = ['books', 'reviews', 'capybara', 'blog'];
        const svcHidden = String(v.homeServicesHiddenCards || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
        const svcBad = svcHidden.find((k) => !svcKeys.includes(k));
        if (svcBad) return `Unknown services card “${svcBad}”. Use only: ${svcKeys.join(', ')}.`;
        const lockEnabled = String(v.countryLockEnabled || '').trim().toLowerCase();
        if (lockEnabled && lockEnabled !== 'on' && lockEnabled !== 'off')
          return 'Country Lock must be on, off, or left empty (empty = on).';
        const lockCountriesErr = validateCountryListInput(String(v.countryLockCountries || ''));
        if (lockCountriesErr) return lockCountriesErr;
      }} />
    <CountryLockStatusPanel {...props} />
    </>
  );
}

export function BackupSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const exportAll = () => {
    download(`coloring-book-edit-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(db, null, 2));
    update((d) => logActivity(d, 'Backup exported (JSON)'));
    notify('Backup exported. Store it somewhere safe; it contains your content and settings.');
  };
  const importFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    file.text().then((text) => {
      try {
        const parsed = JSON.parse(text) as DB;
        if (!Array.isArray(parsed.books) || !Array.isArray(parsed.categories)) throw new Error('shape');
        confirm({ title: 'Restore this backup?', message: 'Current content will be replaced by the backup. This cannot be undone.',
          confirmLabel: 'Restore backup',
          onConfirm: () => {
            update(() => logActivity({ ...seedDB(), ...parsed }, 'Backup restored from JSON'));
            notify('Backup restored successfully.');
          } });
      } catch { notify('That file is not a valid Coloring Book Edit backup.'); }
    });
  };
  return (
    <div className="a-panel">
      <h2>Backup &amp; Maintenance</h2>
      <p className="hint">Export a full JSON backup of books, articles, categories, capybara products, media metadata and settings. In Supabase mode, restoring a backup writes it back to the database; also keep Supabase's own database backups in mind.</p>
      <div className="a-row">
        <button className="a-btn" onClick={exportAll}>Export Backup (JSON)</button>
        <label className="a-btn dark" style={{ cursor: 'pointer' }}>Restore Backup
          <input type="file" accept="application/json" onChange={importFile} style={{ display: 'none' }} /></label>
        <button className="a-btn dark" onClick={() => download('media-index.json', JSON.stringify(db.media.map(({ dataUrl, ...m }) => m), null, 2))}>Export Media Index</button>
      </div>
      <div className="a-panel" style={{ background: '#171B24', marginTop: 22 }}>
        <h3>Maintenance Mode</h3>
        <p className="hint" style={{ marginTop: 8 }}>When on, visitors see a maintenance banner. The message is editable in Settings.</p>
        <label className="toggle">
          <input type="checkbox" checked={db.maintenance}
            onChange={(e) => { update((d) => logActivity({ ...d, maintenance: e.target.checked }, `Maintenance mode ${e.target.checked ? 'ON' : 'OFF'}`)); notify(`Maintenance mode ${e.target.checked ? 'on' : 'off'}.`); }} />
          Maintenance mode {db.maintenance ? 'ON' : 'OFF'}
        </label>
      </div>
      <div className="a-panel" style={{ background: '#171B24' }}>
        <h3>System Health</h3>
        <p style={{ margin: '10px 0' }}>✅ Public site and admin loaded</p>
        <p style={{ margin: '10px 0' }}>{db.settings.amazonAssociatesId ? '✅' : '⚠️'} Amazon Associates ID {db.settings.amazonAssociatesId ? 'configured' : 'not added yet'}</p>
        <p style={{ margin: '10px 0' }}>{(db.books.filter((b) => b.affiliateLink).length + db.capybaraProducts.filter((x) => x.amazonUrl).length) ? '✅' : '⚠️'} {db.books.filter((b) => b.affiliateLink).length + db.capybaraProducts.filter((x) => x.amazonUrl).length} Amazon link(s) configured on books and capybara products</p>
        <p style={{ margin: '10px 0' }}>{supabaseConfigured ? '✅ Supabase mode — data saves to your Supabase database.' : '⚠️ Local mode — Supabase env vars are not set, data stays in this browser.'}</p>
        <h3 style={{ marginTop: 20 }}>Recent Activity / Error Log</h3>
        {db.activity.length ? db.activity.slice(0, 12).map((a) => (
          <p key={a.id} style={{ color: '#A0A6B2', margin: '7px 0', fontSize: 14 }}>{new Date(a.date).toLocaleString()} — {a.text}</p>
        )) : <p style={{ color: '#A0A6B2', marginTop: 8 }}>No activity recorded yet.</p>}
      </div>
    </div>
  );
}

/* Improvement 06 (2026-12-13): Contact messages inbox. Submissions were
 * saved to the feedback table with no admin viewer; this section lists
 * them read-only apart from status (new/read/replied). Records are never
 * deleted from here. */
export function FeedbackSection({ notify }: SectionProps) {
  const [rows, setRows] = useState<Feedback[]>([]);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const load = async () => {
    setState('loading');
    const res = await fetchFeedback();
    if (res.ok) { setRows(res.rows); setState('ok'); } else setState('error');
  };
  useEffect(() => { void load(); }, []);
  const mark = async (row: Feedback, status: Feedback['status']) => {
    const ok = await setFeedbackStatus(row.id, status);
    if (ok) { setRows((r) => r.map((x) => (x.id === row.id ? { ...x, status } : x))); notify(`Message marked ${status}.`); }
    else notify('Could not update the message status. Please try again.');
  };
  return (
    <div className="a-panel">
      <h2>Contact Messages</h2>
      <p className="hint">Messages sent through the website contact form. Reply to the sender by email; mark messages read or replied here. Messages are never deleted from this panel.</p>
      <div className="a-row" style={{ margin: '10px 0' }}>
        <button className="a-btn" onClick={() => void load()}>Refresh</button>
        <span style={{ color: '#A0A6B2' }}>{state === 'ok' ? `${rows.length} message(s), ${rows.filter((r) => r.status === 'new').length} new` : ''}</span>
      </div>
      {state === 'loading' && <p style={{ color: '#A0A6B2' }}>Loading messages…</p>}
      {state === 'error' && <p style={{ color: '#E8A0A0' }}>Messages could not be loaded right now. Please use Refresh to try again.</p>}
      {state === 'ok' && rows.length === 0 && <p style={{ color: '#A0A6B2' }}>No contact messages yet.</p>}
      {rows.map((r) => (
        <div key={r.id} style={{ border: '1px solid #2A3040', borderRadius: 10, padding: 14, margin: '10px 0' }}>
          <p style={{ margin: '0 0 4px' }}><strong>{r.name}</strong> · {r.email} · {r.date} · <span style={{ color: r.status === 'new' ? '#B9A27A' : '#A0A6B2' }}>{r.status}</span></p>
          {r.subject && <p style={{ margin: '0 0 4px', color: '#C9CDD6' }}>Subject: {r.subject}</p>}
          <p style={{ margin: '0 0 10px', whiteSpace: 'pre-wrap' }}>{r.message}</p>
          <div className="a-row">
            {r.status === 'new' && <button className="a-btn" onClick={() => void mark(r, 'read')}>Mark read</button>}
            {r.status !== 'replied' && <button className="a-btn" onClick={() => void mark(r, 'replied')}>Mark replied</button>}
            <a className="a-btn dark" href={`mailto:${r.email}`}>Reply by email</a>
          </div>
        </div>
      ))}
    </div>
  );
}
