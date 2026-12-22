/**
 * Route A snapshot builder (2026-12-21 preview).
 * Builds lib/snapshot/public-snapshot.json + lib/snapshot/media-index.json
 * from the 12 public tables: 2026-12-21 export JSON refreshed read-only
 * via anon REST (the same public reads the site itself makes).
 * Also downloads (read-only) any referenced media missing from
 * public/media. Never prints credentials. No writes to Supabase.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXPORT_DB = '/home/hatch/workspace/supabase-export-2026-12-21/cbe/db';
const MEDIA_DIR = join(root, 'public', 'media');
const PRINT_DIR = join(root, 'public', 'printables');
const SNAP_DIR = join(root, 'lib', 'snapshot');
mkdirSync(SNAP_DIR, { recursive: true });

const TABLES = [
  'categories', 'books', 'articles', 'book_reviews', 'site_settings',
  'game_pages', 'game_categories', 'game_parent_links',
  'media_files', 'book_categories', 'article_categories', 'pinterest_boards',
];
const LIGHT_SELECT = {
  media_files: 'id,name,folder,alt_text,size_bytes,mime_type,storage_path,created_at,updated_at',
  site_settings: 'key,value,is_secret',
};

function loadEnv() {
  const env = {};
  try {
    for (const line of readFileSync(join(root, '.env.local'), 'utf8').split('\n')) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].trim();
    }
  } catch { /* export-only mode */ }
  return env;
}
const env = loadEnv();
const SB_URL = (env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

async function restGet(path) {
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}` },
  });
  if (!res.ok) throw new Error(`REST ${res.status}`);
  return res.json();
}

function loadExport(table) {
  try {
    const d = JSON.parse(readFileSync(join(EXPORT_DB, `${table}.json`), 'utf8'));
    return Array.isArray(d) ? d : (d.rows || []);
  } catch { return []; }
}

const keyOf = (table, r) => table === 'site_settings' ? String(r.key) : String(r.id ?? r.slug ?? '');

function mergeRows(table, exportRows, liveRows) {
  if (!liveRows) return { rows: exportRows, source: 'export' };
  if (liveRows.length >= exportRows.length) return { rows: liveRows, source: 'live' };
  // Live returned fewer (RLS hides drafts etc.): union by key, live wins.
  const byKey = new Map(exportRows.map((r) => [keyOf(table, r), r]));
  for (const r of liveRows) byKey.set(keyOf(table, r), r);
  return { rows: [...byKey.values()], source: 'live+export-union' };
}

function stripRow(table, r) {
  const out = { ...r };
  if (table === 'media_files') delete out.url; // base64 payloads never enter the snapshot bundle
  for (const k of Object.keys(out)) {
    if (typeof out[k] === 'string' && out[k].startsWith('data:') && k !== 'content') out[k] = '';
  }
  if (table === 'site_settings' && out.value && typeof out.value === 'object') {
    out.value = JSON.parse(JSON.stringify(out.value, (k, v) =>
      (typeof v === 'string' && v.startsWith('data:')) ? '' : v));
  }
  return out;
}

function listFiles(dir, base = dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p, base));
    else out.push(p.slice(base.length + 1).split('\\').join('/'));
  }
  return out;
}

const STORAGE_RE = /\/storage\/v1\/object\/public\/site-media\/([^\s"'<>)\\]+)/g;
const MEDIA_REF_RE = /\/api\/img\/media\/([0-9a-f-]{36})/gi;
const PRINTABLE_RE = /\/printables\/([A-Za-z0-9._-]+\.pdf)/g;

function collectRefs(tables) {
  const storagePaths = new Set();
  const mediaIds = new Set();
  const printables = new Set();
  const scan = (v) => {
    if (typeof v === 'string') {
      for (const m of v.matchAll(STORAGE_RE)) storagePaths.add(decodeURIComponent(m[1]));
      for (const m of v.matchAll(MEDIA_REF_RE)) mediaIds.add(m[1].toLowerCase());
      for (const m of v.matchAll(PRINTABLE_RE)) printables.add(m[1]);
    } else if (Array.isArray(v)) v.forEach(scan);
    else if (v && typeof v === 'object') Object.values(v).forEach(scan);
  };
  Object.values(tables).forEach(scan);
  return { storagePaths, mediaIds, printables };
}

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, buf);
  return buf.length;
}

async function main() {
  const report = { tables: {}, downloads: [], failures: [] };
  const tables = {};
  for (const table of TABLES) {
    const exportRows = loadExport(table);
    let liveRows = null;
    if (SB_URL && ANON) {
      try {
        const sel = LIGHT_SELECT[table] || '*';
        liveRows = await restGet(`${table}?select=${encodeURIComponent(sel)}&limit=5000`);
        if (!Array.isArray(liveRows)) liveRows = null;
      } catch (e) {
        report.failures.push(`${table}: live refresh failed (${e.message})`);
      }
    }
    const merged = mergeRows(table, exportRows, liveRows);
    let rows = merged.rows.map((r) => stripRow(table, r));
    if (table === 'site_settings') rows = rows.filter((r) => !r.is_secret);
    tables[table] = rows;
    report.tables[table] = {
      export: exportRows.length,
      live: liveRows ? liveRows.length : null,
      snapshot: rows.length,
      source: merged.source,
    };
  }

  // Media index from staged files + media_files rows.
  const staged = new Set(listFiles(MEDIA_DIR));
  const mediaById = {};
  for (const r of tables.media_files) {
    if (r.id && r.storage_path) mediaById[String(r.id).toLowerCase()] = String(r.storage_path);
  }

  // Download referenced media missing from staged files.
  const refs = collectRefs(tables);
  const wantPaths = new Set(refs.storagePaths);
  for (const id of refs.mediaIds) {
    const p = mediaById[id];
    if (p) wantPaths.add(p);
  }
  for (const r of tables.media_files) {
    if (r.storage_path) wantPaths.add(String(r.storage_path));
  }
  for (const p of [...wantPaths].sort()) {
    if (staged.has(p)) continue;
    const dest = join(MEDIA_DIR, p);
    let done = false;
    if (SB_URL) {
      try {
        const bytes = await download(`${SB_URL}/storage/v1/object/public/site-media/${p.split('/').map(encodeURIComponent).join('/')}`, dest);
        report.downloads.push({ path: p, bytes, via: 'storage-public-url' });
        done = true;
      } catch { /* try media row payload below */ }
    }
    if (!done) {
      const row = tables.media_files.find((r) => String(r.storage_path) === p);
      if (row && SB_URL && ANON) {
        try {
          const got = await restGet(`media_files?select=url&id=eq.${row.id}`);
          const url = got?.[0]?.url || '';
          const comma = url.indexOf(',');
          if (url.startsWith('data:') && comma > 5) {
            const buf = Buffer.from(url.slice(comma + 1), 'base64');
            mkdirSync(dirname(dest), { recursive: true });
            writeFileSync(dest, buf);
            report.downloads.push({ path: p, bytes: buf.length, via: 'media-row-data-url' });
            done = true;
          }
        } catch { /* recorded below */ }
      }
    }
    if (!done) report.failures.push(`media missing, download failed: ${p}`);
    else staged.add(p);
  }

  // Printables referenced as /printables/<file>.pdf but not staged.
  const stagedPrint = new Set(listFiles(PRINT_DIR));
  for (const f of [...refs.printables].sort()) {
    if (stagedPrint.has(f)) continue;
    const dest = join(PRINT_DIR, f);
    let done = false;
    if (SB_URL) {
      try {
        const bytes = await download(`${SB_URL}/storage/v1/object/public/site-media/printables/${encodeURIComponent(f)}`, dest);
        report.downloads.push({ path: `printables/${f}`, bytes, via: 'storage-public-url' });
        done = true;
      } catch { /* try live site copy (sir-approved repo PDF precedent) */ }
    }
    if (!done) {
      try {
        const bytes = await download(`https://the-coloring-book-edit.vercel.app/printables/${encodeURIComponent(f)}`, dest);
        report.downloads.push({ path: `printables/${f}`, bytes, via: 'live-site-public-copy' });
        done = true;
      } catch { /* recorded below */ }
    }
    if (!done) report.failures.push(`printable missing, download failed: ${f}`);
    else { stagedPrint.add(f); }
  }

  // Slug -> staged path maps for proxy-URL resolution.
  const resolvePath = (value) => {
    const v = String(value || '');
    const sm = v.match(/\/storage\/v1\/object\/public\/site-media\/([^\s"'<>)\\]+)/);
    if (sm) return decodeURIComponent(sm[1]);
    const mm = v.match(/\/api\/img\/media\/([0-9a-f-]{36})/i);
    if (mm) return mediaById[mm[1].toLowerCase()] || null;
    return null;
  };
  const articleImage = {}, bookImage = {}, reviewImage = {}, settingImage = {};
  for (const r of tables.articles) { const p = resolvePath(r.featured_image_url); if (p && r.slug) articleImage[r.slug] = p; }
  for (const r of tables.books) { const p = resolvePath(r.cover_url); if (p && r.slug) bookImage[r.slug] = p; }
  for (const r of tables.book_reviews) { const p = resolvePath(r.featured_image_url); if (p && r.slug) reviewImage[r.slug] = p; }
  for (const r of tables.site_settings) {
    if (Array.isArray(r.value)) {
      for (const item of r.value) {
        const p = resolvePath(item?.imageUrl || item?.image_url);
        if (p && item?.id) settingImage[`${r.key}/${item.id}`] = p;
      }
    }
  }

  const files = [...staged].sort();
  const mediaIndex = {
    generatedAt: new Date().toISOString(),
    files,
    printables: [...stagedPrint].sort(),
    mediaById,
    articleImage, bookImage, reviewImage, settingImage,
  };
  const snapshot = {
    generatedAt: mediaIndex.generatedAt,
    tables: Object.fromEntries(TABLES.map((t) => [t, tables[t]])),
  };
  writeFileSync(join(SNAP_DIR, 'public-snapshot.json'), JSON.stringify(snapshot));
  writeFileSync(join(SNAP_DIR, 'media-index.json'), JSON.stringify(mediaIndex));
  report.stagedFiles = files.length;
  report.stagedBytes = files.reduce((n, f) => n + statSync(join(MEDIA_DIR, f)).size, 0);
  report.snapshotBytes = statSync(join(SNAP_DIR, 'public-snapshot.json')).size;
  report.indexBytes = statSync(join(SNAP_DIR, 'media-index.json')).size;
  report.unresolvedRefs = {
    storagePaths: [...refs.storagePaths].filter((p) => !staged.has(p)),
    mediaIds: [...refs.mediaIds].filter((id) => !mediaById[id]),
  };
  console.log(JSON.stringify(report, null, 1));
}

main().catch((e) => { console.error('make-snapshot failed:', e.message); process.exit(1); });
