/**
 * Production-stability primitives for the Supabase data layer
 * (2026-12-13). Plain ESM with no framework imports so the exact code
 * that runs in production is also exercised by `node --test`.
 *
 * Two jobs:
 *  1. Structured, sanitized failure logging: one line per failed
 *     query segment, categorized (timeout / permission / missing
 *     table / invalid query / network / config / unknown). Empty
 *     results are NOT failures and never log.
 *  2. safeSegment(): run one independent query segment with retry,
 *     inspect the Supabase { data, error } result explicitly, log on
 *     failure, and return { data, failed } so one segment's failure
 *     can never reject or blank the others.
 */

/**
 * @typedef {{ code?: string, message?: string, details?: string, hint?: string }} QueryErrorLike
 * @typedef {'timeout'|'permission'|'missing-table'|'invalid-query'|'network'|'config'|'unknown'} FailureCategory
 */

/**
 * Classify a Supabase/Postgres/network error into a stable category.
 * Postgres SQLSTATEs: 57014 query_canceled (statement timeout),
 * 42501 insufficient_privilege, 42P01 undefined_table, 42703
 * undefined_column, 22xxx data exceptions, 42xxx syntax/access-rule
 * errors. PostgREST (PGRST*) and fetch-level failures are transport
 * problems from the page's point of view.
 * @param {QueryErrorLike | Error | unknown} error
 * @returns {FailureCategory}
 */
export function categorizeError(error) {
  if (!error) return 'unknown';
  const code = String(/** @type {any} */ (error)?.code ?? '').toUpperCase();
  const raw = /** @type {any} */ (error)?.message ?? String(error);
  const msg = String(raw).toLowerCase();

  // Last-Good Cache (2026-12-13): an attempt cancelled by our own
  // AbortController timeout surfaces as AbortError (fetch) or an
  // "aborted" PostgREST error — both are timeouts from the page's
  // point of view, never a reason to blank a segment.
  if (/** @type {any} */ (error)?.name === 'AbortError' || msg.includes('abort')) return 'timeout';
  if (code === 'CONFIG' || msg.includes('not configured') || msg.includes('missing supabase env')) return 'config';
  if (code === '57014' || msg.includes('statement timeout') || msg.includes('timed out') || msg.includes('timeout')) return 'timeout';
  if (code === '42501' || msg.includes('permission denied') || msg.includes('row-level security') || msg.includes('insufficient privilege')) return 'permission';
  if (code === '42P01' || (msg.includes('relation') && msg.includes('does not exist'))) return 'missing-table';
  if (code.startsWith('PGRST') || msg.includes('fetch failed') || msg.includes('network')
    || msg.includes('econnreset') || msg.includes('econnrefused') || msg.includes('enotfound')
    || msg.includes('socket') || msg.includes('failed to fetch')) return 'network';
  if (code === '42703' || code.startsWith('22') || code.startsWith('42')
    || msg.includes('syntax error') || msg.includes('invalid input') || msg.includes('does not exist')) return 'invalid-query';
  return 'unknown';
}

/**
 * Make an error message safe for one log line: collapse whitespace,
 * redact anything that looks like a credential/token/key or a URL
 * query string, and cap the length. Never include row data.
 * @param {unknown} message
 * @returns {string}
 */
export function sanitizeMessage(message) {
  let text = String(message ?? 'unknown error').replace(/\s+/g, ' ').trim();
  text = text
    .replace(/\b(?:sbp_|sk-|ghp_|github_pat_|eyJ)[A-Za-z0-9._\-+/=]{8,}/g, '[redacted]')
    .replace(/([?&](?:apikey|api_key|token|access_token|key)=)[^&\s]+/gi, '$1[redacted]')
    .replace(/\b(?:apikey|api_key|access_token|authorization|bearer)\s*[:=]?\s*[A-Za-z0-9._\-+/=]{8,}/gi, '[redacted]')
    .replace(/\b[A-Za-z0-9+/]{40,}={0,2}\b/g, '[redacted]');
  return text.slice(0, 200);
}

/**
 * @param {{ query: string, route: string, error: unknown, ts?: string }} entry
 * @returns {string} one structured log line
 */
export function formatQueryFailureLog({ query, route, error, ts }) {
  const message = sanitizeMessage(/** @type {any} */ (error)?.message ?? error);
  return `[data] query=${query} route=${route} category=${categorizeError(error)} ts=${ts ?? new Date().toISOString()} msg=${message}`;
}

/**
 * Log one failed query segment. Server-side only; visitors never see
 * this. Empty results never reach this function.
 * @param {{ query: string, route: string, error: unknown }} entry
 */
export function logQueryFailure({ query, route, error }) {
  console.error(formatQueryFailureLog({ query, route, error }));
}

/**
 * Retry a Supabase-style query (resolves to { data, error }) with a
 * per-attempt timeout cap so a hung query can never stall page
 * generation.
 *
 * Last-Good Cache (2026-12-13): each attempt now receives an
 * AbortSignal and the timeout actually aborts the underlying HTTP
 * request (callers pass it via PostgREST `.abortSignal(signal)`),
 * instead of Promise.race abandoning a zombie query that keeps
 * consuming database resources while retries pile on. Callers that
 * ignore the signal keep working (race fallback still applies).
 * Backoff is jittered so concurrent segments do not retry in
 * lockstep against a distressed database.
 * @template {{ error: unknown }} T
 * @param {(signal: AbortSignal) => PromiseLike<T>} run
 * @param {number} [attempts]
 * @param {number} [timeoutMs]
 * @returns {Promise<T>}
 */
export async function withRetry(run, attempts = 2, timeoutMs = 6000) {
  const attempt = () => {
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({ error: { message: `query timed out after ${timeoutMs}ms` } });
      }, timeoutMs);
    });
    return Promise.race([Promise.resolve(run(controller.signal)), timeout])
      .finally(() => clearTimeout(timer));
  };
  let last = await attempt();
  for (let i = 1; i < attempts && last.error; i++) {
    await new Promise((r) => setTimeout(r, 300 * i + Math.floor(Math.random() * 150)));
    last = await attempt();
  }
  return last;
}

/**
 * Run one independent query segment. Inspects the Supabase error
 * field explicitly (a failed query is never treated as an empty
 * success), logs failures through the structured logger, and returns
 * the fallback with failed=true so callers can degrade per segment.
 * A successful empty result returns failed=false and logs nothing.
 * @template T
 * @param {string} name segment/query name for logs
 * @param {string} route route or variant context for logs
 * @param {(signal: AbortSignal) => PromiseLike<{ data: T, error: unknown }>} run
 * @param {T} fallback value returned when the segment fails
 * @param {{ attempts?: number, timeoutMs?: number }} [opts]
 * @returns {Promise<{ data: T, failed: boolean, error: unknown }>}
 */
export async function safeSegment(name, route, run, fallback, opts = {}) {
  const { attempts = 2, timeoutMs = 6000 } = opts;
  let result;
  try {
    result = await withRetry(run, attempts, timeoutMs);
  } catch (err) {
    logQueryFailure({ query: name, route, error: err });
    return { data: fallback, failed: true, error: err };
  }
  if (result && result.error) {
    logQueryFailure({ query: name, route, error: result.error });
    return { data: fallback, failed: true, error: result.error };
  }
  return { data: result?.data ?? fallback, failed: false, error: null };
}

/* ------------------------------------------------------------------ */
/* Last-Good Cache (2026-12-13)                                        */
/*                                                                     */
/* Per-segment last-good registry: every segment keeps its own last   */
/* SUCCESSFUL snapshot. A failed segment never overwrites its copy,   */
/* and a slow fetch that started earlier can never clobber a newer    */
/* success (timestamp guard on fetch start time + monotonic seq).     */
/* This removes the mixed-generation poisoning where a books-empty    */
/* partial result became the instance fallback and entrenched an      */
/* empty homepage shelf (diagnosis: last-good-cache-diagnosis-        */
/* report.md §b link 5).                                              */
/* ------------------------------------------------------------------ */

/**
 * @typedef {{ data: unknown, startedAt: number, seq: number }} LastGoodEntry
 */

/**
 * Create an empty per-segment last-good registry.
 * @returns {{
 *   record: (name: string, data: unknown, startedAt: number) => boolean,
 *   get: (name: string) => LastGoodEntry | undefined,
 *   ageMs: (name: string, now?: number) => number | null,
 *   snapshot: () => Record<string, { startedAt: number, seq: number }>,
 * }}
 */
export function createLastGoodRegistry() {
  /** @type {Map<string, LastGoodEntry>} */
  const entries = new Map();
  let seq = 0;
  return {
    /**
     * Store a successful segment snapshot. Returns false (and keeps
     * the existing copy) when the fetch started before the stored
     * copy's fetch — an older cycle finishing late must never
     * overwrite a newer success.
     */
    record(name, data, startedAt) {
      const existing = entries.get(name);
      if (existing && startedAt < existing.startedAt) return false;
      entries.set(name, { data, startedAt, seq: ++seq });
      return true;
    },
    get(name) {
      return entries.get(name);
    },
    ageMs(name, now = Date.now()) {
      const entry = entries.get(name);
      return entry ? Math.max(0, now - entry.startedAt) : null;
    },
    snapshot() {
      const out = {};
      for (const [name, entry] of entries) out[name] = { startedAt: entry.startedAt, seq: entry.seq };
      return out;
    },
  };
}

/**
 * One structured segment-status log line (observability, report §f):
 * which segment, whether it came fresh from the DB or from the
 * last-good copy, and the copy's age — enough to diagnose any
 * empty-shelf recurrence from server logs alone.
 * @param {{ segment: string, status: 'ok'|'fallback'|'failed', source: 'db'|'last-good'|'none', cacheAgeMs?: number|null, route: string, ts?: string }} entry
 * @returns {string}
 */
export function formatSegmentLog({ segment, status, source, cacheAgeMs, route, ts }) {
  const age = cacheAgeMs == null ? '-' : String(Math.round(cacheAgeMs / 1000));
  return `[data] segment=${segment} status=${status} source=${source} cache_age_s=${age} route=${route} ts=${ts ?? new Date().toISOString()}`;
}

/**
 * @param {{ segment: string, status: 'ok'|'fallback'|'failed', source: 'db'|'last-good'|'none', cacheAgeMs?: number|null, route: string }} entry
 */
export function logSegmentStatus(entry) {
  const line = formatSegmentLog(entry);
  if (entry.status === 'ok') console.info(line);
  else console.error(line);
}

/**
 * Run one segment through safeSegment and the last-good registry:
 *  - success → snapshot recorded (timestamp-guarded), fresh data
 *    returned with source 'db'. A successful EMPTY result is a real
 *    snapshot and replaces the copy (genuine empty catalog renders
 *    empty; no fake data is ever substituted).
 *  - failure → the segment's own last-good copy is returned with
 *    source 'last-good' when one exists; otherwise the caller's
 *    fallback with source 'none' so render guards can decide.
 * The fetch start time is captured before the first attempt so the
 * timestamp guard compares cycle starts, not completion order.
 * @template T
 * @param {ReturnType<typeof createLastGoodRegistry>} registry
 * @param {string} name
 * @param {string} route
 * @param {(signal: AbortSignal) => PromiseLike<{ data: T, error: unknown }>} run
 * @param {T} fallback
 * @param {{ attempts?: number, timeoutMs?: number }} [opts]
 * @returns {Promise<{ data: T, failed: boolean, error: unknown, source: 'db'|'last-good'|'none', cacheAgeMs: number|null }>}
 */
export async function segmentWithLastGood(registry, name, route, run, fallback, opts = {}) {
  const startedAt = Date.now();
  const r = await safeSegment(name, route, run, fallback, opts);
  if (!r.failed) {
    registry.record(name, r.data, startedAt);
    logSegmentStatus({ segment: name, status: 'ok', source: 'db', cacheAgeMs: 0, route });
    return { ...r, source: 'db', cacheAgeMs: 0 };
  }
  const entry = registry.get(name);
  if (entry) {
    const cacheAgeMs = registry.ageMs(name);
    logSegmentStatus({ segment: name, status: 'fallback', source: 'last-good', cacheAgeMs, route });
    return { data: /** @type {T} */ (entry.data), failed: true, error: r.error, source: 'last-good', cacheAgeMs };
  }
  logSegmentStatus({ segment: name, status: 'failed', source: 'none', cacheAgeMs: null, route });
  return { ...r, source: 'none', cacheAgeMs: null };
}
