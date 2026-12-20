/**
 * Email subscription — pure validation logic (2026-12-19).
 * The .mjs file is the implementation so `node --test` exercises
 * the exact production code; lib/subscribe/core.ts re-exports it
 * with types for the app. The SQL RPC subscribe_email repeats
 * these rules server-side (defense in depth, same pattern as
 * insert_event), so the two must stay in step.
 */

/** Sources our own forms send; anything else is stored as 'site'. */
export const SUBSCRIBE_SOURCES = ['printable-hub', 'article', 'footer', 'home'];

export const FREE_PACK_PATH = '/free-coloring-pages-pack.pdf';

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** Lowercase + trim; '' when the input is not a string. */
export function normalizeEmail(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

/**
 * Practical email check (same shape as the SQL RPC): one @,
 * dotted domain, no spaces/control characters, RFC length cap.
 */
export function isValidSubscribeEmail(email) {
  const e = normalizeEmail(email);
  if (!e || e.length > 254) return false;
  if (/[\u0000-\u001f\u007f\s]/.test(e)) return false;
  return EMAIL_RE.test(e);
}

/** Map any incoming source label to a known one ('site' fallback). */
export function normalizeSource(source) {
  if (typeof source !== 'string') return 'site';
  const s = source.trim().toLowerCase().slice(0, 60);
  return SUBSCRIBE_SOURCES.includes(s) ? s : 'site';
}

/**
 * CSV for the Admin export (email,source,status,subscribed_date).
 * Cells are quoted and embedded quotes doubled, so an address or
 * source can never break the file structure.
 */
export function subscribersToCsv(rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = ['email,source,status,subscribed_date'];
  for (const r of rows || []) {
    lines.push([cell(r.email), cell(r.source), cell(r.status), cell(r.date)].join(','));
  }
  return lines.join('\n') + '\n';
}
