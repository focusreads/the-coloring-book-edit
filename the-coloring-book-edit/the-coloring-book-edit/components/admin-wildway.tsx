'use client';
import { useState } from 'react';
import { DB, MediaFile, uid } from '@/lib/types';
import {
  MAX_WILWAY_ADS, WILWAY_ACTIVE_PLACEMENTS, WILWAY_PLACEMENTS, WILWAY_THEMES,
  isWildwayUrl, type WildwayAd,
} from '@/lib/wildway-ads';
import { logActivity } from '@/lib/store';
import { compressImageFile } from '@/lib/image';
import { EntityForm, SearchBar, badge, useConfirm } from './admin-ui';

export type Update = (updater: (db: DB) => DB) => void;
export interface SectionProps { db: DB; update: Update; notify: (m: string) => void; }

const normList = (v: unknown, allowed: string[]): string[] => {
  const raw = Array.isArray(v) ? v.map(String) : String(v ?? '').split(',');
  const out: string[] = [];
  for (const x of raw) {
    const t = x.trim().toLowerCase();
    if (t && allowed.includes(t) && !out.includes(t)) out.push(t);
  }
  return out;
};

/* ---------------- Wildway Ads (site_settings JSON, key 'wildwayAds') ----------------
 * Owner's own shop (wildwayprints.com) design ads. Zero SQL, same
 * pattern as the Capybara Collection. Until the first save here,
 * the website shows the three owner-approved default ads
 * (lib/wildway-ads.ts); the first save persists this list and the
 * defaults stop applying. Only wildwayprints.com URLs are accepted,
 * so a typo can never send buyers to another store. */
const PLACEMENT_LABELS: Record<string, string> = {
  P1: 'Capybara page shelf (P1)',
  A1: 'Article end block (A1)',
  H1: 'Homepage section (H1)',
  B1: 'Blog in-feed card (B1)',
  K1: 'Book page strip (K1)',
  C1: 'Category page strip (C1)',
  L1: 'Collections strip (L1)',
  R1: 'Reviews index strip (R1)',
  R2: 'Review page strip (R2)',
  T1: 'Printable hub cards (T1)',
  M1: 'Comparisons strip (M1)',
};

export function WildwayAdsSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<WildwayAd | null>(null);
  const [master, setMaster] = useState((db.settings.wildwayAdsEnabled || 'on') === 'off' ? 'off' : 'on');
  const [placementToggles, setPlacementToggles] = useState<Record<string, string>>(() =>
    Object.fromEntries(WILWAY_ACTIVE_PLACEMENTS.map((p) => [
      p, (db.settings[`wildwayPlacement${p}`] || 'on') === 'off' ? 'off' : 'on',
    ])));
  const [label, setLabel] = useState(db.settings.wildwayLabel || '');

  const sorted = [...db.wildwayAds].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0) || a.name.localeCompare(b.name));
  const list = sorted.filter((x) => `${x.name} ${x.themes.join(' ')} ${x.placements.join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  const liveCount = db.wildwayAds.filter((x) => x.status === 'published').length;

  const blank = (): WildwayAd => ({
    id: uid(), name: '', slug: '', url: '', imageUrl: '', alt: '', line: '',
    tag: 'Hoodie & Tee', themes: ['capybara'], placements: ['P1'],
    status: 'draft', sortOrder: db.wildwayAds.length + 1, ctaText: '',
  });

  const save = (v: Record<string, unknown>) => {
    const item: WildwayAd = {
      ...(editing as WildwayAd),
      name: String(v.name || '').trim(),
      slug: String(v.slug || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      url: String(v.url || '').trim(),
      imageUrl: String(v.imageUrl || ''),
      alt: String(v.alt || '').trim(),
      line: String(v.line || '').trim(),
      tag: String(v.tag || '').trim(),
      themes: normList(v.themes, WILWAY_THEMES),
      placements: normList(v.placements, WILWAY_PLACEMENTS.map((p) => p.toLowerCase())).map((p) => p.toUpperCase()),
      status: (v.status === 'published' || v.status === 'hidden' ? v.status : 'draft') as WildwayAd['status'],
      sortOrder: Number(v.sortOrder) || 0,
      ctaText: String(v.ctaText || '').trim(),
    };
    if (!item.name) return 'A design name is required.';
    if (!item.slug) item.slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!isWildwayUrl(item.url)) return 'The shop URL must be a full https://wildwayprints.com campaign/product link. Other stores are not accepted here.';
    if (!item.alt) return 'Alt text is required (describe the mockup honestly, e.g. "Cream hoodie mockup with capybaras in a heart — Wildway Prints design").';
    if (item.status === 'published' && !item.imageUrl) return 'A published ad needs a mockup image. Upload one below or save as draft.';
    if (!item.themes.length) return `Choose at least one theme (comma separated): ${WILWAY_THEMES.join(', ')}.`;
    if (!item.placements.length) return `Choose at least one placement (comma separated): ${WILWAY_PLACEMENTS.join(', ')}. Live now: ${WILWAY_ACTIVE_PLACEMENTS.join(', ')}.`;
    if (db.wildwayAds.length >= MAX_WILWAY_ADS && !db.wildwayAds.some((x) => x.id === item.id))
      return `Maximum ${MAX_WILWAY_ADS} Wildway ads. Delete an existing ad first.`;
    update((d) => logActivity({
      ...d,
      wildwayAds: d.wildwayAds.some((x) => x.id === item.id)
        ? d.wildwayAds.map((x) => x.id === item.id ? item : x)
        : [...d.wildwayAds, item],
    }, `Wildway ad saved: ${item.name}`));
    setEditing(null); notify(`Wildway ad saved as ${item.status}: ${item.name}`);
  };

  const onImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file || !editing) return;
    if (!file.type.startsWith('image/')) { notify('Only image files are allowed.'); return; }
    if (file.size > 8000000) { notify('Image is larger than 8 MB. Please use a smaller file.'); return; }
    compressImageFile(file).then(({ dataUrl, size, type }) => {
      const media: MediaFile = {
        id: uid(), name: file.name, folder: 'Wildway Ads',
        alt: editing.alt || editing.name || file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
        size, type, dataUrl,
        uploadedAt: new Date().toISOString().slice(0, 10),
      };
      update((d) => logActivity({ ...d, media: [media, ...d.media] }, `Media uploaded: ${file.name}`));
      setEditing({ ...editing, imageUrl: dataUrl });
      notify('Mockup uploaded and added to the Media Library (Wildway Ads folder). Use a 1200×1500 portrait mockup so the design never crops.');
    }).catch((e) => notify(e instanceof Error ? e.message : 'Could not read that image file.'));
  };

  const setStatus = (item: WildwayAd, status: WildwayAd['status']) => {
    update((d) => ({ ...d, wildwayAds: d.wildwayAds.map((x) => x.id === item.id ? { ...x, status } : x) }));
    notify(status === 'published' ? 'Wildway ad published.' : status === 'hidden' ? 'Wildway ad hidden from the website.' : 'Wildway ad unpublished.');
  };

  const move = (item: WildwayAd, dir: -1 | 1) => {
    const idx = sorted.findIndex((x) => x.id === item.id);
    const swap = sorted[idx + dir];
    if (!swap) return;
    update((d) => ({
      ...d,
      wildwayAds: d.wildwayAds.map((x) =>
        x.id === item.id ? { ...x, sortOrder: swap.sortOrder || 0 }
        : x.id === swap.id ? { ...x, sortOrder: item.sortOrder || 0 } : x),
    }));
    notify('Order updated.');
  };

  const saveControls = () => {
    const placementSettings: Record<string, string> = {};
    for (const p of WILWAY_ACTIVE_PLACEMENTS) {
      placementSettings[`wildwayPlacement${p}`] = placementToggles[p] === 'off' ? 'off' : 'on';
    }
    update((d) => logActivity({
      ...d,
      settings: {
        ...d.settings,
        wildwayAdsEnabled: master,
        ...placementSettings,
        wildwayLabel: label.trim(),
      },
    }, 'Wildway Ads display settings saved'));
    notify('Wildway Ads display settings saved.');
  };

  return (
    <div className="a-panel">
      <h2>Wildway Ads</h2>
      <p className="hint">
        Design ads for our own shop, Wildway Prints. {liveCount} published of {db.wildwayAds.length} ads.
        Cards show the mockup (never cropped), the design name and the Wildway logo — no prices or ratings.
        The whole card opens that design&rsquo;s exact wildwayprints.com page. Live placements now: {WILWAY_ACTIVE_PLACEMENTS.join(', ')}.
        Until you save here the first time, the website shows the three approved default ads.
      </p>

      <div className="a-panel" style={{ background: '#171B24', marginBottom: 18 }}>
        <h3 style={{ marginBottom: 8 }}>Display Settings</h3>
        <div className="a-form">
          <div>
            <label>Wildway Ads (master switch)</label>
            <select value={master} onChange={(e) => setMaster(e.target.value)}>
              <option value="on">On — ads can show</option>
              <option value="off">Off — hide all Wildway ads</option>
            </select>
          </div>
          {WILWAY_ACTIVE_PLACEMENTS.map((p) => (
            <div key={p}>
              <label>{PLACEMENT_LABELS[p] || p}</label>
              <select value={placementToggles[p] || 'on'}
                onChange={(e) => setPlacementToggles({ ...placementToggles, [p]: e.target.value })}>
                <option value="on">On</option>
                <option value="off">Off</option>
              </select>
            </div>
          ))}
          <div>
            <label>Shelf label (blank = “From our shop · Wildway Prints”)</label>
            <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="From our shop · Wildway Prints" />
          </div>
        </div>
        <div className="a-row" style={{ marginTop: 12 }}>
          <button className="a-btn" onClick={saveControls}>Save Display Settings</button>
        </div>
      </div>

      <div className="a-row" style={{ marginBottom: 16 }}>
        <SearchBar value={q} onChange={setQ} placeholder="Search Wildway ads…" />
        <button className="a-btn" onClick={() => setEditing(blank())}>+ Add New Wildway Ad</button>
      </div>

      {editing && (
        <div className="a-panel" style={{ background: '#171B24' }}>
          <h3 style={{ marginBottom: 8 }}>{db.wildwayAds.some((x) => x.id === editing.id) ? 'Edit Wildway Ad' : 'Add New Wildway Ad'}</h3>
          <EntityForm
            initial={{ ...editing, themes: editing.themes.join(', '), placements: editing.placements.join(', ') }}
            externalValues={{ imageUrl: editing.imageUrl }}
            onCancel={() => setEditing(null)} saveLabel="Save Wildway Ad"
            onSave={(v) => save(v)} fields={[
              { key: 'name', label: 'Design Name', required: true, placeholder: 'e.g. We Ride at Dawn — Raccoon & Capybara' },
              { key: 'slug', label: 'Design Slug (blank = from name; used for shop traffic tracking)' },
              { key: 'url', label: 'Wildway Prints Campaign URL (https://wildwayprints.com/campaign/…)', type: 'url', required: true, placeholder: 'https://wildwayprints.com/campaign/…' },
              { key: 'imageUrl', label: 'Mockup Image URL or site path (1200×1500 portrait)', placeholder: '/images/wildway/… or https://… or upload below' },
              { key: 'alt', label: 'Image Alt Text (describe the mockup honestly)', required: true },
              { key: 'line', label: 'Short Line (one honest sentence)', type: 'textarea', rows: 2 },
              { key: 'tag', label: 'Card Tag', placeholder: 'Hoodie & Tee' },
              { key: 'themes', label: `Themes (comma separated: ${WILWAY_THEMES.join(', ')})`, required: true },
              { key: 'placements', label: `Placements (comma separated: ${WILWAY_PLACEMENTS.join(', ')} — live now: ${WILWAY_ACTIVE_PLACEMENTS.join(', ')})`, required: true },
              { key: 'status', label: 'Publication Status (hidden = kept in admin, not shown on website)', type: 'select', options: ['draft', 'published', 'hidden'] },
              { key: 'sortOrder', label: 'Sort Order (1 = first)', type: 'number' },
              { key: 'ctaText', label: 'Button Text (blank = “See it on Wildway Prints →”)' },
            ]} />
          <div className="a-form" style={{ marginTop: 6 }}>
            <div>
              <label>Or Upload Mockup Image (1200×1500 portrait recommended)</label>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onImageFile} />
            </div>
            {editing.imageUrl && (
              <div>
                <label>Current Mockup</label>
                <div className="a-thumb" style={{ maxWidth: 180 }}><img src={editing.imageUrl} alt={editing.alt || editing.name || 'Wildway mockup'} /></div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Mockup</th><th>Design</th><th>Themes</th><th>Placements</th><th>Order</th><th>Status</th><th>Shop Link</th><th>Actions</th></tr></thead>
        <tbody>{list.map((item) => (
          <tr key={item.id}>
            <td><div className="a-cover">{item.imageUrl ? <img src={item.imageUrl} alt="" /> : '👕'}</div></td>
            <td><strong>{item.name}</strong><br /><small style={{ color: '#A0A6B2' }}>{item.line}</small></td>
            <td>{item.themes.join(', ')}</td>
            <td>{item.placements.join(', ')}</td>
            <td>{item.sortOrder}</td><td>{badge(item.status)}</td>
            <td>{isWildwayUrl(item.url) ? badge('active') : <span className="a-badge amber">Check link</span>}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => setEditing({ ...item })}>Edit</button>
              <button className="a-btn dark small" onClick={() => move(item, -1)}>↑</button>
              <button className="a-btn dark small" onClick={() => move(item, 1)}>↓</button>
              {item.status === 'published' ? (
                <>
                  <button className="a-btn dark small" onClick={() => setStatus(item, 'draft')}>Unpublish</button>
                  <button className="a-btn dark small" onClick={() => setStatus(item, 'hidden')}>Hide</button>
                </>
              ) : (
                <button className="a-btn dark small" onClick={() => setStatus(item, 'published')}>{item.status === 'hidden' ? 'Show' : 'Publish'}</button>
              )}
              <button className="a-btn danger small" onClick={() => confirm({
                title: 'Delete this Wildway Ad?',
                message: `“${item.name}” will be permanently deleted and removed from the website. This cannot be undone.`,
                onConfirm: () => { update((d) => ({ ...d, wildwayAds: d.wildwayAds.filter((x) => x.id !== item.id) })); notify('Wildway ad deleted.'); },
              })}>Delete</button>
            </div></td>
          </tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>
        No Wildway ads match. Add a design with its exact wildwayprints.com campaign link and a 1200×1500 mockup.
      </p>}
    </div>
  );
}
