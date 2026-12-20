import { readFile, stat } from 'fs/promises';
import path from 'path';
import { getBackend, isLicenseTestMode } from '@/lib/license/backend';
import { buildLicensedPack } from '@/lib/license/pdf';
import { getSupabase } from '@/lib/supabase';
import { computeIpHash, json, rateLimited, tooMany } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/license/licensed-pack?code=
 * Validates the unlock code, then returns a PDF with every
 * published coloring design (cover + one page per design, footer
 * naming the licensee — no watermark across the art).
 *
 * Design source:
 *  - Production: game_pages rows with status 'published'
 *    (title, svg_url) ordered by sort_order; each SVG is fetched
 *    from Storage with a timeout. Failures are skipped and counted
 *    in the x-license-pack-skipped response header.
 *  - Test mode (LICENSE_TEST_MODE=1): lib/coloring-game/pages.json
 *    via fs — the seed SVG file supabase/game-seed/<slug>.svg when
 *    present, otherwise the page's embedded SVG markup wrapped in
 *    an <svg> element (pages.json carries the full artwork for all
 *    bundled pages). Pages with neither are skipped and counted.
 *
 * The fetched design list is cached in module memory for 10
 * minutes; generated PDFs are cached per license for 10 minutes
 * (each PDF names its licensee, so bytes are never shared across
 * licenses). Cap: 400 designs.
 */

const MAX_DESIGNS = 400;
const CACHE_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_SVG_BYTES = 2 * 1024 * 1024;

interface DesignList {
  designs: { title: string; svg: string }[];
  skipped: number;
  key: string;
  at: number;
}

let designsCache: DesignList | null = null;
const pdfCache = new Map<string, { bytes: Uint8Array; at: number }>();

async function fetchSvgText(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > MAX_SVG_BYTES) return null;
    const text = new TextDecoder().decode(buf);
    return text.includes('<svg') ? text : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function loadDesignsFromSupabase(): Promise<DesignList | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb
    .from('game_pages')
    .select('title, svg_url, updated_at')
    .eq('status', 'published')
    .order('sort_order', { ascending: true })
    .limit(MAX_DESIGNS);
  if (error || !data) return null;
  const rows = data as { title: string; svg_url: string | null; updated_at: string }[];
  const maxUpdated = rows.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '');
  const key = `sb:${rows.length}:${maxUpdated}`;
  if (designsCache && designsCache.key === key && Date.now() - designsCache.at < CACHE_MS) {
    return designsCache;
  }
  const designs: { title: string; svg: string }[] = [];
  let skipped = 0;
  const CONCURRENCY = 8;
  for (let i = 0; i < rows.length; i += CONCURRENCY) {
    const batch = rows.slice(i, i + CONCURRENCY);
    const texts = await Promise.all(
      batch.map((r) => (r.svg_url ? fetchSvgText(r.svg_url) : Promise.resolve(null))),
    );
    batch.forEach((r, j) => {
      const text = texts[j];
      if (text) designs.push({ title: r.title || 'Coloring Page', svg: text });
      else skipped += 1;
    });
  }
  const list: DesignList = { designs, skipped, key, at: Date.now() };
  designsCache = list;
  return list;
}

async function loadDesignsFromTestFiles(): Promise<DesignList | null> {
  const root = process.cwd();
  const pagesPath = path.join(root, 'lib', 'coloring-game', 'pages.json');
  let mtime = '';
  try {
    mtime = String((await stat(pagesPath)).mtimeMs);
  } catch {
    return null;
  }
  const key = `test:${mtime}`;
  if (designsCache && designsCache.key === key && Date.now() - designsCache.at < CACHE_MS) {
    return designsCache;
  }
  let parsed: { pages?: { slug?: string; title?: string; svg?: string }[] };
  try {
    parsed = JSON.parse(await readFile(pagesPath, 'utf8'));
  } catch {
    return null;
  }
  const pages = Array.isArray(parsed.pages) ? parsed.pages.slice(0, MAX_DESIGNS) : [];
  const designs: { title: string; svg: string }[] = [];
  let skipped = 0;
  for (const page of pages) {
    const title = page.title || 'Coloring Page';
    let svg: string | null = null;
    if (page.slug) {
      try {
        const seed = await readFile(path.join(root, 'supabase', 'game-seed', `${page.slug}.svg`), 'utf8');
        if (seed.includes('<svg')) svg = seed;
      } catch {
        /* fall through to the embedded markup */
      }
    }
    if (!svg && typeof page.svg === 'string' && page.svg.trim()) {
      svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">${page.svg}</svg>`;
    }
    if (svg) designs.push({ title, svg });
    else skipped += 1;
  }
  const list: DesignList = { designs, skipped, key, at: Date.now() };
  designsCache = list;
  return list;
}

export async function GET(req: Request) {
  const ipHash = computeIpHash(req);
  if (rateLimited(`pack:${ipHash}`, 5)) return tooMany();
  const code = (new URL(req.url).searchParams.get('code') || '').slice(0, 60);
  if (!code) return json({ ok: false, error: 'missing_code' }, 400);

  const v = await getBackend().validateCode({ code, ipHash });
  if (!v.valid) {
    return json({ ok: false, error: v.error || 'invalid_code' }, v.error === 'rate_limited' ? 429 : 403);
  }

  const list = isLicenseTestMode() ? await loadDesignsFromTestFiles() : await loadDesignsFromSupabase();
  if (!list) return json({ ok: false, error: 'backend_unavailable' }, 503);
  if (list.designs.length === 0) return json({ ok: false, error: 'no_designs' }, 503);

  const licenseId = v.licenseId || '';
  const cacheKey = `${licenseId}|${list.key}`;
  let bytes: Uint8Array | null = null;
  const cached = pdfCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    bytes = cached.bytes;
  } else {
    try {
      bytes = await buildLicensedPack({
        designs: list.designs,
        licenseId,
        buyerName: v.buyerName || '',
      });
    } catch {
      return json({ ok: false, error: 'pdf_failed' }, 500);
    }
    pdfCache.set(cacheKey, { bytes, at: Date.now() });
    if (pdfCache.size > 20) {
      for (const [k, entry] of pdfCache) {
        if (Date.now() - entry.at >= CACHE_MS) pdfCache.delete(k);
        if (pdfCache.size <= 10) break;
      }
    }
  }

  return new Response(Buffer.from(bytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="coloring-book-edit-licensed-pack.pdf"',
      'Cache-Control': 'no-store',
      'x-license-pack-designs': String(list.designs.length),
      'x-license-pack-skipped': String(list.skipped),
    },
  });
}
