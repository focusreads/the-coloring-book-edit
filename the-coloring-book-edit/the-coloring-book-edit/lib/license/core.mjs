/**
 * Commercial License — pure logic (2026-12-19).
 *
 * Plain ESM with no platform imports, so the exact code that runs
 * on the server is also exercised by `node --test`
 * (tests/commercial-license.test.mjs imports this file directly).
 * lib/license/core.ts re-exports these with types for the app.
 *
 * SHA-256/MD5 are implemented in pure JS below (WebCrypto has no
 * MD5 and only async SHA-256; node:crypto cannot be bundled into
 * client-reachable module graphs). The implementations are
 * verified against node:crypto in the test suite over random,
 * unicode, empty, and multi-block inputs. Inputs here are tiny
 * (codes, signature strings), so speed is irrelevant.
 *
 * Byte-for-byte mirrors in supabase/commercial-license-2026-12-19.sql:
 *  - code hash: hex(sha256(utf8(saltHex || normalizedCode)))
 *  - Skrill md5sig: UPPER(md5(merchant_id || transaction_id ||
 *    UPPER(md5(secret_word)) || mb_amount || mb_currency || status))
 *    with mb_amount/mb_currency/status exactly as posted.
 *  - reference / license-id / code alphabets and formats.
 */

const textEncoder = new TextEncoder();

function utf8Bytes(text) {
  return textEncoder.encode(String(text ?? ''));
}

function bytesToHex(bytes) {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

// SHA-256 constants: fractional parts of cube roots (K) and square
// roots (H) of the first primes, generated with exact BigInt
// integer-root arithmetic (no floating point).
const SHA256_H = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];
const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256Bytes(bytes) {
  const H = SHA256_H.slice();
  const total = ((bytes.length + 9 + 63) >> 6) << 6;
  const msg = new Uint8Array(total);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(total - 4, (bytes.length << 3) >>> 0);
  dv.setUint32(total - 8, Math.floor(bytes.length / 0x20000000));
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const w = new Int32Array(64);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = dv.getInt32(off + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  H.forEach((v, i) => odv.setInt32(i * 4, v));
  return out;
}

// MD5 constants: K[i] = floor(abs(sin(i+1)) * 2^32), verified
// against node:crypto in tests.
const MD5_K = [
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
];
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

function md5Bytes(bytes) {
  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const total = ((bytes.length + 9 + 63) >> 6) << 6;
  const msg = new Uint8Array(total);
  msg.set(bytes);
  msg[bytes.length] = 0x80;
  const dv = new DataView(msg.buffer);
  dv.setUint32(total - 8, (bytes.length << 3) >>> 0, true);
  dv.setUint32(total - 4, Math.floor(bytes.length / 0x20000000), true);
  const leftRotate = (x, c) => ((x << c) | (x >>> (32 - c))) | 0;
  for (let off = 0; off < total; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i += 1) M[i] = dv.getInt32(off + i * 4, true);
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i += 1) {
      let F;
      let g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + MD5_K[i] + M[g]) | 0;
      A = D; D = C; C = B;
      B = (B + leftRotate(F, MD5_S[i])) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  const out = new Uint8Array(16);
  const odv = new DataView(out.buffer);
  odv.setInt32(0, a0, true);
  odv.setInt32(4, b0, true);
  odv.setInt32(8, c0, true);
  odv.setInt32(12, d0, true);
  return out;
}

/**
 * hex(sha256(utf8(text))) — same value as
 * createHash('sha256').update(text, 'utf8').digest('hex').
 * @param {string} text
 * @returns {string}
 */
export function sha256Hex(text) {
  return bytesToHex(sha256Bytes(utf8Bytes(text)));
}

/**
 * hex(md5(utf8(text))) — same value as
 * createHash('md5').update(text, 'utf8').digest('hex').
 * @param {string} text
 * @returns {string}
 */
export function md5Hex(text) {
  return bytesToHex(md5Bytes(utf8Bytes(text)));
}

/** Unambiguous alphabet (no I, L, O, 0, 1) for references and codes. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Default license terms (seed text; sir edits it in Admin). */
export const DEFAULT_TERMS = [
  'Commercial License — The Coloring Book Edit',
  '',
  'This license lets you use our coloring page designs in products and projects you sell or use in your business.',
  '',
  'You may:',
  '• Print and sell physical products using the designs (for example coloring books, worksheets, activity packs, classroom materials, and merchandise).',
  '• Use the designs in digital products you sell (for example printable packs and e-books), as part of a finished product.',
  '• Color, resize, and combine the designs with your own work.',
  '',
  'You may not:',
  '• Sell, share, or give away the design files themselves (the raw coloring pages) as a standalone product or free download.',
  '• Claim the designs as your own artwork or register them as a trademark or logo.',
  '• Use the designs in a way that suggests The Coloring Book Edit endorses your product.',
  '',
  'One license covers one buyer (person or business). The license does not expire. Keep your license certificate and code as proof of purchase. If a payment is refunded or charged back, the license ends.',
  '',
  'Questions: contact us through the website contact page.',
].join('\n');

/** Short summary printed on the certificate (full terms live on /license). */
export const TERMS_SUMMARY =
  'Use our coloring page designs in products and projects you sell or use in your business. You may print and sell physical products and finished digital products using the designs. You may not sell, share, or give away the raw design files themselves, claim the designs as your own artwork, or use them as a trademark or logo. One license covers one buyer and does not expire. If a payment is refunded or charged back, the license ends.';

/**
 * @typedef {(n: number) => Uint8Array} RandomBytesFn
 * @typedef {{ payToEmail?: string, payFromEmail?: string, merchantId?: string, transactionId?: string, mbAmount?: string, mbCurrency?: string, status?: string, md5sig?: string, amount?: string, currency?: string }} SkrillFields
 * @typedef {{ skrillEmail?: string, testMode?: boolean }} SettingsLike
 * @typedef {{ skrillSecretWord?: string, skrillTestEmail?: string, skrillTestSecretWord?: string }} SecretsLike
 */

const defaultRandomBytes = (n) => {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
};

/**
 * Random string over CODE_ALPHABET with rejection sampling (no modulo
 * bias). SQL mirror: license_rand_string().
 * @param {number} len
 * @param {RandomBytesFn} [randomBytes]
 * @returns {string}
 */
export function randomString(len, randomBytes = defaultRandomBytes) {
  const alphabet = CODE_ALPHABET;
  const limit = Math.floor(256 / alphabet.length) * alphabet.length;
  let out = '';
  while (out.length < len) {
    const bytes = randomBytes(Math.max(16, (len - out.length) * 2));
    for (const b of bytes) {
      if (b < limit) {
        out += alphabet[b % alphabet.length];
        if (out.length >= len) break;
      }
    }
  }
  return out;
}

/**
 * New 12-character unlock code (normalized form, no dashes).
 * @param {RandomBytesFn} [randomBytes]
 * @returns {string}
 */
export function generateCodeString(randomBytes = defaultRandomBytes) {
  return randomString(12, randomBytes);
}

/**
 * 16 random bytes as hex — the code salt. SQL: encode(gen_random_bytes(16),'hex').
 * @param {RandomBytesFn} [randomBytes]
 * @returns {string}
 */
export function generateSaltHex(randomBytes = defaultRandomBytes) {
  return bytesToHex(randomBytes(16));
}

/**
 * Normalize a code as typed by a buyer: uppercase, strip everything
 * that is not A-Z/0-9 (dashes, spaces, etc.).
 * @param {unknown} code
 * @returns {string}
 */
export function normalizeCode(code) {
  return String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Display form XXXX-XXXX-XXXX.
 * @param {unknown} code
 * @returns {string}
 */
export function formatCode(code) {
  const n = normalizeCode(code);
  const groups = [];
  for (let i = 0; i < n.length; i += 4) groups.push(n.slice(i, i + 4));
  return groups.join('-');
}

/**
 * First 4 normalized chars — the lookup prefix stored on the code row.
 * @param {unknown} code
 * @returns {string}
 */
export function codePrefix(code) {
  return normalizeCode(code).slice(0, 4);
}

/**
 * True when the normalized code is exactly 12 chars from the alphabet.
 * @param {unknown} code
 * @returns {boolean}
 */
export function isWellFormedCode(code) {
  const n = normalizeCode(code);
  if (n.length !== 12) return false;
  for (const ch of n) if (!CODE_ALPHABET.includes(ch)) return false;
  return true;
}

/**
 * Code hash: hex(sha256(utf8(saltHex || normalizedCode))).
 * SQL mirror: encode(digest(convert_to(salt || normalized,'UTF8'),'sha256'),'hex').
 * @param {string} saltHex
 * @param {unknown} code
 * @returns {string}
 */
export function hashCode(saltHex, code) {
  return sha256Hex(String(saltHex) + normalizeCode(code));
}

/**
 * Timing-safe string equality (lengths must match first). Used on
 * hex digests/signatures; compares every character without early
 * exit on mismatch.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function timingSafeEqualStr(a, b) {
  const sa = String(a);
  const sb = String(b);
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i += 1) diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return diff === 0;
}

/**
 * Verify a typed code against a stored salt+hash.
 * @param {string} saltHex
 * @param {unknown} code
 * @param {string} expectedHashHex
 * @returns {boolean}
 */
export function verifyCodeHash(saltHex, code, expectedHashHex) {
  if (!saltHex || !expectedHashHex) return false;
  return timingSafeEqualStr(hashCode(saltHex, code), String(expectedHashHex).toLowerCase());
}

/**
 * Rate-limit subject for a code: prefix + short unsalted digest, so
 * attempts can be counted per code without storing the code itself.
 * SQL mirror in license_validate_code().
 * @param {unknown} code
 * @returns {string}
 */
export function attemptSubjectForCode(code) {
  const n = normalizeCode(code);
  const digest = sha256Hex(n).slice(0, 16);
  return `${n.slice(0, 4)}:${digest}`;
}

/**
 * Order reference CBE-LIC-YYYYMMDD-XXXXXX (UTC date).
 * @param {Date} [date]
 * @param {RandomBytesFn} [randomBytes]
 * @returns {string}
 */
export function makeReference(date = new Date(), randomBytes = defaultRandomBytes) {
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, '');
  return `CBE-LIC-${ymd}-${randomString(6, randomBytes)}`;
}

/**
 * License id CBE-YYYY-XXXXXX (UTC year).
 * @param {Date} [date]
 * @param {RandomBytesFn} [randomBytes]
 * @returns {string}
 */
export function makeLicenseId(date = new Date(), randomBytes = defaultRandomBytes) {
  return `CBE-${date.toISOString().slice(0, 4)}-${randomString(6, randomBytes)}`;
}

/**
 * @param {unknown} ref
 * @returns {string}
 */
export function normalizeReference(ref) {
  return String(ref ?? '').trim().toUpperCase();
}

/**
 * @param {unknown} ref
 * @returns {boolean}
 */
export function isValidReference(ref) {
  return /^CBE-LIC-\d{8}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(normalizeReference(ref));
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Email check shared by order/claim/admin paths: contract regex,
 * ≤200 chars, no control characters.
 * @param {unknown} email
 * @returns {boolean}
 */
export function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const e = email.trim();
  if (!e || e.length > 200) return false;
  if (/[\u0000-\u001f\u007f]/.test(e)) return false;
  return EMAIL_RE.test(e);
}

/**
 * @param {unknown} email
 * @returns {string}
 */
export function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

/**
 * Paysafe secret-word rule: lowercase letters/numbers only, max 10
 * characters, no special characters. Empty value clears the secret.
 * @param {unknown} value
 * @returns {{ ok: boolean, error?: string }}
 */
export function validateSecretWord(value) {
  const v = String(value ?? '');
  if (v === '') return { ok: true };
  if (/^[a-z0-9]{1,10}$/.test(v)) return { ok: true };
  return {
    ok: false,
    error: 'secret_word_invalid: use lowercase letters and numbers only, max 10 characters, no special characters',
  };
}

/**
 * Parse a posted amount string to integer cents, or null when it is
 * not a plain non-negative decimal with at most 2 fraction digits.
 * @param {unknown} value
 * @returns {number | null}
 */
export function parseAmountToCents(value) {
  const s = String(value ?? '').trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/**
 * Amount with exactly 2 decimals for Skrill form fields.
 * @param {number} amount
 * @returns {string}
 */
export function formatAmount(amount) {
  return Number(amount).toFixed(2);
}

function md5Upper(text) {
  return md5Hex(String(text ?? '')).toUpperCase();
}

/**
 * Skrill Quick Checkout status signature (Paysafe Wallet Checkout):
 * UPPER(md5(merchant_id || transaction_id || UPPER(md5(secret_word))
 * || mb_amount || mb_currency || status)) — every value exactly as
 * posted, mb_amount never reformatted.
 * @param {SkrillFields} fields
 * @param {string} secretWord
 * @returns {string}
 */
export function skrillMd5sig(fields, secretWord) {
  const inner = md5Upper(secretWord ?? '');
  return md5Upper(
    `${fields.merchantId ?? ''}${fields.transactionId ?? ''}${inner}${fields.mbAmount ?? ''}${fields.mbCurrency ?? ''}${fields.status ?? ''}`,
  );
}

/**
 * Timing-safe signature check against the posted md5sig.
 * @param {SkrillFields} fields
 * @param {string} secretWord
 * @returns {boolean}
 */
export function verifySkrillSignature(fields, secretWord) {
  const posted = String(fields.md5sig ?? '').trim().toUpperCase();
  if (!posted || !secretWord) return false;
  return timingSafeEqualStr(skrillMd5sig(fields, secretWord), posted);
}

/**
 * Full Skrill callback verification (signature + merchant + amount).
 * Amount/currency are checked on the FORM values (amount/currency):
 * mb_amount/mb_currency are in the merchant wallet currency and may
 * legitimately differ from USD. Check order: pay_to_email →
 * pay_from_email present → signature → currency → amount, so an
 * unsigned caller learns nothing about the expected amount.
 * @param {SkrillFields} fields
 * @param {{ secretWord: string, expectedPayToEmail: string, orderAmount: number, orderCurrency: string }} opts
 * @returns {{ ok: boolean, error?: string }}
 */
export function verifySkrill(fields, opts) {
  const expectedEmail = normalizeEmail(opts.expectedPayToEmail);
  if (!expectedEmail || !opts.secretWord) return { ok: false, error: 'skrill_not_configured' };
  if (normalizeEmail(fields.payToEmail) !== expectedEmail) return { ok: false, error: 'pay_to_mismatch' };
  if (!isValidEmail(String(fields.payFromEmail ?? ''))) return { ok: false, error: 'missing_pay_from_email' };
  if (!verifySkrillSignature(fields, opts.secretWord)) return { ok: false, error: 'bad_signature' };
  if (String(fields.currency ?? '').trim().toUpperCase() !== String(opts.orderCurrency || 'USD').toUpperCase()) {
    return { ok: false, error: 'currency_mismatch' };
  }
  const cents = parseAmountToCents(fields.amount);
  if (cents === null || cents !== Math.round(Number(opts.orderAmount) * 100)) {
    return { ok: false, error: 'amount_mismatch' };
  }
  return { ok: true };
}

/**
 * The Skrill merchant email that applies right now: the test email
 * while test mode is on, otherwise the live email.
 * @param {SettingsLike} settings
 * @param {SecretsLike} [secrets]
 * @returns {string}
 */
export function effectiveSkrillEmail(settings, secrets = {}) {
  if (settings?.testMode) return String(secrets.skrillTestEmail ?? '').trim();
  return String(settings?.skrillEmail ?? '').trim();
}

/**
 * The Skrill secret word that applies right now (test vs live).
 * @param {SettingsLike} settings
 * @param {SecretsLike} [secrets]
 * @returns {string}
 */
export function effectiveSkrillSecret(settings, secrets = {}) {
  if (settings?.testMode) return String(secrets.skrillTestSecretWord ?? '');
  return String(secrets.skrillSecretWord ?? '');
}

/**
 * A payment method is offered only when its receiving email is set.
 * @param {string} method
 * @param {SettingsLike & { payoneerEmail?: string }} settings
 * @param {SecretsLike} [secrets]
 * @returns {boolean}
 */
export function methodAvailable(method, settings, secrets = {}) {
  if (method === 'skrill') return effectiveSkrillEmail(settings, secrets) !== '';
  if (method === 'payoneer') return String(settings?.payoneerEmail ?? '').trim() !== '';
  return false;
}
