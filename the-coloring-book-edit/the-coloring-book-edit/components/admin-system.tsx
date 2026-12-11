'use client';
import { useState } from 'react';
import { DB, AdminUser, MediaFile, uid } from '@/lib/types';
import { seedDB } from '@/lib/seed';
import { logActivity } from '@/lib/store';
import { supabaseConfigured } from '@/lib/supabase';
import { isValidAdsensePublisherId, isValidAdsenseSlotId } from '@/lib/adsense';
import { EntityForm, SearchBar, badge, download, useConfirm } from './admin-ui';
import type { SectionProps } from './admin-content';

const FOLDERS = ['Book Covers', 'Floral Images', 'Cozy Images', 'Kids Images', 'Pinterest Pins', 'Blog Featured Images', 'Website Assets'];

function SettingsForm({ db, update, notify, storeKey, fields, title, hint, validate }: SectionProps & {
  storeKey: 'settings' | 'seo' | 'appearance'; title: string; hint: string;
  fields: { key: string; label: string; type?: 'text' | 'textarea' | 'url' | 'email' | 'select'; options?: string[]; rows?: number; placeholder?: string }[];
  validate?: (values: Record<string, unknown>) => string | void;
}) {
  return (
    <div className="a-panel">
      <h2>{title}</h2><p className="hint">{hint}</p>
      <EntityForm initial={{ ...db[storeKey] }} onCancel={() => notify('No changes saved.')} saveLabel="Save Changes"
        onSave={(v) => {
          const err = validate?.(v);
          if (err) return err;
          update((d) => logActivity({ ...d, [storeKey]: { ...d[storeKey], ...v } }, `${title} updated`));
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
    ['Google Analytics ID added', Boolean(db.seo.gaId)],
    ['Search Console verification added', Boolean(db.seo.searchConsoleVerification)],
    ['All published books have descriptions', db.books.filter((b) => b.status === 'published').every((b) => b.description)],
    ['No fake Review/AggregateRating schema', true],
    ['Sitemap available at /sitemap.xml', true],
    ['Robots rules available at /robots.txt', true],
  ] as const;
  return (
    <>
      <SettingsForm {...props} storeKey="seo" title="SEO Manager"
        hint="Global SEO settings. Per-book, per-article and per-category SEO fields live in their editors. Structured data is limited to accurate WebSite data — no fake review schema."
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

export function MediaSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState(''); const [folder, setFolder] = useState('All');
  const [alt, setAlt] = useState(''); const [upFolder, setUpFolder] = useState(FOLDERS[0]);
  const list = db.media.filter((m) => (folder === 'All' || m.folder === folder) && m.name.toLowerCase().includes(q.toLowerCase()));
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    if (!file.type.startsWith('image/')) { notify('Only image files are allowed.'); return; }
    if (file.size > 1500000) { notify('Image is larger than 1.5 MB. Please compress it first (media is stored with its record; keep images small for fast pages).'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const item: MediaFile = { id: uid(), name: file.name, folder: upFolder, alt: alt || file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '), size: file.size, type: file.type, dataUrl: String(reader.result), uploadedAt: new Date().toISOString().slice(0, 10) };
      update((d) => logActivity({ ...d, media: [item, ...d.media] }, `Media uploaded: ${file.name}`));
      notify(`Uploaded ${file.name} to ${upFolder}. Use only images you are authorized to use.`);
    };
    reader.readAsDataURL(file);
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
          <div className="full"><label>Image File</label><input type="file" accept="image/*" onChange={onFile} /></div>
        </div>
      </div>
      <div className="a-cards" style={{ marginTop: 20 }}>
        {list.map((m) => (
          <div className="a-card" key={m.id}>
            <div className="a-thumb"><img src={m.dataUrl} alt={m.alt} /></div>
            <h3 style={{ fontSize: 15, margin: '12px 0 4px', wordBreak: 'break-all' }}>{m.name}</h3>
            <p style={{ color: '#A0A6B2', fontSize: 13 }}>{m.folder} · {(m.size / 1024).toFixed(0)} KB · {m.type} · {m.uploadedAt}<br />ALT: {m.alt}</p>
            <div className="a-row" style={{ marginTop: 12 }}>
              <button className="a-btn dark small" onClick={async () => { await navigator.clipboard.writeText(m.dataUrl || m.name); notify('Image reference copied. Paste it into a cover or image URL field.'); }}>Copy Reference</button>
              <button className="a-btn danger small" onClick={() => confirm({ title: 'Delete this image?', message: `“${m.name}” will be permanently deleted. This cannot be undone.`, onConfirm: () => { update((d) => ({ ...d, media: d.media.filter((x) => x.id !== m.id) })); notify('Image deleted.'); } })}>Delete</button>
            </div>
          </div>
        ))}
      </div>
      {!list.length && <p style={{ color: '#A0A6B2' }}>No images in this view yet.</p>}
    </div>
  );
}

export function NewsletterSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const list = db.subscribers.filter((s) => s.email.includes(q.toLowerCase()));
  const exportCsv = () => {
    download('newsletter-subscribers.csv',
      'email,subscription_date,consent_status\n' + db.subscribers.map((s) => `${s.email},${s.date},${s.consent}`).join('\n'),
      'text/csv');
    notify('Subscriber CSV exported.');
  };
  return (
    <div className="a-panel">
      <h2>Newsletter Subscribers</h2>
      <p className="hint">Consent-based subscriptions only. “Pending” means the double opt-in confirmation still needs a properly configured email provider.</p>
      <div className="a-row" style={{ marginBottom: 16 }}>
        <SearchBar value={q} onChange={setQ} placeholder="Search subscribers…" />
        <button className="a-btn" onClick={exportCsv}>Export CSV</button>
      </div>
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>Email Address</th><th>Subscription Date</th><th>Consent Status</th><th>Actions</th></tr></thead>
        <tbody>{list.map((s) => (
          <tr key={s.id}><td>{s.email}</td><td>{s.date}</td><td>{badge(s.consent)}</td>
            <td><div className="a-row">
              {s.consent !== 'confirmed' && s.consent !== 'unsubscribed' &&
                <button className="a-btn dark small" onClick={() => { update((d) => ({ ...d, subscribers: d.subscribers.map((x) => x.id === s.id ? { ...x, consent: 'confirmed' } : x) })); notify('Subscriber confirmed.'); }}>Confirm</button>}
              {s.consent !== 'unsubscribed' &&
                <button className="a-btn dark small" onClick={() => { update((d) => ({ ...d, subscribers: d.subscribers.map((x) => x.id === s.id ? { ...x, consent: 'unsubscribed' } : x) })); notify('Subscriber unsubscribed.'); }}>Unsubscribe</button>}
              <button className="a-btn danger small" onClick={() => confirm({ title: 'Remove this subscriber?', message: `${s.email} will be permanently removed. This cannot be undone.`, confirmLabel: 'Remove permanently', onConfirm: () => { update((d) => ({ ...d, subscribers: d.subscribers.filter((x) => x.id !== s.id) })); notify('Subscriber removed.'); } })}>Delete</button>
            </div></td></tr>))}
        </tbody></table></div>
      {!list.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>No subscribers yet. They will appear here after visitors subscribe with consent.</p>}
    </div>
  );
}

export function FeedbackSection({ db, update, notify }: SectionProps) {
  const confirm = useConfirm();
  return (
    <div className="a-panel">
      <h2>Comments &amp; Feedback</h2>
      <p className="hint">Messages from the Contact page land here. In production, comment moderation connects to the database with spam protection.</p>
      <div className="a-table-wrap"><table className="a-table">
        <thead><tr><th>From</th><th>Subject</th><th>Message</th><th>Date</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{db.feedback.map((f) => (
          <tr key={f.id}><td><strong>{f.name}</strong><br /><small style={{ color: '#A0A6B2' }}>{f.email}</small></td>
            <td>{f.subject || '—'}</td><td style={{ maxWidth: 360 }}>{f.message}</td><td>{f.date}</td><td>{badge(f.status)}</td>
            <td><div className="a-row">
              <button className="a-btn dark small" onClick={() => { update((d) => ({ ...d, feedback: d.feedback.map((x) => x.id === f.id ? { ...x, status: 'read' } : x) })); notify('Marked as read.'); }}>Mark Read</button>
              <a className="a-btn dark small" href={`mailto:${f.email}?subject=${encodeURIComponent('Re: ' + (f.subject || 'Your message'))}`}>Reply by Email</a>
              <button className="a-btn danger small" onClick={() => confirm({ title: 'Delete this message?', message: 'This message will be permanently deleted. This cannot be undone.', onConfirm: () => { update((d) => ({ ...d, feedback: d.feedback.filter((x) => x.id !== f.id) })); notify('Message deleted.'); } })}>Delete</button>
            </div></td></tr>))}
        </tbody></table></div>
      {!db.feedback.length && <p style={{ color: '#A0A6B2', marginTop: 14 }}>No messages yet. Send a test message from the Contact page to see it appear here.</p>}
    </div>
  );
}

export function AppearanceSection(props: SectionProps) {
  const { db } = props;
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
          { key: 'navMenu', label: 'Navigation Menu (comma-separated)' },
          { key: 'footerText', label: 'Footer Content', type: 'textarea', rows: 2 },
        ]} />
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

export function SettingsSection(props: SectionProps) {
  return (
    <SettingsForm {...props} storeKey="settings" title="Settings"
      hint="General, affiliate, social, email and integration settings. Sensitive values (API keys, SMTP passwords) belong in server environment variables — see .env.example — never in this form or frontend code."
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
        { key: 'facebookUrl', label: 'Facebook URL', type: 'url' },
        { key: 'moreWebsiteName', label: 'Footer “Our More Websites” — Website Name (clear to hide)' },
        { key: 'moreWebsiteUrl', label: 'Footer “Our More Websites” — Website URL', type: 'url', placeholder: 'https://teamitcenter.com' },
        { key: 'moreWebsiteDescription', label: 'Footer “Our More Websites” — Short Description' },
        { key: 'adminEmail', label: 'Admin Email', type: 'email' },
        { key: 'newsletterProvider', label: 'Newsletter Provider (name only; API key stays on server)' },
        { key: 'gaId', label: 'Google Analytics ID' },
        { key: 'searchConsole', label: 'Google Search Console (property / verification)' },
        { key: 'adsensePublisherId', label: 'Google AdSense Publisher ID (leave empty until approved; ads show on blog articles only)', placeholder: 'ca-pub-0000000000000000' },
        { key: 'adsenseSlotId', label: 'Google AdSense Article Ad Slot ID (optional, numbers only)', placeholder: '1234567890' },
      ]}
      validate={(v) => {
        const pub = String(v.adsensePublisherId || '').trim();
        if (pub && !isValidAdsensePublisherId(pub)) return 'AdSense Publisher ID must look like ca-pub-1234567890123456, or be left empty.';
        const slot = String(v.adsenseSlotId || '').trim();
        if (slot && !isValidAdsenseSlotId(slot)) return 'AdSense Slot ID must be numbers only, or be left empty.';
        const moreUrl = String(v.moreWebsiteUrl || '').trim();
        if (moreUrl && !/^https:\/\/[^\s]+$/.test(moreUrl)) return '“Our More Websites” URL must start with https://, or be left empty to hide it.';
      }} />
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
      <p className="hint">Export a full JSON backup of books, articles, categories, links, pins, media metadata, subscribers and settings. In Supabase mode, restoring a backup writes it back to the database; also keep Supabase's own database backups in mind.</p>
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
        <p style={{ margin: '10px 0' }}>{db.affiliateLinks.length ? '✅' : '⚠️'} {db.affiliateLinks.length} affiliate link(s) configured</p>
        <p style={{ margin: '10px 0' }}>{supabaseConfigured ? '✅ Supabase mode — data saves to your Supabase database.' : '⚠️ Local mode — Supabase env vars are not set, data stays in this browser.'}</p>
        <h3 style={{ marginTop: 20 }}>Recent Activity / Error Log</h3>
        {db.activity.length ? db.activity.slice(0, 12).map((a) => (
          <p key={a.id} style={{ color: '#A0A6B2', margin: '7px 0', fontSize: 14 }}>{new Date(a.date).toLocaleString()} — {a.text}</p>
        )) : <p style={{ color: '#A0A6B2', marginTop: 8 }}>No activity recorded yet.</p>}
      </div>
    </div>
  );
}
