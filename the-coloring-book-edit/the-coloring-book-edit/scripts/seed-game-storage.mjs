#!/usr/bin/env node
/**
 * Seed script (DRAFT — run only after sir's SQL permission + the
 * game SQL has been applied): uploads the 45 starter coloring-page
 * SVG files from supabase/game-seed/ to Supabase Storage
 * (bucket `site-media`, prefix `game/`), matching the svg_url
 * values seeded by supabase/game-admin-panel-2026-12-18.sql.
 *
 * Usage (sir's 2026-12-19 sitting, after the SQL run):
 *   SUPABASE_URL=https://ydqbdukxwgohotrbwqyo.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=<service role key> \
 *   node scripts/seed-game-storage.mjs
 *
 * The service-role key is read from the environment only — never
 * hardcode it, never commit it. The script verifies each upload by
 * reading the public URL back (HTTP 200 + region count), and stops
 * at the first failure so a partial seed is never silent.
 * Until this runs, the game serves its bundled starter artwork.
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const manifestPath = join(here, '..', 'supabase', 'game-seed', 'manifest.json');
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first (service role key from the Supabase dashboard; never commit it).');
  process.exit(1);
}
if (!existsSync(manifestPath)) {
  console.error(`Manifest missing: ${manifestPath}`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
let uploaded = 0;
for (const f of manifest.files) {
  const local = join(here, '..', 'supabase', 'game-seed', `${f.slug}.svg`);
  const body = readFileSync(local);
  const up = await fetch(`${url}/storage/v1/object/${manifest.bucket}/${f.file}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'image/svg+xml',
      'x-upsert': 'true',
    },
    body,
  });
  if (!up.ok) {
    console.error(`FAIL upload ${f.file}: HTTP ${up.status} ${await up.text()}`);
    process.exit(1);
  }
  const check = await fetch(f.url);
  const text = check.ok ? await check.text() : '';
  const regions = (text.match(/class="region"/g) || []).length;
  if (!check.ok || regions !== f.regions) {
    console.error(`FAIL verify ${f.file}: HTTP ${check.status}, regions ${regions} (expected ${f.regions})`);
    process.exit(1);
  }
  uploaded += 1;
  console.log(`OK ${f.file} (${f.regions} regions)`);
}
console.log(`Done: ${uploaded}/${manifest.files.length} game SVG files in Storage.`);
