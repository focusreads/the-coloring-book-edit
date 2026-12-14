/**
 * Failure-simulation tests for the production-stability data layer
 * (2026-12-13). These exercise the exact module production runs
 * (lib/data-resilience.mjs) with mocked Supabase-style results —
 * no database is touched.
 *
 * Scenarios mirror the master prompt's required test table:
 * one segment failing must never take the others down, empty
 * results are not failures, and errors are categorized + logged.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  safeSegment,
  categorizeError,
  formatQueryFailureLog,
  sanitizeMessage,
  withRetry,
  createLastGoodRegistry,
  segmentWithLastGood,
  formatSegmentLog,
} from '../lib/data-resilience.mjs';

const ok = (data) => async () => ({ data, error: null });
const fail = (error) => async () => ({ data: null, error });
const TIMEOUT = { code: '57014', message: 'canceling statement due to statement timeout' };

function captureLogs(fn) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => lines.push(args.join(' '));
  return fn().finally(() => { console.error = original; }).then(() => lines);
}

test('books fails, articles ok: articles render, books flagged failed', async () => {
  const [books, articles] = await Promise.all([
    safeSegment('books', 'base', fail(TIMEOUT), []),
    safeSegment('articles', 'base', ok([{ slug: 'a' }]), []),
  ]);
  assert.equal(books.failed, true);
  assert.deepEqual(books.data, []);
  assert.equal(articles.failed, false);
  assert.deepEqual(articles.data, [{ slug: 'a' }]);
});

test('articles fails, books ok: books remain visible', async () => {
  const [books, articles] = await Promise.all([
    safeSegment('books', 'base', ok([{ slug: 'b' }]), []),
    safeSegment('articles', 'base', fail(TIMEOUT), []),
  ]);
  assert.equal(books.failed, false);
  assert.deepEqual(books.data, [{ slug: 'b' }]);
  assert.equal(articles.failed, true);
});

test('categories fails: fallback served, other segments unaffected', async () => {
  const [cats, books] = await Promise.all([
    safeSegment('categories', 'base', fail({ code: '42501', message: 'permission denied for table categories' }), []),
    safeSegment('books', 'base', ok([{ slug: 'b' }]), []),
  ]);
  assert.equal(cats.failed, true);
  assert.deepEqual(cats.data, []);
  assert.equal(books.failed, false);
});

test('capybara settings segment fails: graceful fallback, flagged', async () => {
  const r = await safeSegment('settings:capybaraProducts', 'products', fail(TIMEOUT), null, { attempts: 1 });
  assert.equal(r.failed, true);
  assert.equal(r.data, null);
});

test('all segments fail: every fallback returned, none throws', async () => {
  const results = await Promise.all([
    safeSegment('books', 'base', fail(TIMEOUT), [], { attempts: 1 }),
    safeSegment('articles', 'base', fail(TIMEOUT), [], { attempts: 1 }),
    safeSegment('categories', 'base', fail(TIMEOUT), [], { attempts: 1 }),
  ]);
  assert.ok(results.every((r) => r.failed));
  assert.ok(results.every((r) => Array.isArray(r.data)));
});

test('empty success (0 rows, no error) is NOT a failure and logs nothing', async () => {
  let r;
  const lines = await captureLogs(async () => {
    r = await safeSegment('books', 'base', ok([]), []);
  });
  assert.equal(r.failed, false);
  assert.deepEqual(r.data, []);
  assert.equal(lines.length, 0);
});

test('retry recovers a transient failure', async () => {
  let calls = 0;
  const flaky = async () => (++calls === 1 ? { data: null, error: TIMEOUT } : { data: [1], error: null });
  const r = await safeSegment('books', 'base', flaky, [], { attempts: 2 });
  assert.equal(r.failed, false);
  assert.deepEqual(r.data, [1]);
  assert.equal(calls, 2);
});

test('thrown exception is isolated as a failed segment', async () => {
  const r = await safeSegment('books', 'base', async () => { throw new Error('fetch failed'); }, [], { attempts: 1 });
  assert.equal(r.failed, true);
  assert.deepEqual(r.data, []);
});

test('slow query hits the timeout cap and is categorized timeout', async () => {
  const slow = () => new Promise(() => {}); // never resolves
  const r = await safeSegment('books', 'base', slow, [], { attempts: 1, timeoutMs: 30 });
  assert.equal(r.failed, true);
  assert.equal(categorizeError(r.error), 'timeout');
});

test('error categorization', () => {
  assert.equal(categorizeError({ code: '57014', message: 'canceling statement due to statement timeout' }), 'timeout');
  assert.equal(categorizeError({ message: 'query timed out after 6s' }), 'timeout');
  assert.equal(categorizeError({ code: '42501', message: 'permission denied for table books' }), 'permission');
  assert.equal(categorizeError({ code: '42P01', message: 'relation "books" does not exist' }), 'missing-table');
  assert.equal(categorizeError({ code: '42703', message: 'column books.nope does not exist' }), 'invalid-query');
  assert.equal(categorizeError({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }), 'network');
  assert.equal(categorizeError(new Error('fetch failed')), 'network');
  assert.equal(categorizeError({ code: 'CONFIG', message: 'Supabase env vars missing' }), 'config');
  assert.equal(categorizeError({ message: 'something odd' }), 'unknown');
});

test('log line format is structured and single-line', () => {
  const line = formatQueryFailureLog({
    query: 'books', route: 'base', error: TIMEOUT, ts: '2026-12-13T06:00:00.000Z',
  });
  assert.match(line, /^\[data\] query=books route=base category=timeout ts=2026-12-13T06:00:00\.000Z msg=canceling statement due to statement timeout$/);
  assert.ok(!line.includes('\n'));
});

test('log sanitization redacts credentials and collapses whitespace', () => {
  const dirty = 'failed\nwith key sbp_1234567890abcdef and apikey=supersecretvalue123';
  const clean = sanitizeMessage(dirty);
  assert.ok(!clean.includes('sbp_1234567890abcdef'));
  assert.ok(!clean.includes('supersecretvalue123'));
  assert.ok(!clean.includes('\n'));
});

test('sitemap-style segments: one failure keeps the other URL groups', async () => {
  const seg = (name, run) => safeSegment(name, 'sitemap', run, null, { attempts: 1 });
  const [cats, books, arts] = await Promise.all([
    seg('sitemap:categories', ok([{ slug: 'floral' }])),
    seg('sitemap:books', fail(TIMEOUT)),
    seg('sitemap:articles', ok([{ slug: 'guide' }])),
  ]);
  const groups = [cats, books, arts].filter((r) => !r.failed).flatMap((r) => r.data);
  assert.deepEqual(groups.map((g) => g.slug), ['floral', 'guide']);
  assert.equal(books.failed, true);
});

/* ---------------- Last-Good Cache (2026-12-13) ---------------- */

test('AbortError categorizes as timeout', () => {
  const abort = new Error('The operation was aborted');
  abort.name = 'AbortError';
  assert.equal(categorizeError(abort), 'timeout');
  assert.equal(categorizeError({ message: 'AbortError: signal aborted' }), 'timeout');
});

test('withRetry passes an AbortSignal and aborts it on timeout', async () => {
  let seenSignal = null;
  const hang = (signal) => { seenSignal = signal; return new Promise(() => {}); };
  const r = await withRetry(hang, 1, 30);
  assert.equal(categorizeError(r.error), 'timeout');
  assert.ok(seenSignal instanceof AbortSignal);
  assert.equal(seenSignal.aborted, true);
});

test('registry: older fetch start cannot overwrite a newer success', () => {
  const reg = createLastGoodRegistry();
  assert.equal(reg.record('books', [{ slug: 'new' }], 2000), true);
  assert.equal(reg.record('books', [{ slug: 'old' }], 1000), false);
  assert.deepEqual(reg.get('books').data, [{ slug: 'new' }]);
  assert.equal(reg.record('books', [{ slug: 'newer' }], 3000), true);
  assert.deepEqual(reg.get('books').data, [{ slug: 'newer' }]);
  assert.ok(reg.get('books').seq > 1);
});

test('asymmetric failure: books down serves last-good, articles refresh', async () => {
  const reg = createLastGoodRegistry();
  const warm = await segmentWithLastGood(reg, 'books', 'base', ok([{ slug: 'b1' }]), [], { attempts: 1 });
  assert.equal(warm.source, 'db');
  const [books, arts] = await Promise.all([
    segmentWithLastGood(reg, 'books', 'base', fail(TIMEOUT), [], { attempts: 1 }),
    segmentWithLastGood(reg, 'articles', 'base', ok([{ slug: 'a2' }]), [], { attempts: 1 }),
  ]);
  assert.equal(books.failed, true);
  assert.equal(books.source, 'last-good');
  assert.deepEqual(books.data, [{ slug: 'b1' }]);
  assert.equal(arts.failed, false);
  assert.deepEqual(arts.data, [{ slug: 'a2' }]);
});

test('poisoning guard: failed cycle never overwrites the last-good copy', async () => {
  const reg = createLastGoodRegistry();
  await segmentWithLastGood(reg, 'books', 'base', ok([{ slug: 'b1' }, { slug: 'b2' }]), [], { attempts: 1 });
  const before = reg.get('books');
  await segmentWithLastGood(reg, 'books', 'base', fail(TIMEOUT), [], { attempts: 1 });
  await segmentWithLastGood(reg, 'books', 'base', fail(TIMEOUT), [], { attempts: 1 });
  assert.equal(reg.get('books'), before);
  assert.deepEqual(reg.get('books').data, [{ slug: 'b1' }, { slug: 'b2' }]);
});

test('failure with no last-good reports source none (render guard input)', async () => {
  const reg = createLastGoodRegistry();
  const r = await segmentWithLastGood(reg, 'books', 'base', fail(TIMEOUT), [], { attempts: 1 });
  assert.equal(r.failed, true);
  assert.equal(r.source, 'none');
  assert.equal(r.cacheAgeMs, null);
});

test('genuine empty success replaces last-good (no fake data substituted)', async () => {
  const reg = createLastGoodRegistry();
  await segmentWithLastGood(reg, 'books', 'base', ok([{ slug: 'b1' }]), [], { attempts: 1 });
  const r = await segmentWithLastGood(reg, 'books', 'base', ok([]), [], { attempts: 1 });
  assert.equal(r.failed, false);
  assert.deepEqual(r.data, []);
  assert.deepEqual(reg.get('books').data, []);
});

test('segment log line carries status, source and cache age', () => {
  const line = formatSegmentLog({
    segment: 'books', status: 'fallback', source: 'last-good', cacheAgeMs: 412_000,
    route: 'base', ts: '2026-12-13T14:50:00.000Z',
  });
  assert.match(line, /^\[data\] segment=books status=fallback source=last-good cache_age_s=412 route=base ts=2026-12-13T14:50:00\.000Z$/);
});
