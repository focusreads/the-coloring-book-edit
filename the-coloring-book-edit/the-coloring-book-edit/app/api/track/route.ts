import { getSupabase } from '@/lib/supabase';

/**
 * Analytics event intake (click-tracking reliability fix, 2026-12-14).
 *
 * Why this exists: click events used to be sent from the browser
 * straight to the Supabase RPC with a fire-and-forget fetch. Clicks
 * were silently lost when the database was distressed, when a
 * privacy tool blocked the cross-origin Supabase call, or when the
 * tab closed first — so the admin's Amazon-click count understated
 * Amazon's own click count. The browser now sends events to this
 * same-origin endpoint with navigator.sendBeacon (survives tab
 * close, rarely blocked), and the insert runs server-side through
 * the same validated insert_event RPC (source derived server-side
 * from the referrer host; direct table inserts stay closed by RLS).
 *
 * The endpoint only records analytics events. It always answers
 * 204 — analytics must never break a page or leak error detail.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TYPES = new Set(['pageview', 'amazon_click']);

const clean = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.slice(0, max) : '';

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || !TYPES.has(body.type)) return new Response(null, { status: 204 });
    const sb = getSupabase();
    if (!sb) return new Response(null, { status: 204 });
    await sb.rpc('insert_event', {
      p_type: body.type,
      p_label: clean(body.label, 200),
      p_path: clean(body.path, 300),
      p_visitor: clean(body.visitorId, 64) || null,
      p_session: clean(body.sessionId, 64) || null,
      p_ref_host: clean(body.refHost, 200),
    });
  } catch { /* analytics must never break the page */ }
  return new Response(null, { status: 204 });
}
