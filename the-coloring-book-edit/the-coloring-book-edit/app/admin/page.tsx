'use client';
import './admin.css';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard, BookOpen, FolderOpen, Star, FileText, Link2, Pin, SearchCheck, Image as ImageIcon,
  BarChart3, Mail, MessageSquare, Palette, Users, Settings as SettingsIcon, DatabaseBackup,
  Eye, EyeOff, LogOut, PanelLeftClose, PanelLeftOpen, Plus, PenLine, MousePointerClick, Globe, Shirt, Home, ShoppingBag,
} from 'lucide-react';
import { DB } from '@/lib/types';
import { sha256, useDB, logActivity, reloadRemote } from '@/lib/store';
import { getSupabase, supabaseConfigured } from '@/lib/supabase';
import { BarList, ConfirmProvider, LineChart } from '@/components/admin-ui';
import { BooksSection, CategoriesSection, ArticlesSection, AffiliateSection, PinterestSection, TShirtsSection, HoodiesSection, SuppliesSection } from '@/components/admin-content';
import { SeoSection, MediaSection, NewsletterSection, FeedbackSection, AppearanceSection, UsersSection, SettingsSection, BackupSection } from '@/components/admin-system';

const SECTIONS = [
  ['home', 'Home', Home], ['dashboard', 'Dashboard', LayoutDashboard], ['books', 'Books Management', BookOpen],
  ['categories', 'Categories', FolderOpen], ['reviews', 'Book Reviews', Star],
  ['articles', 'Articles / Blog', FileText], ['affiliate', 'Affiliate Links', Link2], ['t-shirts', 'T-Shirts', Shirt], ['hoodies', 'Hoodies', Shirt], ['supplies', 'Coloring Supplies', ShoppingBag],
  ['pinterest', 'Pinterest Manager', Pin], ['seo', 'SEO Manager', SearchCheck],
  ['media', 'Media Library', ImageIcon], ['analytics', 'Analytics & Reports', BarChart3],
  ['newsletter', 'Newsletter Subscribers', Mail], ['feedback', 'Comments & Feedback', MessageSquare],
  ['appearance', 'Website Appearance', Palette], ['users', 'User Management', Users],
  ['settings', 'Settings', SettingsIcon], ['backup', 'Backup & Maintenance', DatabaseBackup],
] as const;
type SectionId = typeof SECTIONS[number][0];

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
function series(db: DB, type: string, days: number) {
  const out: { label: string; value: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = dayKey(d);
    out.push({ label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      value: db.events.filter((e) => e.type === type && e.date.slice(0, 10) === key).length });
  }
  return out;
}
/* Analytics labels are historical event text. Only show entries that still
 * exist in the current catalogue, so deleted/legacy demo items never appear
 * in admin reports. Visitor/click totals stay as recorded. */
function existingLabels(db: DB) {
  return {
    books: new Set(db.books.map((b) => b.title)),
    articles: new Set(db.articles.map((a) => a.title)),
    categories: new Set(db.categories.map((c) => c.name)),
  };
}
function topBy(rows: string[], limit = 5) {
  const counts = new Map<string, number>();
  rows.forEach((r) => counts.set(r, (counts.get(r) || 0) + 1));
  return [...counts.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, limit);
}
function Dashboard({ db, go }: { db: DB; go: (s: SectionId) => void }) {
  // Real first-party analytics events only — no estimated/demo numbers.
  // A "visitor" here is a recorded page view (events carry no visitor id,
  // so unique visitors cannot be claimed); 0 is shown honestly when none.
  const pageViews = db.events.filter((e) => e.type === 'pageview');
  const todayVisitors = pageViews.filter((e) => e.date.slice(0, 10) === dayKey(new Date())).length;
  const totalVisitors = pageViews.length;
  const monthViews = pageViews.filter((e) => Date.now() - +new Date(e.date) < 30 * 864e5).length;
  const headline = [
    ['Today’s Visitors', todayVisitors, 'Recorded page views today'],
    ['Total Visitors', totalVisitors, 'All recorded page views'],
  ] as const;
  const cards = [
    ['Page Views (30 days)', monthViews],
    ['Amazon Outbound Clicks', db.events.filter((e) => e.type === 'amazon_click').length],
    ['Pinterest Visitors', pageViews.filter((e) => e.source === 'Pinterest').length],
    ['Google Visitors', pageViews.filter((e) => e.source === 'Google Organic').length],
    ['Total Books', db.books.length], ['Published Books', db.books.filter((b) => b.status === 'published').length],
    ['Total Articles', db.articles.length], ['Published Articles', db.articles.filter((a) => a.status === 'published').length],
    ['Total Categories', db.categories.length],
    ['T-Shirts', db.tshirts.length], ['Hoodies', db.hoodies.length], ['Coloring Supplies', db.supplies.length],
  ] as const;
  const traffic = series(db, 'pageview', 14);
  return (
    <>
      <div className="a-cards" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
        {headline.map(([label, value, sub]) => (
          <div className="a-card" key={label} style={{ borderColor: '#B9A27A', padding: 26 }}>
            <p className="label"><Users size={17} /> {label}</p>
            <p className="value" style={{ fontSize: 46 }}>{value}</p>
            <p style={{ color: '#A0A6B2', fontSize: 13, marginTop: 6 }}>{sub} · real analytics events only</p>
          </div>
        ))}
      </div>
      <div className="a-cards">
        {cards.map(([label, value]) => (
          <div className="a-card" key={label}><p className="label"><Globe size={15} /> {label}</p><p className="value">{value}</p></div>
        ))}
      </div>
      <div className="a-panel">
        <h2>Website Traffic Overview</h2>
        <p className="hint">{supabaseConfigured ? 'Real page views recorded in Supabase (analytics_events).' : 'Real locally recorded page views from this browser (local mode).'}</p>
        <LineChart title="Page views, last 14 days" points={traffic} />
      </div>
      <div className="a-grid2">
        <div className="a-panel"><LineChart title="Amazon Affiliate Clicks (outbound, last 14 days)" points={series(db, 'amazon_click', 14)} color="#7BD8A4" />
          <p className="hint">Clicks are not purchases or earnings. Confirmed sales appear only in Amazon Associates reports.</p></div>
        <div className="a-panel"><BarList title="Traffic Sources" rows={topBy(db.events.filter((e) => e.type === 'pageview').map((e) => e.source))} /></div>
        <div className="a-panel"><BarList title="Top Performing Articles"
          rows={topBy(db.events.filter((e) => e.type === 'pageview' && (e.path.startsWith('/articles') || e.path.startsWith('/reviews')) && existingLabels(db).articles.has(e.label)).map((e) => e.label))} /></div>
        <div className="a-panel"><BarList title="Most Viewed Books"
          rows={topBy(db.events.filter((e) => e.type === 'pageview' && e.path.startsWith('/books') && existingLabels(db).books.has(e.label)).map((e) => e.label))} /></div>
      </div>
      <div className="a-grid2">
        <div className="a-panel"><h2>Quick Actions</h2>
          <div className="a-row" style={{ marginTop: 14 }}>
            <button className="a-btn" onClick={() => go('books')}><Plus size={16} /> Add New Book</button>
            <button className="a-btn" onClick={() => go('articles')}><PenLine size={16} /> Write New Article</button>
            <button className="a-btn" onClick={() => go('affiliate')}><MousePointerClick size={16} /> Add Affiliate Link</button>
            <button className="a-btn" onClick={() => go('pinterest')}><Pin size={16} /> Create Pinterest Content</button>
          </div>
          <h3 style={{ margin: '24px 0 10px' }}>Top Book Recommendations</h3>
          {!db.books.some((b) => b.featured) && <p className="hint">No featured books yet. Mark a real book as Featured in Books Management and it will appear here.</p>}
          {db.books.filter((b) => b.featured).map((b) => (
            <p key={b.id} style={{ margin: '8px 0' }}>⭐ <Link href={`/books/${b.slug}`} target="_blank" style={{ color: '#B9A27A' }}>{b.title}</Link></p>
          ))}
        </div>
        <div className="a-panel"><h2>Recent Activity</h2>
          {db.activity.length ? db.activity.slice(0, 8).map((a) => (
            <p key={a.id} style={{ color: '#A0A6B2', margin: '9px 0', fontSize: 14 }}>{new Date(a.date).toLocaleString()} — {a.text}</p>
          )) : <p className="hint">No admin activity recorded yet. Actions you take here will appear in this log.</p>}
          <h3 style={{ margin: '22px 0 10px' }}>Recent Published Articles</h3>
          {db.articles.filter((a) => a.status === 'published').slice(0, 5).map((a) => (
            <p key={a.id} style={{ margin: '8px 0' }}>📄 {a.title} <small style={{ color: '#A0A6B2' }}>({a.date})</small></p>
          ))}
        </div>
      </div>
    </>
  );
}

function Analytics({ db }: { db: DB }) {
  const [range, setRange] = useState('30');
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const events = useMemo(() => db.events.filter((e) => {
    if (range === 'custom') return (!from || e.date.slice(0, 10) >= from) && (!to || e.date.slice(0, 10) <= to);
    const days = range === 'today' ? 0 : Number(range);
    return Date.now() - +new Date(e.date) <= (days === 0 ? 864e5 : days * 864e5) &&
      (range !== 'today' || e.date.slice(0, 10) === dayKey(new Date()));
  }), [db.events, range, from, to]);
  const views = events.filter((e) => e.type === 'pageview');
  const clicks = events.filter((e) => e.type === 'amazon_click');
  const days = range === 'today' ? 1 : range === 'custom' ? 30 : Number(range);
  const cards = [
    ['Visitors (page views)', views.length],
    ['Pinterest Traffic', views.filter((e) => e.source === 'Pinterest').length],
    ['Google Organic Traffic', views.filter((e) => e.source === 'Google Organic').length],
    ['Amazon Outbound Clicks', clicks.length],
  ] as const;
  return (
    <>
      <div className="a-panel">
        <h2>Analytics &amp; Reports</h2>
        <p className="hint">{supabaseConfigured ? 'Real events recorded in Supabase (analytics_events).' : 'Locally recorded events from this browser (local mode).'}
          Outbound clicks are clearly separate from confirmed purchases and actual affiliate earnings, which only Amazon reports.</p>
        <div className="a-row">
          {[['today', 'Today'], ['7', 'Last 7 Days'], ['30', 'Last 30 Days'], ['90', 'Last 90 Days'], ['custom', 'Custom Range']].map(([v, label]) => (
            <button key={v} className={'a-btn ' + (range === v ? '' : 'dark')} onClick={() => setRange(v)}>{label}</button>
          ))}
          {range === 'custom' && <>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date"
              style={{ padding: 10, borderRadius: 10, background: '#171B24', color: '#F5F5F5', border: '1px solid #2C3345' }} />
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date"
              style={{ padding: 10, borderRadius: 10, background: '#171B24', color: '#F5F5F5', border: '1px solid #2C3345' }} />
          </>}
        </div>
      </div>
      <div className="a-cards">{cards.map(([label, value]) => (
        <div className="a-card" key={label}><p className="label">{label}</p><p className="value">{value}</p></div>
      ))}</div>
      <div className="a-grid2">
        <div className="a-panel"><LineChart title="Traffic Growth (page views)" points={series({ ...db, events }, 'pageview', Math.min(days, 30))} /></div>
        <div className="a-panel"><LineChart title="Outbound Click Trends" points={series({ ...db, events }, 'amazon_click', Math.min(days, 30))} color="#7BD8A4" /></div>
        <div className="a-panel"><BarList title="Top Articles" rows={topBy(views.filter((e) => (e.path.startsWith('/articles') || e.path.startsWith('/reviews')) && existingLabels(db).articles.has(e.label)).map((e) => e.label))} /></div>
        <div className="a-panel"><BarList title="Top Books" rows={topBy(views.filter((e) => e.path.startsWith('/books') && existingLabels(db).books.has(e.label)).map((e) => e.label))} /></div>
        <div className="a-panel"><BarList title="Traffic Source Distribution" rows={topBy(views.map((e) => e.source))} /></div>
        <div className="a-panel"><BarList title="Best Performing Categories"
          rows={topBy(views.filter((e) => e.path.startsWith('/category') && existingLabels(db).categories.has(e.label)).map((e) => e.label))} /></div>
      </div>
    </>
  );
}

function AuthGate({ onLogin }: { onLogin: (email: string) => void }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [show, setShow] = useState(false); const [error, setError] = useState('');
  const [info, setInfo] = useState(''); const [busy, setBusy] = useState(false);
  const [existing, setExisting] = useState(false);
  const [mode, setMode] = useState<'login' | 'create' | 'forgot'>('login');
  useEffect(() => { if (!supabaseConfigured) setExisting(Boolean(localStorage.getItem('tcbe-admin'))); }, []);

  const verifyProfile = async (userId: string, userEmail: string) => {
    const sb = getSupabase(); if (!sb) return true;
    const { data: profile } = await sb.from('users').select('status').eq('id', userId).maybeSingle();
    if (profile && profile.status === 'disabled') {
      await sb.auth.signOut();
      setError('This admin account is disabled. Ask the Super Admin to re-enable it.');
      return false;
    }
    if (!profile) {
      // Fallback if the auth trigger has not created the profile yet.
      const { data: role } = await sb.from('roles').select('id').eq('name', 'Super Admin').maybeSingle();
      await sb.from('users').insert({ id: userId, email: userEmail, display_name: userEmail, role_id: role?.id || null, status: 'active' });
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
        if (mode === 'create') {
          const { data, error: err } = await sb.auth.signUp({
            email: email.toLowerCase(), password,
            options: { emailRedirectTo: `${window.location.origin}/admin` },
          });
          if (err) { setError(err.message); return; }
          if (data.session && data.user) {
            if (await verifyProfile(data.user.id, email.toLowerCase())) { reloadRemote(); onLogin(email.toLowerCase()); }
          } else {
            setInfo('Account created. Confirm your email from the message Supabase sent you, then sign in here. The first account becomes Super Admin automatically.');
            setMode('login');
          }
          return;
        }
        const { data, error: err } = await sb.auth.signInWithPassword({ email: email.toLowerCase(), password });
        if (err) { setError(err.message); return; }
        if (data.user && await verifyProfile(data.user.id, email.toLowerCase())) {
          reloadRemote(); onLogin(email.toLowerCase());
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
      onLogin(email.toLowerCase());
    } else if (saved.email === email.toLowerCase() && saved.hash === hash) {
      sessionStorage.setItem('tcbe-session', saved.email);
      onLogin(saved.email);
    } else setError('Email or password is incorrect.');
  };

  const heading = supabaseConfigured
    ? (mode === 'create' ? 'Create Admin Account' : mode === 'forgot' ? 'Forgot Password' : 'Admin Login')
    : (existing ? 'Admin Login' : 'Create Your Admin Account');
  return (
    <div className="login-wrap"><form className="login-card" onSubmit={submit}>
      <p style={{ color: '#B9A27A', letterSpacing: '.16em', fontSize: 12, fontWeight: 800 }}>THE COLORING BOOK EDIT</p>
      <h1>{heading}</h1>
      <p>{supabaseConfigured
        ? 'Supabase mode: sign in with your Supabase Auth email and password. The first account created becomes Super Admin.'
        : existing
          ? 'Local mode: sign in to manage books, articles, affiliate links and Pinterest content.'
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
          ? (mode === 'create' ? 'Create Account' : mode === 'forgot' ? 'Send Reset Email' : 'Log In')
          : (existing ? 'Log In' : 'Create Admin & Log In')}</button>
      {supabaseConfigured && (
        <p style={{ fontSize: 13, marginTop: 16, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          {mode !== 'login' && <a href="#" onClick={(e) => { e.preventDefault(); setMode('login'); }} style={{ color: '#B9A27A' }}>Sign in</a>}
          {mode !== 'create' && <a href="#" onClick={(e) => { e.preventDefault(); setMode('create'); }} style={{ color: '#B9A27A' }}>Create account</a>}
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
  const [section, setSection] = useState<SectionId>('home');
  const [collapsed, setCollapsed] = useState(false);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (supabaseConfigured) {
      const sb = getSupabase();
      sb?.auth.getSession().then(({ data }) => { setUser(data.session?.user.email || null); setReady(true); });
      const { data: sub } = sb?.auth.onAuthStateChange((_e, session) => {
        setUser(session?.user.email || null); reloadRemote();
      }) || { data: { subscription: { unsubscribe: () => {} } } };
      return () => sub.subscription.unsubscribe();
    }
    setUser(sessionStorage.getItem('tcbe-session')); setReady(true);
  }, []);
  const notify = (m: string) => { setNotice(m); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  // Owner UX rule: Home/logo always returns to the dashboard home view from
  // any section. Sidebar sections toggle like an accordion: click an
  // inactive section to open it on the right; click the open section again
  // to close it and return to the dashboard overview.
  const goHome = () => setSection('home');
  const toggleSection = (id: SectionId) => {
    if (id === 'home') { goHome(); return; }
    setSection((current) => (current === id ? 'home' : id));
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
    else notify(`No book, article or category matches “${query}”.`);
  };
  return (
    <ConfirmProvider>
    <div className="admin-shell">
      <aside className={'a-sidebar' + (collapsed ? ' collapsed' : '')}>
        <button type="button" className="a-logo" onClick={goHome} title="Home — back to dashboard" aria-label="Home — back to dashboard">
          Coloring Book <em>Edit</em>
        </button>
        <p className="a-sub">Admin Panel · {user}</p>
        <nav className="a-nav" aria-label="Admin sections">
          {SECTIONS.map(([id, label, Icon]) => (
            <button key={id} className={section === id ? 'active' : ''} onClick={() => toggleSection(id)} title={label}
              aria-label={label} aria-current={section === id ? 'page' : undefined}
              aria-expanded={id === 'home' ? undefined : section === id}>
              <Icon size={19} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <button className="a-collapse" onClick={() => setCollapsed(!collapsed)} aria-label="Collapse sidebar">
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
        <button className="a-collapse" onClick={async () => {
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
        {(section === 'home' || section === 'dashboard') && <Dashboard db={db} go={setSection} />}
        {section === 'books' && <BooksSection {...props} />}
        {section === 'categories' && <CategoriesSection {...props} />}
        {section === 'reviews' && <ArticlesSection {...props} kind="review" />}
        {section === 'articles' && <ArticlesSection {...props} kind="article" />}
        {section === 'affiliate' && <AffiliateSection {...props} />}
        {section === 't-shirts' && <TShirtsSection {...props} />}
        {section === 'hoodies' && <HoodiesSection {...props} />}
        {section === 'supplies' && <SuppliesSection {...props} />}
        {section === 'pinterest' && <PinterestSection {...props} />}
        {section === 'seo' && <SeoSection {...props} />}
        {section === 'media' && <MediaSection {...props} />}
        {section === 'analytics' && <Analytics db={db} />}
        {section === 'newsletter' && <NewsletterSection {...props} />}
        {section === 'feedback' && <FeedbackSection {...props} />}
        {section === 'appearance' && <AppearanceSection {...props} />}
        {section === 'users' && <UsersSection {...props} />}
        {section === 'settings' && <SettingsSection {...props} />}
        {section === 'backup' && <BackupSection {...props} />}
      </main>
    </div>
    </ConfirmProvider>
  );
}
