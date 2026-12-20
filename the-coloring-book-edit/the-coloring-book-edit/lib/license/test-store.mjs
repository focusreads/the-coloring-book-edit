/**
 * Commercial License — in-memory test backend (2026-12-19).
 *
 * Used ONLY when LICENSE_TEST_MODE=1 (local builds, unit tests,
 * browser tests). Implements the identical rules to the
 * license_* RPCs in supabase/commercial-license-2026-12-19.sql:
 * same validation order, same rate caps (log attempt, then count
 * including the current attempt), same Skrill verification, same
 * code hashing, same state machine. All payment details are fake
 * (merchant-test@example.com); no real secret is ever stored here.
 *
 * Plain ESM so `node --test` imports it directly;
 * lib/license/test-store.ts re-exports it with types.
 */
import {
  DEFAULT_TERMS,
  attemptSubjectForCode,
  effectiveSkrillEmail,
  formatAmount,
  formatCode,
  generateCodeString,
  generateSaltHex,
  hashCode,
  isValidEmail,
  isWellFormedCode,
  makeLicenseId,
  makeReference,
  methodAvailable,
  normalizeCode,
  normalizeEmail,
  normalizeReference,
  skrillMd5sig,
  validateSecretWord,
  verifyCodeHash,
  verifySkrill,
} from './core.mjs';

const randomUUID = () => globalThis.crypto.randomUUID();

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const PLAIN_WINDOW_MS = 30 * DAY_MS;

function defaultSettings() {
  return {
    enabled: true,
    priceUsd: 50,
    currency: 'USD',
    skrillEmail: 'merchant-test@example.com',
    payoneerEmail: 'payoneer-test@example.com',
    termsText: DEFAULT_TERMS,
    watermarkEnabled: true,
    testMode: true,
  };
}

function defaultSecrets() {
  // Fake test values only. The seeded test secret predates the
  // Paysafe secret-word format rule; adminSetSecret enforces that
  // rule for every value set through the API.
  return {
    skrillSecretWord: 'test-secret-word',
    skrillTestEmail: 'merchant-test@example.com',
    skrillTestSecretWord: 'test-secret-word',
  };
}

/**
 * Create an isolated test store. `now` is injectable so tests can
 * advance the clock (30-day code reveal window, rate windows).
 * @param {{ now?: () => number }} [opts]
 */
export function createTestStore(opts = {}) {
  const now = opts.now || (() => Date.now());
  const iso = (ms) => new Date(ms).toISOString();

  let settings = defaultSettings();
  let secrets = defaultSecrets();
  /** @type {Map<string, any>} */ let orders = new Map();
  /** @type {Map<string, any>} */ let codes = new Map(); // by code id
  /** @type {Array<{kind:string, ipHash:string, subject:string, at:number}>} */ let attempts = [];

  function reset() {
    settings = defaultSettings();
    secrets = defaultSecrets();
    orders = new Map();
    codes = new Map();
    attempts = [];
  }

  function logAttempt(kind, ipHash, subject) {
    attempts.push({ kind, ipHash: String(ipHash || ''), subject: String(subject || ''), at: now() });
  }

  function countAttempts(kind, { ipHash, subject, windowMs }) {
    const since = now() - windowMs;
    let n = 0;
    for (const a of attempts) {
      if (a.kind !== kind || a.at <= since) continue;
      if (ipHash !== undefined && a.ipHash !== ipHash) continue;
      if (subject !== undefined && a.subject !== subject) continue;
      n += 1;
    }
    return n;
  }

  function orderByReference(reference) {
    const ref = normalizeReference(reference);
    for (const o of orders.values()) if (o.reference === ref) return o;
    return null;
  }

  function codeForOrder(orderId) {
    for (const c of codes.values()) if (c.orderId === orderId) return c;
    return null;
  }

  function uniqueLicenseId() {
    for (let i = 0; i < 10; i += 1) {
      const id = makeLicenseId(new Date(now()));
      let taken = false;
      for (const c of codes.values()) if (c.licenseId === id) { taken = true; break; }
      if (!taken) return id;
    }
    throw new Error('license_id_collision');
  }

  /**
   * Issue (or with replace=true, reissue) the order's code. Mirrors
   * license_issue_code(): one code row per order; reissue keeps the
   * license_id and issued_at, replaces the code material, resets
   * the validation count and the 30-day reveal window.
   */
  function issueCode(order, replace) {
    const existing = codeForOrder(order.id);
    if (existing && existing.status === 'active' && !replace) return existing;
    const codeStr = generateCodeString();
    const salt = generateSaltHex();
    const at = now();
    if (existing) {
      existing.codePrefix = codeStr.slice(0, 4);
      existing.salt = salt;
      existing.hash = hashCode(salt, codeStr);
      existing.plain = formatCode(codeStr);
      existing.plainUntil = at + PLAIN_WINDOW_MS;
      existing.status = 'active';
      existing.validationCount = 0;
      existing.lastValidatedAt = null;
      return existing;
    }
    const rec = {
      id: randomUUID(),
      orderId: order.id,
      licenseId: uniqueLicenseId(),
      codePrefix: codeStr.slice(0, 4),
      salt,
      hash: hashCode(salt, codeStr),
      plain: formatCode(codeStr),
      plainUntil: at + PLAIN_WINDOW_MS,
      status: 'active',
      issuedAt: at,
      lastValidatedAt: null,
      validationCount: 0,
    };
    codes.set(rec.id, rec);
    return rec;
  }

  function lazyExpirePlain(code) {
    if (code && code.plain !== null && code.plainUntil !== null && code.plainUntil <= now()) {
      code.plain = null;
    }
  }

  function publicSettings() {
    if (!settings.enabled) return { enabled: false };
    return {
      enabled: true,
      priceUsd: settings.priceUsd,
      currency: settings.currency,
      skrillEmail: effectiveSkrillEmail(settings, secrets),
      payoneerEmail: settings.payoneerEmail,
      termsText: settings.termsText,
      watermarkEnabled: settings.watermarkEnabled,
      testMode: settings.testMode,
    };
  }

  function createOrder(input) {
    const email = String(input?.email ?? '').trim();
    const name = String(input?.name ?? '');
    const method = String(input?.method ?? '');
    const ipHash = String(input?.ipHash ?? '');
    if (!isValidEmail(email)) return { ok: false, error: 'invalid_email' };
    if (name.length > 120) return { ok: false, error: 'invalid_name' };
    if (method !== 'skrill' && method !== 'payoneer') return { ok: false, error: 'invalid_method' };
    if (!settings.enabled) return { ok: false, error: 'license_disabled' };
    if (!methodAvailable(method, settings, secrets)) return { ok: false, error: 'method_unavailable' };

    const subject = normalizeEmail(email);
    logAttempt('order', ipHash, subject);
    const emailAttempts = countAttempts('order', { subject, windowMs: DAY_MS });
    const since = now() - DAY_MS;
    let emailOrders = 0;
    for (const o of orders.values()) {
      if (normalizeEmail(o.buyerEmail) === subject && o.createdAtMs > since) emailOrders += 1;
    }
    if (emailAttempts > 5 || emailOrders >= 5) return { ok: false, error: 'rate_limited' };
    if (countAttempts('order', { ipHash, windowMs: DAY_MS }) > 20) return { ok: false, error: 'rate_limited' };

    let reference = '';
    for (let i = 0; i < 10; i += 1) {
      reference = makeReference(new Date(now()));
      if (!orderByReference(reference)) break;
      reference = '';
    }
    if (!reference) return { ok: false, error: 'reference_collision' };

    const at = now();
    const order = {
      id: randomUUID(),
      reference,
      buyerEmail: email,
      buyerName: name.trim(),
      method,
      amount: settings.priceUsd,
      currency: 'USD',
      status: 'pending',
      skrillTxnId: null,
      skrillPayFromEmail: null,
      payoneerTxnId: null,
      testMode: settings.testMode,
      note: null,
      createdAtMs: at,
      updatedAtMs: at,
      paidAtMs: null,
      decidedAtMs: null,
      decidedBy: null,
    };
    orders.set(order.id, order);
    return { ok: true, reference, amount: order.amount, currency: order.currency, testMode: order.testMode };
  }

  function skrillStatus(f) {
    const ipHash = String(f?.ipHash ?? '');
    const reference = normalizeReference(f?.transactionId);
    logAttempt('skrill_cb', ipHash, reference);
    const order = orderByReference(reference);
    if (!order) return { ok: false, result: 'ignored', error: 'unknown_reference' };
    if (order.method !== 'skrill') return { ok: false, result: 'ignored', error: 'wrong_method' };

    // Credentials follow the mode the order was created in.
    const expectedEmail = order.testMode ? secrets.skrillTestEmail : settings.skrillEmail;
    const secretWord = order.testMode ? secrets.skrillTestSecretWord : secrets.skrillSecretWord;
    const check = verifySkrill(f, {
      secretWord,
      expectedPayToEmail: expectedEmail,
      orderAmount: order.amount,
      orderCurrency: order.currency,
    });
    if (!check.ok) return { ok: false, result: 'ignored', error: check.error };

    const status = String(f.status ?? '').trim();
    const composite = `${reference}:${status}:${String(f.mbAmount ?? '')}`;
    const mbNote = `Skrill mb_amount=${String(f.mbAmount ?? '')} mb_currency=${String(f.mbCurrency ?? '')}` +
      (f.failedReasonCode ? ` failed_reason_code=${String(f.failedReasonCode)}` : '');
    const touch = () => {
      order.skrillPayFromEmail = String(f.payFromEmail ?? '').trim();
      order.note = mbNote;
      order.updatedAtMs = now();
    };

    if (status === '2') {
      if (order.status === 'paid' || order.status === 'approved') {
        return { ok: true, result: 'duplicate' };
      }
      if (order.status !== 'pending' && order.status !== 'claim_submitted') {
        return { ok: false, result: 'ignored', error: 'order_closed' };
      }
      touch();
      order.status = 'paid';
      order.paidAtMs = now();
      order.skrillTxnId = composite;
      issueCode(order, false);
      return { ok: true, result: 'paid' };
    }
    if (status === '0') {
      if (order.status === 'paid' || order.status === 'approved') return { ok: true, result: 'duplicate' };
      if (order.status === 'pending' || order.status === 'claim_submitted') {
        touch();
        return { ok: true, result: 'pending' };
      }
      return { ok: false, result: 'ignored', error: 'order_closed' };
    }
    if (status === '-1' || status === '-2') {
      if (order.status === 'paid' || order.status === 'approved') {
        return { ok: false, result: 'ignored', error: 'already_paid' };
      }
      if (order.status === 'rejected') return { ok: true, result: 'duplicate' };
      if (order.status === 'pending' || order.status === 'claim_submitted') {
        touch();
        order.status = 'rejected';
        order.decidedAtMs = now();
        order.skrillTxnId = composite;
        return { ok: true, result: 'rejected' };
      }
      return { ok: false, result: 'ignored', error: 'order_closed' };
    }
    if (status === '-3') {
      if (order.status === 'refunded') return { ok: true, result: 'duplicate' };
      touch();
      order.status = 'refunded';
      order.decidedAtMs = now();
      order.skrillTxnId = composite;
      const code = codeForOrder(order.id);
      if (code && code.status === 'active') code.status = 'revoked';
      return { ok: true, result: 'refunded' };
    }
    return { ok: false, result: 'ignored', error: 'bad_status' };
  }

  function submitClaim(input) {
    const reference = normalizeReference(input?.reference);
    const ipHash = String(input?.ipHash ?? '');
    logAttempt('claim', ipHash, reference);
    if (countAttempts('claim', { ipHash, windowMs: HOUR_MS }) > 10) return { ok: false, error: 'rate_limited' };
    const txnId = String(input?.txnId ?? '').trim();
    if (txnId.length < 3 || txnId.length > 80) return { ok: false, error: 'invalid_txn' };
    const order = orderByReference(reference);
    if (!order || normalizeEmail(order.buyerEmail) !== normalizeEmail(input?.email)) {
      return { ok: false, error: 'not_found' };
    }
    if (order.method !== 'payoneer') return { ok: false, error: 'wrong_method' };
    if (order.status !== 'pending' && order.status !== 'claim_submitted') {
      return { ok: false, error: 'order_closed' };
    }
    order.payoneerTxnId = txnId;
    order.status = 'claim_submitted';
    order.updatedAtMs = now();
    return { ok: true };
  }

  function orderStatus(input) {
    const reference = normalizeReference(input?.reference);
    const ipHash = String(input?.ipHash ?? '');
    logAttempt('status', ipHash, reference);
    if (countAttempts('status', { ipHash, windowMs: HOUR_MS }) > 30) return { ok: false, error: 'rate_limited' };
    const order = orderByReference(reference);
    if (!order || normalizeEmail(order.buyerEmail) !== normalizeEmail(input?.email)) {
      return { ok: false, error: 'not_found' };
    }
    const code = codeForOrder(order.id);
    lazyExpirePlain(code);
    const out = {
      ok: true,
      status: order.status,
      method: order.method,
      amount: order.amount,
      currency: order.currency,
    };
    if (code && code.status === 'active') {
      out.licenseId = code.licenseId;
      out.issuedAt = iso(code.issuedAt);
      if (code.plain !== null && code.plainUntil > now()) out.code = code.plain;
    }
    return out;
  }

  function validateCode(input) {
    const normalized = normalizeCode(input?.code);
    const ipHash = String(input?.ipHash ?? '');
    const subject = attemptSubjectForCode(normalized);
    logAttempt('validate', ipHash, subject);
    if (countAttempts('validate', { ipHash, windowMs: HOUR_MS }) > 30) {
      return { valid: false, error: 'rate_limited' };
    }
    if (countAttempts('validate', { subject, windowMs: DAY_MS }) > 100) {
      return { valid: false, error: 'rate_limited' };
    }
    if (!isWellFormedCode(normalized)) return { valid: false, error: 'invalid_code' };
    const prefix = normalized.slice(0, 4);
    let matched = null;
    for (const c of codes.values()) {
      if (c.codePrefix !== prefix) continue;
      if (verifyCodeHash(c.salt, normalized, c.hash)) { matched = c; break; }
    }
    if (!matched) return { valid: false, error: 'invalid_code' };
    if (matched.status !== 'active') return { valid: false, error: 'revoked' };
    matched.lastValidatedAt = now();
    matched.validationCount += 1;
    const order = orders.get(matched.orderId);
    return {
      valid: true,
      licenseId: matched.licenseId,
      buyerName: order?.buyerName ?? '',
      buyerEmail: order?.buyerEmail ?? '',
      issuedAt: iso(matched.issuedAt),
    };
  }

  function orderRow(o) {
    return {
      id: o.id,
      reference: o.reference,
      buyerEmail: o.buyerEmail,
      buyerName: o.buyerName,
      method: o.method,
      amount: o.amount,
      currency: o.currency,
      status: o.status,
      skrillTxnId: o.skrillTxnId,
      skrillPayFromEmail: o.skrillPayFromEmail,
      payoneerTxnId: o.payoneerTxnId,
      testMode: o.testMode,
      note: o.note,
      createdAt: iso(o.createdAtMs),
      updatedAt: iso(o.updatedAtMs),
      paidAt: o.paidAtMs === null ? null : iso(o.paidAtMs),
      decidedAt: o.decidedAtMs === null ? null : iso(o.decidedAtMs),
      decidedBy: o.decidedBy,
    };
  }

  function codeRow(c) {
    lazyExpirePlain(c);
    const o = orders.get(c.orderId);
    return {
      id: c.id,
      orderId: c.orderId,
      licenseId: c.licenseId,
      codePrefix: c.codePrefix,
      codePlain: c.plain !== null && c.plainUntil > now() ? c.plain : null,
      plainUntil: c.plainUntil === null ? null : iso(c.plainUntil),
      status: c.status,
      issuedAt: iso(c.issuedAt),
      lastValidatedAt: c.lastValidatedAt === null ? null : iso(c.lastValidatedAt),
      validationCount: c.validationCount,
      reference: o?.reference,
      buyerEmail: o?.buyerEmail,
      buyerName: o?.buyerName,
    };
  }

  function adminList() {
    const orderRows = [...orders.values()]
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .map(orderRow);
    const codeRows = [...codes.values()]
      .sort((a, b) => b.issuedAt - a.issuedAt)
      .map(codeRow);
    return { orders: orderRows, codes: codeRows };
  }

  function adminGetSettings() {
    return { ...settings };
  }

  function adminDecide(input) {
    const order = orders.get(String(input?.orderId ?? ''));
    if (!order) return { ok: false, error: 'not_found' };
    const decision = String(input?.decision ?? '');
    if (decision === 'approve') {
      if (order.status === 'approved') return { ok: true };
      order.status = 'approved';
      order.decidedAtMs = now();
      if (order.paidAtMs === null) order.paidAtMs = now();
      order.updatedAtMs = now();
      issueCode(order, false);
      return { ok: true };
    }
    if (decision === 'reject') {
      if (order.status === 'rejected') return { ok: true };
      if (order.status === 'paid' || order.status === 'approved') {
        return { ok: false, error: 'already_paid_use_revoke' };
      }
      if (order.status === 'refunded') return { ok: false, error: 'order_closed' };
      order.status = 'rejected';
      order.decidedAtMs = now();
      order.updatedAtMs = now();
      return { ok: true };
    }
    return { ok: false, error: 'invalid_decision' };
  }

  function adminReissue(input) {
    const order = orders.get(String(input?.orderId ?? ''));
    if (!order) return { ok: false, error: 'not_found' };
    if (order.status !== 'paid' && order.status !== 'approved') return { ok: false, error: 'order_not_paid' };
    if (!codeForOrder(order.id)) return { ok: false, error: 'no_code' };
    issueCode(order, true);
    order.updatedAtMs = now();
    return { ok: true };
  }

  function adminRevoke(input) {
    const code = codes.get(String(input?.codeId ?? ''));
    if (!code) return { ok: false, error: 'not_found' };
    code.status = 'revoked';
    return { ok: true };
  }

  function adminSaveSettings(input) {
    const s = input || {};
    const next = { ...settings };
    if (s.enabled !== undefined) next.enabled = Boolean(s.enabled);
    if (s.priceUsd !== undefined) {
      const price = Number(s.priceUsd);
      if (!Number.isFinite(price) || price < 1 || price > 100000) return { ok: false, error: 'invalid_price' };
      next.priceUsd = Math.round(price * 100) / 100;
    }
    if (s.skrillEmail !== undefined) {
      const v = String(s.skrillEmail).trim();
      if (v !== '' && !isValidEmail(v)) return { ok: false, error: 'invalid_email' };
      next.skrillEmail = v;
    }
    if (s.payoneerEmail !== undefined) {
      const v = String(s.payoneerEmail).trim();
      if (v !== '' && !isValidEmail(v)) return { ok: false, error: 'invalid_email' };
      next.payoneerEmail = v;
    }
    if (s.termsText !== undefined) {
      const v = String(s.termsText);
      if (v.length > 20000) return { ok: false, error: 'terms_too_long' };
      next.termsText = v;
    }
    if (s.watermarkEnabled !== undefined) next.watermarkEnabled = Boolean(s.watermarkEnabled);
    if (s.testMode !== undefined) next.testMode = Boolean(s.testMode);
    next.currency = 'USD';
    settings = next;
    return { ok: true };
  }

  function adminSetSecret(input) {
    const field = String(input?.field ?? '');
    const value = String(input?.value ?? '');
    if (field === 'skrill_secret_word' || field === 'skrill_test_secret_word') {
      const check = validateSecretWord(value);
      if (!check.ok) return { ok: false, error: check.error };
      if (field === 'skrill_secret_word') secrets.skrillSecretWord = value;
      else secrets.skrillTestSecretWord = value;
      return { ok: true };
    }
    if (field === 'skrill_test_email') {
      const v = value.trim();
      if (v !== '' && !isValidEmail(v)) return { ok: false, error: 'invalid_email' };
      secrets.skrillTestEmail = v;
      return { ok: true };
    }
    return { ok: false, error: 'invalid_field' };
  }

  function adminSecretStatus() {
    return {
      skrillSecretSet: secrets.skrillSecretWord !== '',
      testEmailSet: secrets.skrillTestEmail !== '',
      testSecretSet: secrets.skrillTestSecretWord !== '',
    };
  }

  /**
   * Build a properly signed mock Skrill callback (test-admin only)
   * and run it through skrillStatus. badSig signs with a wrong
   * secret; amountOverride changes the form amount (and mb_amount
   * unless mbAmountOverride is given) with a valid signature.
   */
  function mockSkrillCallback(input) {
    const order = orderByReference(input?.reference);
    if (!order) return { ok: false, result: 'ignored', error: 'unknown_reference' };
    const amount = input?.amountOverride !== undefined
      ? String(input.amountOverride)
      : formatAmount(order.amount);
    const fields = {
      payToEmail: order.testMode ? secrets.skrillTestEmail : settings.skrillEmail,
      payFromEmail: input?.payFromEmail !== undefined ? String(input.payFromEmail) : order.buyerEmail,
      merchantId: 'TEST-MERCHANT',
      customerId: 'TEST-CUSTOMER',
      transactionId: order.reference,
      mbAmount: input?.mbAmountOverride !== undefined ? String(input.mbAmountOverride) : amount,
      mbCurrency: input?.mbCurrencyOverride !== undefined ? String(input.mbCurrencyOverride) : 'USD',
      status: input?.status !== undefined ? String(input.status) : '2',
      amount,
      currency: 'USD',
      paymentType: 'TEST',
      failedReasonCode: '',
      mbTransactionId: `TEST-${randomUUID()}`,
    };
    const secret = input?.badSig
      ? 'wrongsec'
      : (order.testMode ? secrets.skrillTestSecretWord : secrets.skrillSecretWord);
    fields.md5sig = skrillMd5sig(fields, secret);
    const result = skrillStatus({ ...fields, ipHash: 'test-mock' });
    return { ...result, callback: fields };
  }

  return {
    publicSettings: async () => publicSettings(),
    createOrder: async (input) => createOrder(input),
    skrillStatus: async (fields) => skrillStatus(fields),
    submitClaim: async (input) => submitClaim(input),
    orderStatus: async (input) => orderStatus(input),
    validateCode: async (input) => validateCode(input),
    adminList: async () => adminList(),
    adminGetSettings: async () => adminGetSettings(),
    adminDecide: async (input) => adminDecide(input),
    adminReissue: async (input) => adminReissue(input),
    adminRevoke: async (input) => adminRevoke(input),
    adminSaveSettings: async (input) => adminSaveSettings(input),
    adminSetSecret: async (input) => adminSetSecret(input),
    adminSecretStatus: async () => adminSecretStatus(),
    // Test-only helpers (test-admin route + unit tests).
    reset,
    mockSkrillCallback,
    _internals: () => ({ settings, secrets, orders, codes, attempts }),
  };
}

/** Process-wide singleton (survives Next dev hot reloads). */
const globalStore = globalThis;
if (!globalStore.__cbeLicenseTestStore) {
  globalStore.__cbeLicenseTestStore = createTestStore();
}
export const testStore = globalStore.__cbeLicenseTestStore;
export const testBackend = testStore;

export function resetTestStore() {
  testStore.reset();
}

export function mockSkrillCallback(input) {
  return testStore.mockSkrillCallback(input);
}
