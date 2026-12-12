'use client';
import { useEffect, useRef, useState } from 'react';
import { DB, uid } from './types';
import { seedDB } from './seed';
import { getSupabase, supabaseConfigured } from './supabase';
import { fetchAdminDB, fetchPublicChrome, ensureSeedContent, syncDiff, insertAnalyticsEvent, PENDING_SEED_ARTICLE_SLUGS } from './data';
import { articles as seedArticles } from './seed';

const KEY = 'tcbe-db-v1';
export function loadDB(): DB {
  if (typeof window === 'undefined') return seedDB();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const seed = seedDB();
      const parsed = JSON.parse(raw);
      const db = { ...seed, ...parsed, settings: { ...seed.settings, ...(parsed.settings || {}) } } as DB;
      // Authentic content only: drop any legacy demo rows saved locally.
      db.books = (db.books || []).filter((b) => !b.demo);
      db.articles = (db.articles || []).filter((a) => !a.slug?.startsWith('review-demo-'));
      // Local mode only: surface newly added seed articles in old saved data.
      const slugs = new Set(db.articles.map((a) => a.slug));
      db.articles = [...db.articles, ...seedArticles
        .filter((a) => PENDING_SEED_ARTICLE_SLUGS.includes(a.slug) && !slugs.has(a.slug))
        .map((a) => ({ ...a }))];
      return db;
    }
  } catch { /* fall through to seed */ }
  return seedDB();
}
export function saveDB(db: DB) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage full: media data URLs are the usual cause */ }
  window.dispatchEvent(new Event('tcbe-db'));
}

export interface DBMeta {
  mode: 'supabase' | 'local';
  ready: boolean;
  syncing: boolean;
  syncError: string;
}

/**
 * One store, two modes:
 *  - Local mode (no Supabase env): localStorage, exactly as before.
 *  - Supabase mode: loads from Supabase (full admin data when signed in,
 *    published public content otherwise); every admin update() is diff-synced
 *    to the tables, then reloaded so the UI shows server truth. Sync errors
 *    are surfaced in meta.syncError instead of failing silently.
 */
let remoteCache: Promise<DB> | null = null;
// True when the loaded DB is the lightweight anonymous "chrome" copy
// (settings/categories only). Admin writes must never diff-sync from it,
// or collections absent from chrome would look deleted. Public forms
// insert directly and never call update() in Supabase mode; this guard
// is belt-and-braces.
let remoteIsChrome = false;
async function loadRemote(): Promise<DB> {
  const sb = getSupabase();
  if (!sb) return loadDB();
  const { data } = await sb.auth.getSession();
  if (data.session) {
    remoteIsChrome = false;
    let db = await fetchAdminDB();
    if (await ensureSeedContent(db)) db = await fetchAdminDB();
    return db;
  }
  // Anonymous visitor: header/footer need only settings + categories
  // (~6 KB), not the full ~9 MB content download (perf fix 2026-12-12).
  remoteIsChrome = true;
  return fetchPublicChrome();
}
export function reloadRemote() {
  remoteCache = null;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('tcbe-reload'));
}

export function useDB(): [DB, (updater: (db: DB) => DB) => void, DBMeta] {
  const [db, setDb] = useState<DB>(() => seedDB());
  const [meta, setMeta] = useState<DBMeta>({
    mode: supabaseConfigured ? 'supabase' : 'local', ready: false, syncing: false, syncError: '',
  });
  const current = useRef<DB>(db);
  const version = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const apply = (next: DB) => { current.current = next; setDb(next); };

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (!supabaseConfigured) {
        if (alive) { apply(loadDB()); setMeta((m) => ({ ...m, ready: true })); }
        return;
      }
      try {
        if (!remoteCache) remoteCache = loadRemote();
        const remote = await remoteCache;
        if (alive) { apply(remote); setMeta((m) => ({ ...m, ready: true, syncError: '' })); }
      } catch (e: any) {
        remoteCache = null;
        if (alive) setMeta((m) => ({ ...m, ready: true, syncError: e?.message || 'Could not load from Supabase.' }));
      }
    };
    load();
    const onLocal = () => { if (!supabaseConfigured) apply(loadDB()); };
    const onReload = () => load();
    window.addEventListener('tcbe-db', onLocal);
    window.addEventListener('tcbe-reload', onReload);
    return () => {
      alive = false;
      window.removeEventListener('tcbe-db', onLocal);
      window.removeEventListener('tcbe-reload', onReload);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (updater: (db: DB) => DB) => {
    const prev = supabaseConfigured ? current.current : loadDB();
    const next = updater(prev);
    version.current += 1;
    const myVersion = version.current;
    apply(next);
    if (!supabaseConfigured) { saveDB(next); return; }
    if (remoteIsChrome) return; // never sync writes from the chrome copy
    // Supabase mode: sync only when signed in as admin. Public forms
    // (newsletter/contact) insert directly via lib/data helpers.
    queue.current = queue.current.then(async () => {
      const sb = getSupabase();
      if (!sb) return;
      const { data } = await sb.auth.getSession();
      if (!data.session) return;
      setMeta((m) => ({ ...m, syncing: true }));
      try {
        await syncDiff(prev, next);
        remoteCache = null;
        if (version.current === myVersion) {
          const fresh = await loadRemote();
          if (version.current === myVersion) apply(fresh);
        }
        setMeta((m) => ({ ...m, syncing: false, syncError: '' }));
      } catch (e: any) {
        setMeta((m) => ({ ...m, syncing: false, syncError: `Save to Supabase failed: ${e?.message || e}` }));
      }
    });
  };
  return [db, update, meta];
}

export function logActivity(db: DB, text: string): DB {
  return { ...db, activity: [{ id: uid(), text, date: new Date().toISOString() }, ...db.activity].slice(0, 100) };
}

export function track(type: 'pageview' | 'amazon_click', label: string) {
  if (typeof window === 'undefined') return;
  const ref = document.referrer || '';
  const source = ref.includes('pinterest') ? 'Pinterest' : ref.includes('google') ? 'Google Organic' : ref ? 'Referral' : 'Direct';
  if (supabaseConfigured) {
    // Real event row in Supabase; clicks are never purchases/earnings.
    insertAnalyticsEvent(type, label, window.location.pathname, source).catch(() => { /* analytics must never break the page */ });
    return;
  }
  const db = loadDB();
  db.events = [...db.events, { id: uid(), type, path: window.location.pathname, label, source, date: new Date().toISOString() }].slice(-5000);
  saveDB(db);
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
