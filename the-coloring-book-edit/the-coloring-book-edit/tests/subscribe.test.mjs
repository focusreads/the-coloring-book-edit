/**
 * Email subscription tests (2026-12-19): pure validation logic
 * (lib/subscribe/core.mjs — the exact code the API route and the
 * form run), CSV export shape, static guards on the SQL migration
 * and the API route, and the free-pack PDF asset.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  FREE_PACK_PATH,
  isValidSubscribeEmail,
  normalizeEmail,
  normalizeSource,
  subscribersToCsv,
} from '../lib/subscribe/core.mjs';

test('valid emails pass, normalized to lowercase', () => {
  assert.equal(isValidSubscribeEmail('Reader@Example.COM'), true);
  assert.equal(isValidSubscribeEmail('  a.b+tag@sub.domain.co '), true);
  assert.equal(normalizeEmail('  Reader@Example.COM '), 'reader@example.com');
});

test('invalid emails are refused', () => {
  for (const bad of ['', 'not-an-email', 'a@b', 'a b@c.com', 'a@@c.com', '@c.com', 'a@.com', 'a@c..com', 'a@c .com', 'a\u0000@c.com', null, undefined, 42]) {
    assert.equal(isValidSubscribeEmail(bad), false, `should refuse: ${String(bad)}`);
  }
  assert.equal(isValidSubscribeEmail(`${'a'.repeat(250)}@example.com`), false, 'over 254 chars refused');
});

test('sources map to the known set, junk becomes site', () => {
  assert.equal(normalizeSource('printable-hub'), 'printable-hub');
  assert.equal(normalizeSource('ARTICLE'), 'article');
  assert.equal(normalizeSource('footer'), 'footer');
  assert.equal(normalizeSource('evil<script>'), 'site');
  assert.equal(normalizeSource(''), 'site');
  assert.equal(normalizeSource(null), 'site');
});

test('CSV export quotes cells and keeps the header', () => {
  const csv = subscribersToCsv([
    { email: 'a@example.com', source: 'footer', status: 'subscribed', date: '2026-12-19' },
    { email: 'we"ird@example.com', source: 'article', status: 'unsubscribed', date: '2026-12-20' },
  ]);
  const lines = csv.trimEnd().split('\n');
  assert.equal(lines[0], 'email,source,status,subscribed_date');
  assert.equal(lines[1], '"a@example.com","footer","subscribed","2026-12-19"');
  assert.equal(lines[2], '"we""ird@example.com","article","unsubscribed","2026-12-20"');
  assert.equal(subscribersToCsv([]), 'email,source,status,subscribed_date\n');
});

test('SQL migration keeps the list closed and the RPC guarded', () => {
  const sql = readFileSync(new URL('../supabase/email-subscribers-2026-12-19.sql', import.meta.url), 'utf8');
  assert.match(sql, /create table if not exists public\.email_subscribers/);
  assert.match(sql, /email text not null unique/);
  assert.match(sql, /status text not null default 'subscribed'/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.email_subscribers from anon/);
  assert.match(sql, /create policy "admin all email_subscribers"[\s\S]*is_active_admin\(\)/);
  assert.match(sql, /create or replace function public\.subscribe_email\(p_email text, p_source text\)/);
  assert.match(sql, /security definer set search_path = public/);
  assert.match(sql, /on conflict \(email\) do nothing/);
  assert.match(sql, /grant execute on function public\.subscribe_email\(text, text\) to anon, authenticated/);
  // No public read policy on the subscribers table, ever.
  assert.doesNotMatch(sql, /create policy[^;]*on public\.email_subscribers[^;]*for select[^;]*using \(true\)/);
  // The 2026-12-18 lesson: no regex repetition bound above 255.
  assert.doesNotMatch(sql, /\{0,(2[6-9]\d|[3-9]\d\d)\}/);
});

test('API route validates, rate-limits and surfaces failures', () => {
  const route = readFileSync(new URL('../app/api/subscribe/route.ts', import.meta.url), 'utf8');
  assert.match(route, /sameSite\(req\)/);
  assert.match(route, /isValidSubscribeEmail/);
  assert.match(route, /website_hp/);
  assert.match(route, /sb\.rpc\('subscribe_email'/);
  assert.match(route, /console\.error\('\[subscribe\] subscribe_email failed:'/);
  assert.match(route, /status: 500|500\)/);
  assert.doesNotMatch(route, /error\.message.*json|json\(.*error\.message/);
});

test('free pack PDF exists and is a real multi-page PDF', async () => {
  const path = new URL('../public/free-coloring-pages-pack.pdf', import.meta.url);
  assert.equal(FREE_PACK_PATH, '/free-coloring-pages-pack.pdf');
  assert.ok(existsSync(path), 'pack PDF missing — run node scripts/build-free-pack.mjs');
  const buf = readFileSync(path);
  assert.equal(buf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(statSync(path).size > 100_000, 'pack PDF suspiciously small');
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.load(buf);
  assert.equal(doc.getPageCount(), 11, 'cover + 10 design pages');
  const { width, height } = doc.getPage(1).getSize();
  assert.equal(Math.round(width), 612, 'US Letter width');
  assert.equal(Math.round(height), 792, 'US Letter height');
});
