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
 * generation. Behavior identical to the original lib/data.ts helper.
 * @template {{ error: unknown }} T
 * @param {() => PromiseLike<T>} run
 * @param {number} [attempts]
 * @param {number} [timeoutMs]
 * @returns {Promise<T>}
 */
export async function withRetry(run, attempts = 2, timeoutMs = 6000) {
  const attempt = () => Promise.race([
    Promise.resolve(run()),
    new Promise((resolve) => setTimeout(
      () => resolve({ error: { message: `query timed out after ${timeoutMs}ms` } }), timeoutMs)),
  ]);
  let last = await attempt();
  for (let i = 1; i < attempts && last.error; i++) {
    await new Promise((r) => setTimeout(r, 300 * i));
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
 * @param {() => PromiseLike<{ data: T, error: unknown }>} run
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
