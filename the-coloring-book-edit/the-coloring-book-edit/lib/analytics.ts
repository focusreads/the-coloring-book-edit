'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase, supabaseConfigured } from './supabase';
import { AnalyticsEvent } from './types';

/* Improvement 11 — single source of truth for Admin analytics.
 * All Dashboard and Analytics & Reports numbers come from the
 * analytics_summary RPC (server-side aggregation, Asia/Dhaka days).
 * Local mode (no Supabase env) computes the same shape from local events.
 * A failed or timed-out request is an ERROR state — never zero. */

export interface AnalyticsSummary {
  from: string; to: string; timezone: string; generated_at: string;
  page_views: number; amazon_clicks: number; total_events: number;
  sources: Record<string, number>;
  unique_visitors: number; sessions: number;
  new_visitors: number; returning_visitors: number;
  page_views_per_session: number | null;
  tracking_activation_date: string | null;
  measurable_from: string | null;
  last_event_at: string | null;
  rollup_through: string | null;
  last_aggregation_at: string | null;
  daily: { day: string; page_views: number; amazon_clicks: number }[];
  top_pages: { path: string; views: number }[];
  top_articles: { label: string; path: string; views: number }[];
  top_books: { label: string; path: string; views: number }[];
  top_categories: { label: string; path: string; views: number }[];
}

export type AnalyticsState =
  | { status: 'loading' }
  | { status: 'error'; message: string; timedOut: boolean }
  | { status: 'ready'; data: AnalyticsSummary; fetchedAt: string };

const dhakaFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
});
export const dhakaDayKey = (d: Date | string) => dhakaFmt.format(new Date(d));
export const dhakaToday = () => dhakaDayKey(new Date());
export function dhakaDaysAgo(n: number): string {
  const t = new Date(); t.setUTCDate(t.getUTCDate() - n);
  return dhakaDayKey(t);
}
export const LAUNCH_DATE = '2026-12-11';
export const NOT_MEASURABLE_TEXT =
  'Unique Visitors: Not Measurable — visitor tracking was not available during this period.';

const cache = new Map<string, { at: number; data: AnalyticsSummary }>();
const CACHE_MS = 60_000;
const TIMEOUT_MS = 20_000;

function localSummary(events: AnalyticsEvent[], from: string, to: string): AnalyticsSummary {
  const inRange = (e: AnalyticsEvent) => { const k = dhakaDayKey(e.date); return k >= from && k <= to; };
  const views = events.filter((e) => e.type === 'pageview' && inRange(e));
  const clicks = events.filter((e) => e.type === 'amazon_click' && inRange(e));
  const src = (s: string) => views.filter((e) => (e.source === 'Referral' ? 'Other Referral' : e.source) === s).length;
  const days: AnalyticsSummary['daily'] = [];
  for (let d = new Date(from + 'T00:00:00Z'); dhakaDayKey(d) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const k = dhakaDayKey(d);
    days.push({ day: k, page_views: views.filter((e) => dhakaDayKey(e.date) === k).length,
      amazon_clicks: clicks.filter((e) => dhakaDayKey(e.date) === k).length });
    if (days.length > 400) break;
  }
  const top = (rows: { label: string; path: string }[]) => {
    const m = new Map<string, { label: string; path: string; views: number }>();
    rows.forEach((r) => { const cur = m.get(r.path) || { ...r, views: 0 }; cur.views += 1; m.set(r.path, cur); });
    return [...m.values()].sort((a, b) => b.views - a.views).slice(0, 5);
  };
  return {
    from, to, timezone: 'Asia/Dhaka', generated_at: new Date().toISOString(),
    page_views: views.length, amazon_clicks: clicks.length, total_events: views.length + clicks.length,
    sources: { Pinterest: src('Pinterest'), 'Google Organic': src('Google Organic'), 'Other Referral': src('Other Referral'), Direct: src('Direct') },
    unique_visitors: 0, sessions: 0, new_visitors: 0, returning_visitors: 0, page_views_per_session: null,
    tracking_activation_date: null, measurable_from: null,
    last_event_at: events.length ? events[events.length - 1].date : null,
    rollup_through: null, last_aggregation_at: null,
    daily: days.slice(-92),
    top_pages: top(views).map((r) => ({ path: r.path, views: r.views })),
    top_articles: top(views.filter((e) => e.path.startsWith('/articles') || e.path.startsWith('/reviews'))),
    top_books: top(views.filter((e) => e.path.startsWith('/books'))),
    top_categories: top(views.filter((e) => e.path.startsWith('/category'))),
  };
}

export function useAnalyticsSummary(from: string, to: string, localEvents: AnalyticsEvent[]) {
  const [state, setState] = useState<AnalyticsState>({ status: 'loading' });
  const seq = useRef(0);

  const load = useCallback(async (force = false) => {
    const my = ++seq.current;
    const key = `${from}|${to}`;
    if (!force) {
      const hit = cache.get(key);
      if (hit && Date.now() - hit.at < CACHE_MS) {
        setState({ status: 'ready', data: hit.data, fetchedAt: new Date(hit.at).toISOString() });
        return;
      }
    }
    setState({ status: 'loading' });
    if (!supabaseConfigured) {
      const data = localSummary(localEvents, from, to);
      cache.set(key, { at: Date.now(), data });
      if (seq.current === my) setState({ status: 'ready', data, fetchedAt: new Date().toISOString() });
      return;
    }
    const sb = getSupabase();
    if (!sb) { setState({ status: 'error', message: 'Supabase client unavailable.', timedOut: false }); return; }
    try {
      const result = await Promise.race([
        sb.rpc('analytics_summary', { p_from: from, p_to: to }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('__timeout__')), TIMEOUT_MS)),
      ]);
      if (seq.current !== my) return;
      if (result.error) {
        setState({ status: 'error', message: result.error.message || 'Analytics query failed.', timedOut: false });
        return;
      }
      const data = result.data as AnalyticsSummary;
      cache.set(key, { at: Date.now(), data });
      setState({ status: 'ready', data, fetchedAt: new Date().toISOString() });
    } catch (e: any) {
      if (seq.current !== my) return;
      const timedOut = e?.message === '__timeout__';
      setState({ status: 'error', timedOut,
        message: timedOut ? 'Analytics query timed out. The database may be slow right now.' : (e?.message || 'Analytics query failed.') });
    }
  }, [from, to, localEvents]);

  useEffect(() => { load(); }, [load]);
  return { state, retry: () => load(true) };
}

export function audienceMeasurable(s: AnalyticsSummary, from: string): boolean {
  return Boolean(s.measurable_from && from >= (s.tracking_activation_date || s.measurable_from));
}
