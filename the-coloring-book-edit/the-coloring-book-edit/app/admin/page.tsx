'use client';
import './admin.css';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  LayoutDashboard, BookOpen, FolderOpen, FileText, SearchCheck, Image as ImageIcon,
  BarChart3, Palette, Users, Settings as SettingsIcon, DatabaseBackup, Mail,
  Eye, EyeOff, LogOut, PanelLeftClose, PanelLeftOpen, Plus, PenLine, Globe, ShoppingBag, Gamepad2, KeyRound, Shirt,
} from 'lucide-react';
import { DB } from '@/lib/types';
import { sha256, useDB, logActivity, reloadRemote, analyticsExcluded, setAnalyticsExcluded } from '@/lib/store';
import { useAnalyticsSummary, dhakaToday, dhakaDaysAgo, LAUNCH_DATE, NOT_MEASURABLE_TEXT } from '@/lib/analytics';
import { getSupabase, supabaseConfigured } from '@/lib/supabase';
import { BarList, ConfirmProvider, LineChart } from '@/components/admin-ui';
import {
  PanelConfig, PanelGroup, defaultPanelConfig, groupPanels, panelDef, panelTitle, parseDashboardPanels,
} from '@/lib/dashboard-panels';
import { BooksSection, CategoriesSection, ArticlesSection, CapybaraSection } from '@/components/admin-content';
import { WildwayAdsSection } from '@/components/admin-wildway';
import { GameSection } from '@/components/admin-game';
import { LicenseSection } from '@/components/admin-license';
import { SubscribersSection } from '@/components/admin-subscribers';
import { fetchSubscribers } from '@/lib/data';
import { SeoSection, MediaSection, AppearanceSection, UsersSection, SettingsSection, BackupSection, FeedbackSection } from '@/components/admin-system';

const SECTIONS = [
  ['dashboard', 'Dashboard', LayoutDashboard], ['books', 'Books Management', BookOpen],
  ['categories', 'Categories', FolderOpen],
  ['articles', 'Articles / Blog', FileText], ['capybara', 'Capybara Collection', ShoppingBag],
  ['wildway', 'Wildway Ads', Shirt],
  ['game', 'Coloring Game', Gamepad2], ['license', 'Commercial License', KeyRound],
  ['seo', 'SEO Manager', SearchCheck],
  ['media', 'Media Library', ImageIcon], ['analytics', 'Analytics & Reports', BarChart3],
  ['appearance', 'Website Appearance', Palette], ['users', 'User Management', Users],
  ['settings', 'Settings', SettingsIcon], ['feedback', 'Contact Messages', Mail],
  ['subscribers', 'Email Subscribers', Mail], ['backup', 'Backup & Maintenance', DatabaseBackup],
] as const;
type SectionId = typeof SECTIONS[number][0];

/* Improvement 11 — analytics come from the analytics_summary RPC via
 * lib/analytics.ts (single source of truth, Asia/Dhaka reporting days).
 * Failed/timed-out queries render an error state with Retry — never zeros. */
/* Country Lock owner bypass (2026-12-20): after a verified Admin
 * login, ask the server to set the signed bypass cookie so this
 * browser can also open customer pages from Bangladesh. Best
 * effort only — /admin stays reachable regardless, and the lock
 * can always be turned off in Admin → Settings. */
async function syncOwnerBypass(accessToken?: string | null) {
  try {
    await fetch('/api/country-lock/bypass', {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
  } catch { /* bypass refresh must never break Admin */ }
}
async function clearOwnerBypass() {
  try { await fetch('/api/country-lock/bypass', { method: 'DELETE' }); } catch { /* ignore */ }
}

function existingLabels(db: DB) {
  return {
    books: new Set(db.books.map((b) => b.title)),
    articles: new Set(db.articles.map((a) => a.title)),
  };
}

/* Top lists: resolve recorded paths to current catalogue titles by slug,
 * so historical events (whose stored label may be empty) still display
 * correctly, and deleted content never appears. */
function bookRows(db: DB, rows: { label: string; path: string; views: number }[]) {
  return rows.flatMap((r) => {
    const slug = r.path.split('/').filter(Boolean).pop() || '';
    const book = db.books.find((b) => b.slug === slug);
    return book ? [{ label: book.title, value: r.views }] : [];
  });
}
function articleRows(db: DB, rows: { label: string; path: string; views: number }[]) {
  return rows.flatMap((r) => {
    const slug = r.path.split('/').filter(Boolean).pop() || '';
    const art = db.articles.find((a) => a.slug === slug);
    return art ? [{ label: art.title, value: r.views }] : [];
  });
}
function categoryRows(db: DB, rows: { label: string; path: string; views: number }[]) {
  return rows.map((r) => {
    const slug = r.path.split('/').filter(Boolean).pop() || '';
    const cat = db.categories.find((c) => c.slug === slug);
    return { label: cat?.name || r.label || slug, value: r.views };
  });
}

function AnalyticsError({ message, timedOut, retry }: { message: string; timedOut: boolean; retry: () => void }) {
  return (
    <div className="a-panel" role="alert" style={{ borderColor: '#8E2F35' }}>
      <h2>{timedOut ? 'Analytics Query Timed Out' : 'Analytics Data Unavailable'}</h2>
      <p className="hint">{message}{' '}These numbers are unavailable right now — this is not zero traffic.</p>
      <button className="a-btn" onClick={retry}>Retry</button>
    </div>
  );
}
function AnalyticsLoading() {
  return <div className="a-panel" role="status"><h2>Analytics</h2><p className="hint">Loading analytics…</p></div>;
}
const fmtDay = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const fmtStamp = (iso: string | null) => iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }) + ' (Asia/Dhaka)' : '—';


/* ---- Dashboard panel layout (owner request 2026-12-13) ----
 * Every dashboard/analytics card and panel can be shown, hidden,
 * retitled, reordered, or removed from the layout. "Delete" removes a
 * panel from the layout only — its data source is untouched and it can
 * be restored. Layout persists in site_settings ('dashboardPanels'). */
type PanelRenderers = Record<string, (title: string) => React.ReactNode>;

function usePanelLayout(db: DB, update: (fn: (d: DB) => DB) => void, notify: (m: string) => void, groups: PanelGroup[]) {
  const [customize, setCustomize] = useState(false);
  const [draft, setDraft] = useState<PanelConfig[]>(() => parseDashboardPanels(db.dashboardPanels));
  useEffect(() => { if (!customize) setDraft(parseDashboardPanels(db.dashboardPanels)); }, [db.dashboardPanels, customize]);
  const patch = (id: string, p: Partial<PanelConfig>) => setDraft((d) => d.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const move = (id: string, dir: -1 | 1) => setDraft((d) => {
    const i = d.findIndex((c) => c.id === id);
    const idxs = d.map((c, j) => (panelDef(c.id).group === panelDef(id).group ? j : -1)).filter((j) => j >= 0);
    const swap = idxs[idxs.indexOf(i) + dir];
    if (swap === undefined) return d;
    const n = [...d]; [n[i], n[swap]] = [n[swap], n[i]]; return n;
  });
  const save = () => {
    update((d) => logActivity({ ...d, dashboardPanels: draft }, 'Dashboard panel layout updated'));
    setCustomize(false); notify('Panel layout saved. Panels you hid or removed stay out until you restore them.');
  };
  const cancel = () => { setDraft(parseDashboardPanels(db.dashboardPanels)); setCustomize(false); };
  const removed = draft.filter((c) => c.deleted && groups.includes(panelDef(c.id).group));

  const chrome = (cfg: PanelConfig, node: React.ReactNode) => {
    if (!customize) return node;
    const btn = { padding: '5px 10px', fontSize: 12 } as const;
    return (
      <div key={cfg.id} style={{ outline: '1px dashed #B9A27A', outlineOffset: 4, borderRadius: 12 }}>
        <div className="a-row" style={{ gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
          <input value={cfg.title} placeholder={panelDef(cfg.id).title} aria-label={`Panel title: ${panelDef(cfg.id).title}`}
            onChange={(e) => patch(cfg.id, { title: e.target.value })}
            style={{ padding: '6px 10px', borderRadius: 8, background: '#171B24', color: '#F5F5F5', border: '1px solid #2C3345', fontSize: 13, minWidth: 180 }} />
          <button type="button" className="a-btn dark" style={btn} onClick={() => patch(cfg.id, { visible: !cfg.visible })}>{cfg.visible ? 'Hide' : 'Show'}</button>
          <button type="button" className="a-btn dark" style={btn} onClick={() => move(cfg.id, -1)} aria-label="Move up">↑</button>
          <button type="button" className="a-btn dark" style={btn} onClick={() => move(cfg.id, 1)} aria-label="Move down">↓</button>
          <button type="button" className="a-btn dark" style={{ ...btn, color: '#E8A0A8' }} onClick={() => patch(cfg.id, { deleted: true })}>Delete panel</button>
          {!cfg.visible && <span style={{ color: '#E8C87A', fontSize: 12 }}>Hidden — visitors of this dashboard will not see it</span>}
        </div>
        <div style={{ opacity: cfg.visible ? 1 : 0.4 }}>{node}</div>
      </div>
    );
  };

  const renderGroup = (group: PanelGroup, renderers: PanelRenderers) =>
    groupPanels(draft, group).flatMap((cfg) => {
      if (cfg.deleted) return [];
      if (!cfg.visible && !customize) return [];
      const node = renderers[cfg.id]?.(panelTitle(cfg));
      return node ? [chrome(cfg, node)] : [];
    });

  const anyVisible = (group: PanelGroup) => groupPanels(draft, group).some((c) => !c.deleted && (c.visible || customize));

  const toolbar = (
    <div className="a-panel" style={{ padding: '14px 20px' }}>
      {!customize ? (
        <div className="a-row" style={{ justifyContent: 'space-between' }}>
          <p className="hint" style={{ margin: 0 }}>Arrange these panels your way — show, hide, rename, reorder, or remove any panel.</p>
          <button type="button" className="a-btn" onClick={() => setCustomize(true)}>Customize Panels</button>
        </div>
      ) : (
        <>
          <div className="a-row" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="a-btn" onClick={save}>Save Layout</button>
            <button type="button" className="a-btn dark" onClick={cancel}>Cancel</button>
            <button type="button" className="a-btn dark" onClick={() => setDraft(defaultPanelConfig())}>Reset to Default</button>
            <span className="hint">Edit a title, Hide/Show, move with ↑ ↓, or Delete a panel from this layout. Nothing is final until you Save Layout.</span>
          </div>
          {removed.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <p className="hint" style={{ marginBottom: 8 }}>Removed panels (their data is untouched — restore any of them):</p>
              <div className="a-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                {removed.map((c) => (
                  <button key={c.id} type="button" className="a-btn dark" style={{ padding: '6px 12px', fontSize: 13 }}
                    onClick={() => patch(c.id, { deleted: false, visible: true })}>Restore: {panelTitle(c)}</button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );

  return { customize, renderGroup, anyVisible, toolbar };
}

function Dashboard({ db, go, update, notify }: { db: DB; go: (s: SectionId) => void; update: (fn: (d: DB) => DB) => void; notify: (m: string) => void }) {
  const today = dhakaToday();
  const main = useAnalyticsSummary(dhakaDaysAgo(29), today, db.events);
  const allTime = useAnalyticsSummary(LAUNCH_DATE, today, db.events);
  const [excluded, setExcluded] = useState(analyticsExcluded());
  /* Email Subscribers card (fix 2026-12-21): fed by the exact same
   * fetchSubscribers() read as the Email Subscribers page, so the
   * dashboard count can never disagree with that page. A failed
   * read shows an honest error note — never a fake zero. */
  const [subs, setSubs] = useState<{ state: 'loading' | 'ok' | 'error'; active: number; total: number }>({ state: 'loading', active: 0, total: 0 });
  useEffect(() => {
    let alive = true;
    fetchSubscribers().then((res) => {
      if (!alive) return;
      if (res.ok) setSubs({ state: 'ok', active: res.rows.filter((r) => r.status === 'subscribed').length, total: res.rows.length });
      else setSubs({ state: 'error', active: 0, total: 0 });
    }).catch(() => { if (alive) setSubs({ state: 'error', active: 0, total: 0 }); });
    return () => { alive = false; };
  }, []);
  const layout = usePanelLayout(db, update, notify, ['dash-headline', 'dash-audience', 'dash-panels', 'dash-content', 'dash-side']);

  const renderAnalytics = () => {
    if (main.state.status === 'loading' || allTime.state.status === 'loading') return <AnalyticsLoading />;
    if (main.state.status === 'error') return <AnalyticsError message={main.state.message} timedOut={main.state.timedOut} retry={main.retry} />;
    if (allTime.state.status === 'error') return <AnalyticsError message={allTime.state.message} timedOut={allTime.state.timedOut} retry={allTime.retry} />;
    const d = main.state.data; const a = allTime.state.data;
    const fetchedAt = main.state.fetchedAt;
    const todayViews = d.daily.find((x) => x.day === today)?.page_views ?? 0;
    const measurable = Boolean(d.measurable_from);
    const activation = d.tracking_activation_date || d.measurable_from;
    const sub = { color: '#A0A6B2', fontSize: 12, marginTop: 4 } as const;
    const headlineCard = (value: React.ReactNode, note: string) => (title: string) => (
      <div className="a-card" style={{ borderColor: '#B9A27A', padding: 24 }}>
        <p className="label"><Eye size={16} /> {title}</p>
        <p className="value" style={{ fontSize: 40 }}>{value}</p>
        <p style={{ color: '#A0A6B2', fontSize: 13, marginTop: 6 }}>{note} · real recorded events</p>
      </div>
    );
    return (
      <>
        <div className="a-cards" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))' }}>
          {layout.renderGroup('dash-headline', {
            'dash-pv-today': headlineCard(todayViews, `Recorded page views · ${today} · Asia/Dhaka`),
            'dash-pv-30': headlineCard(d.page_views, 'Last 30 days · Asia/Dhaka'),
            'dash-pv-alltime': headlineCard(a.page_views, `Since ${LAUNCH_DATE} · Asia/Dhaka`),
            'dash-amazon-clicks': headlineCard(a.amazon_clicks, 'All time · clicks recorded on this site, not purchases'),
          })}
        </div>
        {layout.anyVisible('dash-audience') && (
          <div className="a-panel">
            <h2>Audience (Last 30 Days)</h2>
            {measurable ? (
              <>
                <p className="hint">Unique tracking began {activation}. Earlier periods are not measurable and are never estimated.</p>
                <div className="a-cards">
                  {layout.renderGroup('dash-audience', {
                    'dash-unique': (t) => <div className="a-card"><p className="label"><Users size={15} /> {t}</p><p className="value">{d.unique_visitors}</p></div>,
                    'dash-sessions': (t) => <div className="a-card"><p className="label"><Users size={15} /> {t}</p><p className="value">{d.sessions}</p></div>,
                    'dash-new-returning': (t) => <div className="a-card"><p className="label">{t}</p><p className="value">{d.new_visitors} / {d.returning_visitors}</p></div>,
                    'dash-pv-per-session': (t) => <div className="a-card"><p className="label">{t}</p><p className="value">{d.page_views_per_session ?? '—'}</p></div>,
                    'dash-recorded-visitors': (t) => <div className="a-card"><p className="label"><Users size={15} /> {t}</p><p className="value">{a.unique_visitors}</p><p style={sub}>Distinct visitors recorded since {activation}</p></div>,
                    'dash-all-recorded': (t) => <div className="a-card"><p className="label">{t}</p><p className="value">{a.total_events}</p><p style={sub}>Every analytics record since {LAUNCH_DATE}</p></div>,
                  })}
                </div>
              </>
            ) : <p className="hint">{NOT_MEASURABLE_TEXT}</p>}
          </div>
        )}
        {layout.renderGroup('dash-panels', {
          'dash-traffic-chart': (t) => (
            <div className="a-panel">
              <h2>{t}</h2>
              <p className="hint">Real page views recorded in Supabase (analytics_events), aggregated server-side. Days use Asia/Dhaka.</p>
              <LineChart title="Page views, last 30 days" points={d.daily.map((x) => ({ label: fmtDay(x.day), value: x.page_views }))} />
            </div>
          ),
          'dash-clicks-chart': (t) => (
            <div className="a-panel"><LineChart title={t} points={d.daily.map((x) => ({ label: fmtDay(x.day), value: x.amazon_clicks }))} color="#7BD8A4" />
              <p className="hint">Clicks are not purchases or earnings. Confirmed sales appear only in Amazon Associates reports.</p></div>
          ),
          'dash-sources': (t) => <div className="a-panel"><BarList title={t} rows={Object.entries(d.sources).map(([label, value]) => ({ label, value }))} /></div>,
          'dash-top-pages': (t) => <div className="a-panel"><BarList title={t} rows={d.top_pages.map((r) => ({ label: r.path, value: r.views }))} /></div>,
          'dash-top-books': (t) => <div className="a-panel"><BarList title={t} rows={bookRows(db, d.top_books)} /></div>,
          'dash-top-articles': (t) => <div className="a-panel"><BarList title={t} rows={articleRows(db, d.top_articles)} /></div>,
          'dash-top-categories': (t) => <div className="a-panel"><BarList title={t} rows={categoryRows(db, d.top_categories)} /></div>,
          'dash-data-health': (t) => (
            <div className="a-panel">
              <h2>{t}</h2>
              <p className="hint">Analytics system status: <strong style={{ color: '#7BD8A4' }}>OK</strong> · Total recorded events (all time): {a.total_events}</p>
              <p style={{ color: '#A0A6B2', fontSize: 14, margin: '6px 0' }}>Last successful aggregation: {fmtStamp(d.last_aggregation_at)} · Rollup complete through: {d.rollup_through || '—'}</p>
              <p style={{ color: '#A0A6B2', fontSize: 14, margin: '6px 0' }}>Last event recorded: {fmtStamp(d.last_event_at)} · Last successful retrieval: {fmtStamp(fetchedAt)}</p>
              <p style={{ color: '#A0A6B2', fontSize: 14, margin: '6px 0' }}>Query errors: none · Tracking activation date: {activation || 'pending first tracked visit'}</p>
              <label style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12, color: '#F5F5F5', fontSize: 14 }}>
                <input type="checkbox" checked={excluded} onChange={(e) => { setAnalyticsExcluded(e.target.checked); setExcluded(e.target.checked); }} />
                Exclude this browser from analytics (admin/internal traffic)
              </label>
            </div>
          ),
        })}
      </>
    );
  };

  const contentCard = (value: number) => (title: string) => (
    <div className="a-card"><p className="label"><Globe size={15} /> {title}</p><p className="value">{value}</p></div>
  );

  return (
    <>
      {layout.toolbar}
      {renderAnalytics()}
      <div className="a-cards">
        {layout.renderGroup('dash-content', {
          'dash-content-books': contentCard(db.books.length),
          'dash-content-books-pub': contentCard(db.books.filter((b) => b.status === 'published').length),
          'dash-content-articles': contentCard(db.articles.length),
          'dash-content-articles-pub': contentCard(db.articles.filter((x) => x.status === 'published').length),
          'dash-content-categories': contentCard(db.categories.length),
          'dash-content-capybara': contentCard(db.capybaraProducts.length),
          'dash-content-subscribers': (title: string) => (
            <div className="a-card" role="button" tabIndex={0} title="Open Email Subscribers"
              style={{ cursor: 'pointer' }}
              onClick={() => go('subscribers')}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go('subscribers'); } }}>
              <p className="label"><Mail size={15} /> {title}</p>
              <p className="value">{subs.state === 'ok' ? subs.active : subs.state === 'loading' ? '…' : '—'}</p>
              <p style={{ color: '#A0A6B2', fontSize: 12, marginTop: 4 }}>
                {subs.state === 'ok'
                  ? `${subs.total} total · same list as the Email Subscribers page`
                  : subs.state === 'loading'
                    ? 'Loading the subscriber list…'
                    : 'Could not load — open Email Subscribers and Refresh'}
              </p>
            </div>
          ),
        })}
      </div>
      <div className="a-grid2">
        {layout.renderGroup('dash-side', {
          'dash-quick-actions': (t) => (
            <div className="a-panel"><h2>{t}</h2>
              <div className="a-row" style={{ marginTop: 14 }}>
                <button className="a-btn" onClick={() => go('books')}><Plus size={16} /> Add New Book</button>
                <button className="a-btn" onClick={() => go('articles')}><PenLine size={16} /> Write New Article</button>
                <button className="a-btn" onClick={() => go('capybara')}><ShoppingBag size={16} /> Add Capybara Product</button>
                <button className="a-btn" onClick={() => go('game')}><Gamepad2 size={16} /> Manage Coloring Game</button>
              </div>
              <h3 style={{ margin: '24px 0 10px' }}>Top Book Recommendations</h3>
              {!db.books.some((b) => b.featured) && <p className="hint">No featured books yet. Mark a real book as Featured in Books Management and it will appear here.</p>}
              {db.books.filter((b) => b.featured).map((b) => (
                <p key={b.id} style={{ margin: '8px 0' }}>⭐ <Link href={`/books/${b.slug}`} target="_blank" style={{ color: '#B9A27A' }}>{b.title}</Link></p>
              ))}
            </div>
          ),
          'dash-recent-activity': (t) => (
            <div className="a-panel"><h2>{t}</h2>
              {db.activity.length ? db.activity.slice(0, 8).map((x) => (
                <p key={x.id} style={{ color: '#A0A6B2', margin: '9px 0', fontSize: 14 }}>{new Date(x.date).toLocaleString()} — {x.text}</p>
              )) : <p className="hint">No admin activity recorded yet. Actions you take here will appear in this log.</p>}
              <h3 style={{ margin: '22px 0 10px' }}>Recent Published Articles</h3>
              {db.articles.filter((x) => x.status === 'published').slice(0, 5).map((x) => (
                <p key={x.id} style={{ margin: '8px 0' }}>📄 {x.title} <small style={{ color: '#A0A6B2' }}>({x.date})</small></p>
              ))}
            </div>
          ),
        })}
      </div>
    </>
  );
}

function Analytics({ db, update, notify }: { db: DB; update: (fn: (d: DB) => DB) => void; notify: (m: string) => void }) {
  const layout = usePanelLayout(db, update, notify, ['an-cards', 'an-panels']);
  const [range, setRange] = useState('30');
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const today = dhakaToday();
  const monthStart = today.slice(0, 8) + '01';
  const prevMonthEnd = dhakaDaysAgo(Number(today.slice(8, 10)));
  const prevMonthStart = prevMonthEnd.slice(0, 8) + '01';
  const effFrom = range === 'today' ? today : range === 'custom' ? (from || LAUNCH_DATE)
    : range === 'month' ? monthStart : range === 'prevmonth' ? prevMonthStart : dhakaDaysAgo(Number(range) - 1);
  const effTo = range === 'custom' ? (to || today) : range === 'prevmonth' ? prevMonthEnd : today;
  const invalid = effFrom > effTo;
  const { state, retry } = useAnalyticsSummary(invalid ? today : effFrom, invalid ? today : effTo, db.events);
  const rangeLabel = range === 'today' ? `Today (${today})` : range === 'custom' ? `${effFrom} to ${effTo}`
    : range === 'month' ? `This month (${effFrom} to ${effTo})` : range === 'prevmonth' ? `Previous month (${effFrom} to ${effTo})`
    : `Last ${range} days (${effFrom} to ${effTo})`;
  return (
    <>
      <div className="a-panel">
        <h2>Analytics &amp; Reports</h2>
        <p className="hint">Real events recorded in Supabase (analytics_events), aggregated server-side. All dates use Asia/Dhaka. Outbound clicks are separate from confirmed purchases and actual affiliate earnings, which only Amazon reports.</p>
        <div className="a-row">
          {[['today', 'Today'], ['7', 'Last 7 Days'], ['30', 'Last 30 Days'], ['90', 'Last 90 Days'], ['month', 'This Month'], ['prevmonth', 'Previous Month'], ['custom', 'Custom Range']].map(([v, label]) => (
            <button key={v} className={'a-btn ' + (range === v ? '' : 'dark')} onClick={() => setRange(v)}>{label}</button>
          ))}
          {range === 'custom' && <>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date"
              style={{ padding: 10, borderRadius: 10, background: '#171B24', color: '#F5F5F5', border: '1px solid #2C3345' }} />
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date"
              style={{ padding: 10, borderRadius: 10, background: '#171B24', color: '#F5F5F5', border: '1px solid #2C3345' }} />
          </>}
        </div>
        {invalid && <p className="hint" role="alert" style={{ color: '#E8A0A8' }}>Invalid date range: the From date is after the To date.</p>}
      </div>
      {layout.toolbar}
      {invalid ? null : state.status === 'loading' ? <AnalyticsLoading />
        : state.status === 'error' ? <AnalyticsError message={state.message} timedOut={state.timedOut} retry={retry} />
        : (() => { const d = state.data; const measurable = Boolean(d.measurable_from) && effTo >= (d.tracking_activation_date || d.measurable_from || '');
          return (<>
          <div className="a-cards">
            {layout.renderGroup('an-cards', {
              'an-pv': (t) => <div className="a-card"><p className="label"><Eye size={15} /> {t}</p><p className="value">{d.page_views}</p><p style={{ color: '#A0A6B2', fontSize: 12, marginTop: 4 }}>{rangeLabel} · Asia/Dhaka</p></div>,
              'an-clicks': (t) => <div className="a-card"><p className="label">{t}</p><p className="value">{d.amazon_clicks}</p><p style={{ color: '#A0A6B2', fontSize: 12, marginTop: 4 }}>{rangeLabel} · Asia/Dhaka</p></div>,
              'an-events': (t) => <div className="a-card"><p className="label">{t}</p><p className="value">{d.total_events}</p><p style={{ color: '#A0A6B2', fontSize: 12, marginTop: 4 }}>{rangeLabel} · Asia/Dhaka</p></div>,
              'an-unique': (t) => <div className="a-card"><p className="label"><Users size={15} /> {t}</p><p className="value">{measurable ? d.unique_visitors : '—'}</p><p style={{ color: '#A0A6B2', fontSize: 12, marginTop: 4 }}>{measurable ? `${rangeLabel} · Asia/Dhaka` : 'Not measurable for this period'}</p></div>,
              'an-sessions': (t) => <div className="a-card"><p className="label">{t}</p><p className="value">{measurable ? d.sessions : '—'}</p><p style={{ color: '#A0A6B2', fontSize: 12, marginTop: 4 }}>{measurable ? `${rangeLabel} · Asia/Dhaka` : 'Not measurable for this period'}</p></div>,
              'an-new-returning': (t) => <div className="a-card"><p className="label">{t}</p><p className="value">{measurable ? `${d.new_visitors} / ${d.returning_visitors}` : '—'}</p><p style={{ color: '#A0A6B2', fontSize: 12, marginTop: 4 }}>{measurable ? `${rangeLabel} · Asia/Dhaka` : 'Not measurable for this period'}</p></div>,
              'an-pv-per-session': (t) => <div className="a-card"><p className="label">{t}</p><p className="value">{measurable ? (d.page_views_per_session ?? '—') : '—'}</p><p style={{ color: '#A0A6B2', fontSize: 12, marginTop: 4 }}>{measurable ? `${rangeLabel} · Asia/Dhaka` : 'Not measurable for this period'}</p></div>,
            })}
          </div>
          {!measurable && <div className="a-panel"><p className="hint">{NOT_MEASURABLE_TEXT}{d.measurable_from ? ` Unique tracking began ${d.tracking_activation_date || d.measurable_from}.` : ''}</p></div>}
          <div className="a-grid2">
            {layout.renderGroup('an-panels', {
              'an-traffic-chart': (t) => <div className="a-panel"><LineChart title={t} points={d.daily.map((x) => ({ label: fmtDay(x.day), value: x.page_views }))} /></div>,
              'an-clicks-chart': (t) => <div className="a-panel"><LineChart title={t} points={d.daily.map((x) => ({ label: fmtDay(x.day), value: x.amazon_clicks }))} color="#7BD8A4" /></div>,
              'an-sources': (t) => <div className="a-panel"><BarList title={t} rows={Object.entries(d.sources).map(([label, value]) => ({ label, value }))} /></div>,
              'an-top-pages': (t) => <div className="a-panel"><BarList title={t} rows={d.top_pages.map((r) => ({ label: r.path, value: r.views }))} /></div>,
              'an-top-articles': (t) => <div className="a-panel"><BarList title={t} rows={articleRows(db, d.top_articles)} /></div>,
              'an-top-books': (t) => <div className="a-panel"><BarList title={t} rows={bookRows(db, d.top_books)} /></div>,
              'an-top-categories': (t) => <div className="a-panel"><BarList title={t} rows={categoryRows(db, d.top_categories)} /></div>,
              'an-device-note': (t) => <div className="a-panel"><h3 style={{ marginBottom: 12 }}>{t}</h3>
                <p className="hint">NOT AVAILABLE — this analytics system deliberately does not store IP addresses, user-agent strings, or location data, so device, browser, and country statistics cannot be reported honestly.</p></div>,
            })}
          </div>
        </>); })()}
    </>
  );
}

function AuthGate({ onLogin }: { onLogin: (email: string) => void }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [show, setShow] = useState(false); const [error, setError] = useState('');
  const [info, setInfo] = useState(''); const [busy, setBusy] = useState(false);
  const [existing, setExisting] = useState(false);
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  useEffect(() => { if (!supabaseConfigured) setExisting(Boolean(localStorage.getItem('tcbe-admin'))); }, []);

  const verifyProfile = async (userId: string, userEmail: string) => {
    const sb = getSupabase(); if (!sb) return true;
    const { data: profile } = await sb.from('users').select('status').eq('id', userId).maybeSingle();
    if (!profile || profile.status !== 'active') {
      // Security (audit 2026-12-12): never auto-create/activate a profile
      // here — that let any self-registered account become Super Admin.
      await sb.auth.signOut();
      setError('This account is not an approved admin. Ask the Super Admin to activate it.');
      return false;
    }
    return true;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setInfo('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError('Enter a valid email address.'); return; }

    if (supabaseConfigured) {
      const sb = getSupabase(); if (!sb) return;
      setBusy(true);
      try {
        if (mode === 'forgot') {
          const { error: err } = await sb.auth.resetPasswordForEmail(email.toLowerCase(),
            { redirectTo: `${window.location.origin}/admin` });
          if (err) setError(err.message);
          else setInfo('Password reset email sent. Open the link in that email, then sign in with your new password.');
          return;
        }
        if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
        const { data, error: err } = await sb.auth.signInWithPassword({ email: email.toLowerCase(), password });
        if (err) { setError(err.message); return; }
        if (data.user && await verifyProfile(data.user.id, email.toLowerCase())) {
          setAnalyticsExcluded(true); reloadRemote(); onLogin(email.toLowerCase());
          void syncOwnerBypass(data.session?.access_token);
        }
      } finally { setBusy(false); }
      return;
    }

    // Local gate (only when Supabase env vars are absent).
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    const hash = await sha256(password);
    const saved = JSON.parse(localStorage.getItem('tcbe-admin') || 'null');
    if (!saved) {
      localStorage.setItem('tcbe-admin', JSON.stringify({ email: email.toLowerCase(), hash, role: 'Super Admin' }));
      sessionStorage.setItem('tcbe-session', email.toLowerCase());
      setAnalyticsExcluded(true); onLogin(email.toLowerCase());
      void syncOwnerBypass(null);
    } else if (saved.email === email.toLowerCase() && saved.hash === hash) {
      sessionStorage.setItem('tcbe-session', saved.email);
      setAnalyticsExcluded(true); onLogin(saved.email);
      void syncOwnerBypass(null);
    } else setError('Email or password is incorrect.');
  };

  const heading = supabaseConfigured
    ? (mode === 'forgot' ? 'Forgot Password' : 'Admin Login')
    : (existing ? 'Admin Login' : 'Create Your Admin Account');
  return (
    <div className="login-wrap"><form className="login-card" onSubmit={submit}>
      <p style={{ color: '#B9A27A', letterSpacing: '.16em', fontSize: 12, fontWeight: 800 }}>THE COLORING BOOK EDIT</p>
      <h1>{heading}</h1>
      <p>{supabaseConfigured
        ? 'Supabase mode: sign in with your approved admin email and password. New admin accounts are created by the Super Admin only.'
        : existing
          ? 'Local mode: sign in to manage books, articles and capybara products.'
          : 'Local mode, first visit: create the owner (Super Admin) account. No credentials are hardcoded or pre-filled.'}</p>
      <label htmlFor="aemail">Email</label>
      <input id="aemail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      {(!supabaseConfigured || mode !== 'forgot') && <>
        <label htmlFor="apass">Password</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input id="apass" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          <button type="button" className="a-btn dark" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
            {show ? <EyeOff size={17} /> : <Eye size={17} />}</button>
        </div>
      </>}
      {error && <p className="a-msg err" role="alert">{error}</p>}
      {info && <p className="a-msg ok" role="status">{info}</p>}
      <button className="a-btn" style={{ width: '100%', justifyContent: 'center', marginTop: 22 }} type="submit" disabled={busy}>
        {busy ? 'Please wait…' : supabaseConfigured
          ? (mode === 'forgot' ? 'Send Reset Email' : 'Log In')
          : (existing ? 'Log In' : 'Create Admin & Log In')}</button>
      {supabaseConfigured && (
        <p style={{ fontSize: 13, marginTop: 16, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          {mode !== 'login' && <a href="#" onClick={(e) => { e.preventDefault(); setMode('login'); }} style={{ color: '#B9A27A' }}>Sign in</a>}
          {mode !== 'forgot' && <a href="#" onClick={(e) => { e.preventDefault(); setMode('forgot'); }} style={{ color: '#B9A27A' }}>Forgot password?</a>}
        </p>
      )}
      <p style={{ fontSize: 13, marginTop: 18 }}>{supabaseConfigured
        ? 'Protected by Supabase Auth and Row Level Security: only an active admin profile can write content.'
        : 'Local gate: your password is hashed (SHA-256) in this browser only. Set the Supabase env vars to switch to Supabase Auth — see README.'}</p>
      <p style={{ fontSize: 13 }}><Link href="/" style={{ color: '#B9A27A' }}>← Back to website</Link></p>
    </form></div>
  );
}

export default function AdminPage() {
  const [db, update, meta] = useDB();
  const [user, setUser] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [section, setSection] = useState<SectionId>('dashboard');
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (supabaseConfigured) {
      const sb = getSupabase();
      sb?.auth.getSession().then(({ data }) => {
        setUser(data.session?.user.email || null); setReady(true);
        if (data.session) void syncOwnerBypass(data.session.access_token);
      });
      const { data: sub } = sb?.auth.onAuthStateChange((event, session) => {
        setUser(session?.user.email || null); reloadRemote();
        if (session && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) void syncOwnerBypass(session.access_token);
      }) || { data: { subscription: { unsubscribe: () => {} } } };
      return () => sub.subscription.unsubscribe();
    }
    setUser(sessionStorage.getItem('tcbe-session')); setReady(true);
  }, []);
  const notify = (m: string) => { setNotice(m); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  // Owner UX rule: the logo always returns to the Dashboard (the single
  // admin home; there is no separate Home entry). Sidebar sections toggle
  // like an accordion: click an inactive section to open it on the right;
  // click the open section again to close it and return to the Dashboard.
  const goHome = () => setSection('dashboard');
  const toggleSection = (id: SectionId) => {
    if (id === 'dashboard') { goHome(); return; }
    setSection((current) => (current === id ? 'dashboard' : id));
  };
  if (!ready) return <div className="login-wrap"><p style={{ color: '#A0A6B2' }}>Loading admin…</p></div>;
  if (!user) return <AuthGate onLogin={(email) => { setUser(email); if (!supabaseConfigured) update((d) => logActivity(d, `Admin signed in: ${email}`)); }} />;
  if (supabaseConfigured && !meta.ready) return <div className="login-wrap"><p style={{ color: '#A0A6B2' }}>Loading from Supabase…</p></div>;
  const props = { db, update, notify };
  const title = SECTIONS.find(([id]) => id === section)?.[1] || 'Dashboard';
  const searchJump = () => {
    const q = query.toLowerCase();
    if (db.books.some((b) => b.title.toLowerCase().includes(q))) setSection('books');
    else if (db.articles.some((a) => a.title.toLowerCase().includes(q))) setSection('articles');
    else if (db.categories.some((c) => c.name.toLowerCase().includes(q))) setSection('categories');
    else if (db.gamePages.some((p) => p.title.toLowerCase().includes(q)) || 'coloring game play'.includes(q)) setSection('game');
    else notify(`No book, article, category or game picture matches “${query}”.`);
  };
  return (
    <ConfirmProvider>
    <div className="admin-shell">
      <aside className={'a-sidebar' + (collapsed ? ' collapsed' : '')}>
        <button type="button" className="a-logo" onClick={goHome} title="Dashboard — back to admin home" aria-label="Dashboard — back to admin home">
          Coloring Book <em>Edit</em>
        </button>
        <p className="a-sub">Admin Panel · {user}</p>
        <nav className="a-nav" aria-label="Admin sections">
          {SECTIONS.map(([id, label, Icon]) => (
            <button key={id} className={section === id ? 'active' : ''} onClick={() => toggleSection(id)} title={label}
              aria-label={label} aria-current={section === id ? 'page' : undefined}
              aria-expanded={id === 'dashboard' ? undefined : section === id}>
              <Icon size={19} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <button className="a-collapse" onClick={() => setCollapsed(!collapsed)} aria-label="Collapse sidebar">
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
        <button className="a-collapse" onClick={async () => {
          await clearOwnerBypass();
          if (supabaseConfigured) { await getSupabase()?.auth.signOut(); reloadRemote(); }
          sessionStorage.removeItem('tcbe-session'); setUser(null);
        }}>
          <LogOut size={17} /> {!collapsed && 'Log Out'}
        </button>
      </aside>
      <main className="a-main">
        <div className="a-top">
          <div><h1>{title}</h1><p>Manage The Coloring Book Edit without editing code.</p></div>
          <input className="a-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && searchJump()} placeholder="Search books, articles, categories…" aria-label="Admin search" />
          <Link className="a-btn dark" href="/" target="_blank">View Website</Link>
        </div>
        <p className={'a-msg ' + (meta.mode === 'supabase' ? 'ok' : 'err')} role="status">
          {meta.mode === 'supabase'
            ? `Supabase mode — changes save to your Supabase database and appear on the public site.${meta.syncing ? ' Saving…' : ''}`
            : 'Local mode — Supabase env vars are not set, so changes stay in this browser only.'}
        </p>
        {meta.syncError && <p className="a-msg err" role="alert">{meta.syncError}</p>}
        {notice && <p className="a-msg ok" role="status">{notice}</p>}
        {section === 'dashboard' && <Dashboard db={db} go={setSection} update={update} notify={notify} />}
        {section === 'books' && <BooksSection {...props} />}
        {section === 'categories' && <CategoriesSection {...props} />}
        {section === 'articles' && <ArticlesSection {...props} />}
        {section === 'capybara' && <CapybaraSection {...props} />}
        {section === 'wildway' && <WildwayAdsSection {...props} />}
        {section === 'game' && <GameSection {...props} />}
        {section === 'license' && <LicenseSection notify={notify} />}
        {section === 'seo' && <SeoSection {...props} />}
        {section === 'media' && <MediaSection {...props} />}
        {section === 'analytics' && <Analytics db={db} update={update} notify={notify} />}
        {section === 'appearance' && <AppearanceSection {...props} />}
        {section === 'users' && <UsersSection {...props} />}
        {section === 'settings' && <SettingsSection {...props} />}
        {section === 'feedback' && <FeedbackSection {...props} />}
        {section === 'subscribers' && <SubscribersSection {...props} />}
        {section === 'backup' && <BackupSection {...props} />}
      </main>
    </div>
    </ConfirmProvider>
  );
}
