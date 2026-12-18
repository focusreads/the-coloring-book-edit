'use client';
import { useEffect, useRef, useState } from 'react';
import { DB, uid } from './types';
import { seedDB } from './seed';
import { getSupabase, supabaseConfigured } from './supabase';
import { fetchAdminDB, fetchPublicChrome, ensureSeedContent, syncDiff, PENDING_SEED_ARTICLE_SLUGS } from './data';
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
    // (contact form) insert directly via lib/data helpers.
    queue.current = queue.current.then(async () => {
      const sb = getSupabase();
      if (!sb) return;
      const { data } = await sb.auth.getSession();
      if (!data.session) return;
      setMeta((m) => ({ ...m, syncing: true }));
      try {
        await syncDiff(prev, next);
        // Last-Good Cache (2026-12-13): public pages read books/
        // articles from the tagged Data Cache (900 s); invalidate
        // the tags right after a successful save so the edit is
        // visible on the next visitor request instead of after the
        // TTL. Fire-and-forget with the admin's own access token —
        // a failed invalidation never fails the save (TTL fallback).
        try {
          await fetch('/api/revalidate', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${data.session.access_token}`,
            },
            body: JSON.stringify({ tags: ['books', 'articles', 'settings', 'categories', 'reviews', 'game'] }),
          });
        } catch { /* TTL invalidation still applies */ }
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

/* Improvement 11 — privacy-conscious first-party tracking.
 * Random visitor/session UUIDs only: no fingerprinting, no IP, no
 * user-agent storage. Do Not Track / Global Privacy Control visitors get
 * no identifiers (aggregate page views only). Browsers where the admin
 * signed in are excluded from audience traffic via a local opt-out flag. */
const NO_TRACK_KEY = 'tcbe-no-track';
export const analyticsExcluded = () =>
  typeof window !== 'undefined' && localStorage.getItem(NO_TRACK_KEY) === '1';
export const setAnalyticsExcluded = (off: boolean) => {
  if (off) localStorage.setItem(NO_TRACK_KEY, '1'); else localStorage.removeItem(NO_TRACK_KEY);
};
function identifiersAllowed(): boolean {
  const nav = navigator as any;
  if (nav.doNotTrack === '1' || (window as any).doNotTrack === '1') return false;
  if (nav.globalPrivacyControl === true) return false;
  return true;
}
function visitorId(): string | null {
  if (!identifiersAllowed()) return null;
  let id = localStorage.getItem('tcbe-vid');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('tcbe-vid', id); }
  return id;
}
function sessionId(): string | null {
  if (!identifiersAllowed()) return null;
  const now = Date.now();
  const last = Number(sessionStorage.getItem('tcbe-sid-at') || 0);
  let id = sessionStorage.getItem('tcbe-sid');
  if (!id || now - last > 30 * 60 * 1000) {
    id = crypto.randomUUID();
    sessionStorage.setItem('tcbe-sid', id);
    sessionStorage.removeItem('tcbe-src-host'); // new session: recapture landing source
  }
  sessionStorage.setItem('tcbe-sid-at', String(now));
  return id;
}
function sessionReferrerHost(): string {
  let host = sessionStorage.getItem('tcbe-src-host');
  if (host === null) {
    host = '';
    try {
      const ref = document.referrer;
      if (ref) {
        const h = new URL(ref).hostname.toLowerCase();
        if (h && h !== window.location.hostname.toLowerCase()) host = h;
      }
    } catch { /* unparsable referrer: treat as Direct */ }
    sessionStorage.setItem('tcbe-src-host', host);
  }
  return host;
}

let lastEventKey = ''; let lastEventAt = 0;
export function track(type: 'pageview' | 'amazon_click', label: string) {
  if (typeof window === 'undefined') return;
  if (analyticsExcluded()) return; // admin/internal browser: not audience traffic
  // Duplicate-event guard: ignore an identical event fired again within
  // 800 ms (double-effect/remount), while real refreshes still count.
  const key = type + '|' + window.location.pathname + '|' + label;
  const nowMs = Date.now();
  if (key === lastEventKey && nowMs - lastEventAt < 800) return;
  lastEventKey = key; lastEventAt = nowMs;
  const refHost = sessionReferrerHost();
  const source = refHost.includes('pinterest.') ? 'Pinterest'
    : refHost.includes('google.') ? 'Google Organic' : refHost ? 'Other Referral' : 'Direct';
  if (supabaseConfigured) {
    // Click-tracking reliability fix (2026-12-14): events go to the
    // same-origin /api/track endpoint via sendBeacon (survives tab
    // close, rarely blocked by privacy tools), which inserts through
    // the validated RPC server-side. The old direct cross-origin RPC
    // fetch silently lost clicks during database distress and behind
    // blockers, understating Amazon clicks vs Amazon's own count.
    // Clicks are never purchases/earnings.
    const payload = JSON.stringify({
      type, label, path: window.location.pathname,
      visitorId: visitorId(), sessionId: sessionId(), refHost,
    });
    let sent = false;
    try {
      sent = navigator.sendBeacon?.('/api/track', new Blob([payload], { type: 'application/json' })) ?? false;
    } catch { sent = false; }
    if (!sent) {
      fetch('/api/track', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: payload, keepalive: true,
      }).catch(() => { /* analytics must never break the page */ });
    }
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
