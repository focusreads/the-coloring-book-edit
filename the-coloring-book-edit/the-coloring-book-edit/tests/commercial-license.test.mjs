/**
 * Commercial License tests (2026-12-19): pure logic (core.mjs),
 * in-memory test-backend flows mirroring the license_* RPC rules,
 * Skrill signature handling per Paysafe Wallet Checkout docs
 * (signature over values exactly as posted; amount checked on the
 * form amount/currency because mb_* are wallet-currency values;
 * no mb_transaction_id in the current callback), PDF smoke, and
 * static guards on the SQL migration.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import {
  CODE_ALPHABET,
  attemptSubjectForCode,
  md5Hex,
  sha256Hex,
  effectiveSkrillEmail,
  formatAmount,
  formatCode,
  generateCodeString,
  generateSaltHex,
  hashCode,
  isValidEmail,
  isValidReference,
  isWellFormedCode,
  makeLicenseId,
  makeReference,
  methodAvailable,
  normalizeCode,
  parseAmountToCents,
  skrillMd5sig,
  validateSecretWord,
  verifyCodeHash,
  verifySkrill,
  verifySkrillSignature,
} from '../lib/license/core.mjs';
import { createTestStore } from '../lib/license/test-store.mjs';

const DAY = 24 * 60 * 60 * 1000;
const TEST_SECRET = 'test-secret-word';
const TEST_EMAIL = 'merchant-test@example.com';

function seededBytes(seed) {
  let s = seed;
  return (n) => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) {
      s = (s * 1103515245 + 12345) % 2147483648;
      out[i] = s % 256;
    }
    return out;
  };
}

function skrillFields(overrides = {}) {
  const fields = {
    payToEmail: TEST_EMAIL,
    payFromEmail: 'buyer@example.com',
    merchantId: 'TEST-MERCHANT',
    transactionId: 'CBE-LIC-20261219-ABC234',
    mbAmount: '50.00',
    mbCurrency: 'USD',
    status: '2',
    amount: '50.00',
    currency: 'USD',
    ...overrides,
  };
  fields.md5sig = skrillMd5sig(fields, TEST_SECRET);
  return fields;
}

async function paidSkrillOrder(store, email = 'buyer@example.com') {
  const created = await store.createOrder({ email, name: 'Test Buyer', method: 'skrill', ipHash: 'ip-a' });
  assert.equal(created.ok, true, created.error);
  const cb = store.mockSkrillCallback({ reference: created.reference });
  assert.equal(cb.ok, true, cb.error);
  assert.equal(cb.result, 'paid');
  const status = await store.orderStatus({ reference: created.reference, email, ipHash: 'ip-a' });
  assert.equal(status.ok, true);
  assert.ok(status.code, 'code revealed inside the 30-day window');
  return { reference: created.reference, code: status.code, licenseId: status.licenseId };
}

/* ---------------- core: pure-JS hashes vs node:crypto ---------------- */

test('pure-JS sha256/md5 match node:crypto on varied inputs', () => {
  const inputs = [
    '',
    'abc',
    'test-secret-word',
    'CBE-LIC-20261219-ABC234',
    'বাংলা টেক্সট 🎨 unicode',
    'x'.repeat(55),
    'x'.repeat(56),
    'x'.repeat(64),
    'x'.repeat(65),
    'y'.repeat(1000),
  ];
  const rand = seededBytes(99);
  for (let i = 0; i < 100; i += 1) {
    const len = rand(1)[0] % 200;
    inputs.push(Buffer.from(rand(len)).toString('latin1'));
  }
  for (const input of inputs) {
    assert.equal(sha256Hex(input), createHash('sha256').update(input, 'utf8').digest('hex'), `sha256 len=${input.length}`);
    assert.equal(md5Hex(input), createHash('md5').update(input, 'utf8').digest('hex'), `md5 len=${input.length}`);
  }
});

/* ---------------- core: Skrill signature ---------------- */

test('skrill md5sig matches an independent Paysafe-formula computation', () => {
  const fields = skrillFields();
  const inner = createHash('md5').update(TEST_SECRET).digest('hex').toUpperCase();
  const expected = createHash('md5')
    .update(`TEST-MERCHANT${fields.transactionId}${inner}50.00USD2`)
    .digest('hex')
    .toUpperCase();
  assert.equal(fields.md5sig, expected);
  assert.equal(verifySkrillSignature(fields, TEST_SECRET), true);
});

test('skrill signature rejects tampered mb_amount and wrong secret', () => {
  const fields = skrillFields();
  assert.equal(verifySkrillSignature({ ...fields, mbAmount: '5.00' }, TEST_SECRET), false);
  assert.equal(verifySkrillSignature(fields, 'wrongsec'), false);
  assert.equal(verifySkrillSignature({ ...fields, md5sig: '' }, TEST_SECRET), false);
});

test('verifySkrill accepts EUR wallet values when form amount/currency are correct USD', () => {
  // mb_amount/mb_currency are merchant-wallet values; the signature
  // covers them as posted, the amount check uses amount/currency.
  const fields = skrillFields({ mbAmount: '46.10', mbCurrency: 'EUR' });
  const res = verifySkrill(fields, {
    secretWord: TEST_SECRET,
    expectedPayToEmail: TEST_EMAIL,
    orderAmount: 50,
    orderCurrency: 'USD',
  });
  assert.equal(res.ok, true, res.error);
});

test('verifySkrill rejects form-amount tamper even with a signature over mb values', () => {
  // Signature does not cover the form amount, so the amount check
  // is what catches this tamper.
  const fields = skrillFields({ amount: '5.00' });
  const res = verifySkrill(fields, {
    secretWord: TEST_SECRET,
    expectedPayToEmail: TEST_EMAIL,
    orderAmount: 50,
    orderCurrency: 'USD',
  });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'amount_mismatch');
});

test('verifySkrill rejects amount tamper signed with the wrong secret', () => {
  const fields = skrillFields({ amount: '5.00', mbAmount: '5.00' });
  fields.md5sig = skrillMd5sig(fields, 'wrongsec');
  const res = verifySkrill(fields, {
    secretWord: TEST_SECRET,
    expectedPayToEmail: TEST_EMAIL,
    orderAmount: 50,
    orderCurrency: 'USD',
  });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'bad_signature');
});

test('verifySkrill checks pay_to_email, pay_from_email presence, and currency', () => {
  const opts = { secretWord: TEST_SECRET, expectedPayToEmail: TEST_EMAIL, orderAmount: 50, orderCurrency: 'USD' };
  assert.equal(verifySkrill(skrillFields({ payToEmail: 'other@example.com' }), opts).error, 'pay_to_mismatch');
  assert.equal(verifySkrill(skrillFields({ payFromEmail: '' }), opts).error, 'missing_pay_from_email');
  assert.equal(verifySkrill(skrillFields({ currency: 'EUR' }), opts).error, 'currency_mismatch');
  assert.equal(verifySkrill(skrillFields(), { ...opts, secretWord: '' }).error, 'skrill_not_configured');
});

/* ---------------- core: codes, references, email, secrets ---------------- */

test('code generation, formatting, normalization, and hash roundtrip', () => {
  const code = generateCodeString(seededBytes(42));
  assert.equal(code.length, 12);
  for (const ch of code) assert.ok(CODE_ALPHABET.includes(ch), `char ${ch}`);
  assert.equal(generateCodeString(seededBytes(42)), code, 'seeded generator is deterministic');
  assert.match(formatCode(code), /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(normalizeCode(` ${formatCode(code).toLowerCase()} `), code);
  assert.equal(isWellFormedCode(formatCode(code)), true);
  assert.equal(isWellFormedCode('ABCD-EFGH-IJK1'), false, '1 is outside the alphabet');
  assert.equal(isWellFormedCode('SHORT'), false);

  const salt = generateSaltHex(seededBytes(7));
  assert.match(salt, /^[0-9a-f]{32}$/);
  const hash = hashCode(salt, code);
  const manual = createHash('sha256').update(salt + code, 'utf8').digest('hex');
  assert.equal(hash, manual, 'hash is sha256(utf8(saltHex || normalizedCode))');
  assert.equal(verifyCodeHash(salt, formatCode(code), hash), true);
  assert.equal(verifyCodeHash(salt, 'AAAA-AAAA-AAAA', hash), false);
  assert.equal(attemptSubjectForCode(code), attemptSubjectForCode(formatCode(code)));
});

test('reference and license id formats', () => {
  const ref = makeReference(new Date('2026-12-19T10:00:00Z'), seededBytes(3));
  assert.match(ref, /^CBE-LIC-20261219-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  assert.equal(isValidReference(ref), true);
  assert.equal(isValidReference(ref.toLowerCase()), true);
  assert.equal(isValidReference('CBE-LIC-20261219-ABC12'), false);
  assert.equal(isValidReference('NOPE'), false);
  assert.match(makeLicenseId(new Date('2026-12-19T10:00:00Z'), seededBytes(3)), /^CBE-2026-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
});

test('email validation and amount parsing', () => {
  assert.equal(isValidEmail('buyer@example.com'), true);
  assert.equal(isValidEmail(' buyer@example.com '), true);
  assert.equal(isValidEmail('buyer@example'), false);
  assert.equal(isValidEmail('buyer example.com'), false);
  assert.equal(isValidEmail(''), false);
  assert.equal(isValidEmail('a@b.co'), true);
  assert.equal(isValidEmail(`${'x'.repeat(201)}@example.com`), false);
  assert.equal(parseAmountToCents('50.00'), 5000);
  assert.equal(parseAmountToCents('50'), 5000);
  assert.equal(parseAmountToCents('50.5'), 5050);
  assert.equal(parseAmountToCents('50.555'), null);
  assert.equal(parseAmountToCents('-5'), null);
  assert.equal(parseAmountToCents('abc'), null);
  assert.equal(formatAmount(50), '50.00');
});

test('secret word rule: lowercase, max 10 chars, no special characters', () => {
  assert.equal(validateSecretWord('').ok, true, 'empty clears');
  assert.equal(validateSecretWord('testsecret').ok, true);
  assert.equal(validateSecretWord('abc123').ok, true);
  assert.equal(validateSecretWord('TestSecret').ok, false);
  assert.equal(validateSecretWord('test-secret-word').ok, false, 'hyphens + length rejected');
  assert.equal(validateSecretWord('toolongsecret').ok, false);
  assert.equal(validateSecretWord('has space').ok, false);
});

test('effective skrill email and method availability follow test mode', () => {
  const secrets = { skrillTestEmail: 'test@example.com' };
  assert.equal(effectiveSkrillEmail({ skrillEmail: 'live@example.com', testMode: false }, secrets), 'live@example.com');
  assert.equal(effectiveSkrillEmail({ skrillEmail: 'live@example.com', testMode: true }, secrets), 'test@example.com');
  assert.equal(methodAvailable('skrill', { skrillEmail: '', testMode: false }, secrets), false);
  assert.equal(methodAvailable('skrill', { skrillEmail: '', testMode: true }, secrets), true);
  assert.equal(methodAvailable('payoneer', { payoneerEmail: '' }, secrets), false);
  assert.equal(methodAvailable('payoneer', { payoneerEmail: 'p@example.com' }, secrets), true);
  assert.equal(methodAvailable('card', { payoneerEmail: 'p@example.com' }, secrets), false);
});

/* ---------------- test store: Skrill flow ---------------- */

test('skrill order -> signed callback -> code issued -> validate ok', async () => {
  const store = createTestStore();
  const { code, licenseId } = await paidSkrillOrder(store);
  const v = await store.validateCode({ code, ipHash: 'ip-b' });
  assert.equal(v.valid, true, v.error);
  assert.equal(v.licenseId, licenseId);
  assert.equal(v.buyerEmail, 'buyer@example.com');
  const v2 = await store.validateCode({ code: code.toLowerCase().replace(/-/g, ' '), ipHash: 'ip-b' });
  assert.equal(v2.valid, true, 'normalization accepts lowercase/spaces');
  const { orders, codes } = await store.adminList();
  assert.equal(orders[0].status, 'paid');
  assert.equal(orders[0].skrillPayFromEmail, 'buyer@example.com');
  assert.match(orders[0].note, /mb_amount=50\.00 mb_currency=USD/);
  assert.equal(codes[0].validationCount, 2);
  assert.ok(!('salt' in codes[0]) && !('hash' in codes[0]), 'admin list never exposes salt/hash');
});

test('EUR wallet callback with correct USD form amount pays the order', async () => {
  const store = createTestStore();
  const created = await store.createOrder({ email: 'eur@example.com', name: '', method: 'skrill', ipHash: 'ip-a' });
  const cb = store.mockSkrillCallback({
    reference: created.reference,
    mbAmountOverride: '46.10',
    mbCurrencyOverride: 'EUR',
  });
  assert.equal(cb.result, 'paid', cb.error);
  const { orders } = await store.adminList();
  assert.match(orders[0].note, /mb_amount=46\.10 mb_currency=EUR/);
});

test('bad signature is rejected and the order stays pending with no code', async () => {
  const store = createTestStore();
  const created = await store.createOrder({ email: 'bad@example.com', name: '', method: 'skrill', ipHash: 'ip-a' });
  const cb = store.mockSkrillCallback({ reference: created.reference, badSig: true });
  assert.equal(cb.ok, false);
  assert.equal(cb.error, 'bad_signature');
  const status = await store.orderStatus({ reference: created.reference, email: 'bad@example.com', ipHash: 'ip-a' });
  assert.equal(status.status, 'pending');
  assert.equal(status.code, undefined);
});

test('amount mismatch is rejected even with a valid signature', async () => {
  const store = createTestStore();
  const created = await store.createOrder({ email: 'amt@example.com', name: '', method: 'skrill', ipHash: 'ip-a' });
  const cb = store.mockSkrillCallback({ reference: created.reference, amountOverride: '49.00' });
  assert.equal(cb.ok, false);
  assert.equal(cb.error, 'amount_mismatch');
  const { orders } = await store.adminList();
  assert.equal(orders[0].status, 'pending');
});

test('duplicate paid callback is idempotent and does not re-issue', async () => {
  const store = createTestStore();
  const { reference, code, licenseId } = await paidSkrillOrder(store);
  const dup = store.mockSkrillCallback({ reference });
  assert.equal(dup.ok, true);
  assert.equal(dup.result, 'duplicate');
  const status = await store.orderStatus({ reference, email: 'buyer@example.com', ipHash: 'ip-a' });
  assert.equal(status.code, code);
  assert.equal(status.licenseId, licenseId);
  const { codes } = await store.adminList();
  assert.equal(codes.length, 1);
});

test('pending (0) does not fulfill; cancelled (-1) rejects; chargeback (-3) revokes', async () => {
  const store = createTestStore();
  const created = await store.createOrder({ email: 'flow@example.com', name: '', method: 'skrill', ipHash: 'ip-a' });
  const pending = store.mockSkrillCallback({ reference: created.reference, status: '0' });
  assert.equal(pending.result, 'pending');
  let status = await store.orderStatus({ reference: created.reference, email: 'flow@example.com', ipHash: 'ip-a' });
  assert.equal(status.status, 'pending');
  assert.equal(status.code, undefined);

  const paid = store.mockSkrillCallback({ reference: created.reference, status: '2' });
  assert.equal(paid.result, 'paid');
  status = await store.orderStatus({ reference: created.reference, email: 'flow@example.com', ipHash: 'ip-a' });
  const code = status.code;
  assert.ok(code);

  const cb = store.mockSkrillCallback({ reference: created.reference, status: '-3' });
  assert.equal(cb.result, 'refunded');
  const v = await store.validateCode({ code, ipHash: 'ip-a' });
  assert.equal(v.valid, false);
  assert.equal(v.error, 'revoked');

  const created2 = await store.createOrder({ email: 'flow2@example.com', name: '', method: 'skrill', ipHash: 'ip-a' });
  const cancelled = store.mockSkrillCallback({ reference: created2.reference, status: '-1' });
  assert.equal(cancelled.result, 'rejected');
  const status2 = await store.orderStatus({ reference: created2.reference, email: 'flow2@example.com', ipHash: 'ip-a' });
  assert.equal(status2.status, 'rejected');
});

test('callback for unknown reference or wrong method is ignored', async () => {
  const store = createTestStore();
  const unknown = store.mockSkrillCallback({ reference: 'CBE-LIC-20261219-ZZZ999' });
  assert.equal(unknown.ok, false);
  assert.equal(unknown.error, 'unknown_reference');
  const created = await store.createOrder({ email: 'pay@example.com', name: '', method: 'payoneer', ipHash: 'ip-a' });
  const wrong = store.mockSkrillCallback({ reference: created.reference });
  assert.equal(wrong.error, 'wrong_method');
});

/* ---------------- test store: Payoneer + admin ---------------- */

test('payoneer order -> claim -> admin approve -> code validates', async () => {
  const store = createTestStore();
  const created = await store.createOrder({ email: 'payo@example.com', name: 'Payo Buyer', method: 'payoneer', ipHash: 'ip-a' });
  assert.equal(created.ok, true);
  const claim = await store.submitClaim({
    reference: created.reference, email: 'PAYO@example.com', txnId: 'PAYONEER-TXN-123', ipHash: 'ip-a',
  });
  assert.equal(claim.ok, true, claim.error);
  let status = await store.orderStatus({ reference: created.reference, email: 'payo@example.com', ipHash: 'ip-a' });
  assert.equal(status.status, 'claim_submitted');
  assert.equal(status.code, undefined);

  const { orders } = await store.adminList();
  const decided = await store.adminDecide({ orderId: orders[0].id, decision: 'approve' });
  assert.equal(decided.ok, true);
  status = await store.orderStatus({ reference: created.reference, email: 'payo@example.com', ipHash: 'ip-a' });
  assert.equal(status.status, 'approved');
  assert.ok(status.code);
  const v = await store.validateCode({ code: status.code, ipHash: 'ip-a' });
  assert.equal(v.valid, true);
  assert.equal(v.buyerName, 'Payo Buyer');
});

test('payoneer reject path: no code, claim guards enforced', async () => {
  const store = createTestStore();
  const created = await store.createOrder({ email: 'rej@example.com', name: '', method: 'payoneer', ipHash: 'ip-a' });
  assert.equal(
    (await store.submitClaim({ reference: created.reference, email: 'other@example.com', txnId: 'TXN12345', ipHash: 'ip-a' })).error,
    'not_found',
  );
  assert.equal(
    (await store.submitClaim({ reference: created.reference, email: 'rej@example.com', txnId: 'x', ipHash: 'ip-a' })).error,
    'invalid_txn',
  );
  const skrillOrder = await store.createOrder({ email: 'rej2@example.com', name: '', method: 'skrill', ipHash: 'ip-a' });
  assert.equal(
    (await store.submitClaim({ reference: skrillOrder.reference, email: 'rej2@example.com', txnId: 'TXN12345', ipHash: 'ip-a' })).error,
    'wrong_method',
  );
  await store.submitClaim({ reference: created.reference, email: 'rej@example.com', txnId: 'TXN12345', ipHash: 'ip-a' });
  const { orders } = await store.adminList();
  const target = orders.find((o) => o.reference === created.reference);
  assert.equal((await store.adminDecide({ orderId: target.id, decision: 'reject' })).ok, true);
  const status = await store.orderStatus({ reference: created.reference, email: 'rej@example.com', ipHash: 'ip-a' });
  assert.equal(status.status, 'rejected');
  assert.equal(status.code, undefined);
  assert.equal(
    (await store.submitClaim({ reference: created.reference, email: 'rej@example.com', txnId: 'TXN99999', ipHash: 'ip-a' })).error,
    'order_closed',
  );
});

test('reissue invalidates the old code and keeps the license id', async () => {
  const store = createTestStore();
  const { reference, code: oldCode, licenseId } = await paidSkrillOrder(store);
  const { orders } = await store.adminList();
  assert.equal((await store.adminReissue({ orderId: orders[0].id })).ok, true);
  const status = await store.orderStatus({ reference, email: 'buyer@example.com', ipHash: 'ip-a' });
  assert.ok(status.code);
  assert.notEqual(status.code, oldCode);
  assert.equal(status.licenseId, licenseId);
  assert.equal((await store.validateCode({ code: oldCode, ipHash: 'ip-a' })).valid, false);
  assert.equal((await store.validateCode({ code: status.code, ipHash: 'ip-a' })).valid, true);
});

test('revoke blocks validation; reject on a paid order is refused', async () => {
  const store = createTestStore();
  const { code } = await paidSkrillOrder(store);
  const { orders, codes } = await store.adminList();
  assert.equal(
    (await store.adminDecide({ orderId: orders[0].id, decision: 'reject' })).error,
    'already_paid_use_revoke',
  );
  assert.equal((await store.adminRevoke({ codeId: codes[0].id })).ok, true);
  const v = await store.validateCode({ code, ipHash: 'ip-a' });
  assert.equal(v.valid, false);
  assert.equal(v.error, 'revoked');
});

test('code reveal window closes after 30 days but the code still validates', async () => {
  let clock = Date.parse('2026-12-19T00:00:00Z');
  const store = createTestStore({ now: () => clock });
  const { reference, code } = await paidSkrillOrder(store);
  clock += 31 * DAY;
  const status = await store.orderStatus({ reference, email: 'buyer@example.com', ipHash: 'ip-a' });
  assert.equal(status.code, undefined, 'plain code no longer revealed');
  assert.ok(status.licenseId, 'license id still shown');
  assert.equal((await store.validateCode({ code, ipHash: 'ip-a' })).valid, true);
});

/* ---------------- test store: settings, secrets, caps ---------------- */

test('disabled settings block orders and hide public settings', async () => {
  const store = createTestStore();
  assert.equal((await store.adminSaveSettings({ enabled: false })).ok, true);
  assert.deepEqual(await store.publicSettings(), { enabled: false });
  const created = await store.createOrder({ email: 'off@example.com', name: '', method: 'skrill', ipHash: 'ip-a' });
  assert.equal(created.ok, false);
  assert.equal(created.error, 'license_disabled');
});

test('empty receiving emails make methods unavailable', async () => {
  const store = createTestStore();
  await store.adminSaveSettings({ payoneerEmail: '' });
  assert.equal(
    (await store.createOrder({ email: 'm@example.com', name: '', method: 'payoneer', ipHash: 'ip-a' })).error,
    'method_unavailable',
  );
  // Test mode reads the Skrill test email from secrets.
  await store.adminSetSecret({ field: 'skrill_test_email', value: '' });
  assert.equal(
    (await store.createOrder({ email: 'm@example.com', name: '', method: 'skrill', ipHash: 'ip-a' })).error,
    'method_unavailable',
  );
  const pub = await store.publicSettings();
  assert.equal(pub.skrillEmail, '');
  assert.equal(pub.payoneerEmail, '');
});

test('order input validation: email, name length, method', async () => {
  const store = createTestStore();
  assert.equal((await store.createOrder({ email: 'nope', name: '', method: 'skrill', ipHash: 'ip' })).error, 'invalid_email');
  assert.equal(
    (await store.createOrder({ email: 'ok@example.com', name: 'x'.repeat(121), method: 'skrill', ipHash: 'ip' })).error,
    'invalid_name',
  );
  assert.equal((await store.createOrder({ email: 'ok@example.com', name: '', method: 'card', ipHash: 'ip' })).error, 'invalid_method');
});

test('secret management: status booleans only, format enforced, never exposed', async () => {
  const store = createTestStore();
  assert.deepEqual(await store.adminSecretStatus(), {
    skrillSecretSet: true, testEmailSet: true, testSecretSet: true,
  });
  assert.equal((await store.adminSetSecret({ field: 'skrill_secret_word', value: 'NewSecret1' })).ok, false);
  assert.match(
    (await store.adminSetSecret({ field: 'skrill_secret_word', value: 'has-dash' })).error,
    /secret_word_invalid/,
  );
  assert.equal((await store.adminSetSecret({ field: 'skrill_secret_word', value: 'newsecret1' })).ok, true);
  assert.equal((await store.adminSetSecret({ field: 'skrill_test_email', value: 'not-an-email' })).error, 'invalid_email');
  assert.equal((await store.adminSetSecret({ field: 'bogus', value: 'x' })).error, 'invalid_field');
  const exposed = JSON.stringify([await store.publicSettings(), await store.adminList(), await store.adminGetSettings()]);
  assert.ok(!exposed.includes('newsecret1'), 'secret value never appears in settings/list payloads');
  assert.ok(!exposed.includes(TEST_SECRET), 'seeded test secret never appears either');
  await store.adminSetSecret({ field: 'skrill_secret_word', value: '' });
  assert.equal((await store.adminSecretStatus()).skrillSecretSet, false, 'empty value clears');
});

test('settings validation: price floor and email format', async () => {
  const store = createTestStore();
  assert.equal((await store.adminSaveSettings({ priceUsd: 0 })).error, 'invalid_price');
  assert.equal((await store.adminSaveSettings({ priceUsd: 25.5 })).ok, true);
  assert.equal((await store.publicSettings()).priceUsd, 25.5);
  assert.equal((await store.adminSaveSettings({ skrillEmail: 'bad' })).error, 'invalid_email');
});

test('rate caps: 5 orders/email/24h, 30 validations/ip/hour, 100/code/day', async () => {
  const store = createTestStore();
  for (let i = 0; i < 5; i += 1) {
    const r = await store.createOrder({ email: 'cap@example.com', name: '', method: 'skrill', ipHash: `ip-${i}` });
    assert.equal(r.ok, true, `order ${i + 1}`);
  }
  const sixth = await store.createOrder({ email: 'cap@example.com', name: '', method: 'skrill', ipHash: 'ip-9' });
  assert.equal(sixth.error, 'rate_limited');

  let last;
  for (let i = 0; i < 31; i += 1) {
    last = await store.validateCode({ code: 'AAAA-AAAA-AAAA', ipHash: 'ip-spam' });
  }
  assert.equal(last.error, 'rate_limited', '31st validation from one ip in an hour is capped');

  const { code } = await paidSkrillOrder(store, 'codecap@example.com');
  let capped;
  for (let i = 0; i < 101; i += 1) {
    capped = await store.validateCode({ code, ipHash: `ip-code-${i}` });
  }
  assert.equal(capped.error, 'rate_limited', '101st validation of one code in a day is capped');
});

test('order status hides existence on email mismatch', async () => {
  const store = createTestStore();
  const { reference } = await paidSkrillOrder(store);
  const wrong = await store.orderStatus({ reference, email: 'someone-else@example.com', ipHash: 'ip-a' });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.error, 'not_found');
  assert.equal(wrong.code, undefined);
});

/* ---------------- PDF smoke + static guards ---------------- */

test('PDF smoke: certificate and licensed pack build valid PDFs', async (t) => {
  const pdfPath = new URL('../lib/license/pdf.ts', import.meta.url);
  if (!existsSync(pdfPath)) {
    t.skip('lib/license/pdf.ts not present yet');
    return;
  }
  let pdf;
  try {
    pdf = await import('../lib/license/pdf.ts');
  } catch (err) {
    t.skip(`pdf.ts not importable under node --test: ${err.message}`);
    return;
  }
  const cert = await pdf.buildCertificate({
    buyerName: 'Test Buyer',
    buyerEmail: 'buyer@example.com',
    licenseId: 'CBE-2026-ABC234',
    issuedAtISO: '2026-12-19T00:00:00Z',
    siteName: 'The Coloring Book Edit',
    termsSummary: 'Use our designs in products you sell.',
  });
  assert.equal(Buffer.from(cert.slice(0, 4)).toString(), '%PDF');
  const { PDFDocument } = await import('pdf-lib');
  const certDoc = await PDFDocument.load(cert);
  assert.equal(certDoc.getPageCount(), 1);

  const designs = ['capybara-pond', 'cat-yarn', 'christmas-tree'].map((slug) => ({
    title: slug,
    svg: readFileSync(new URL(`../supabase/game-seed/${slug}.svg`, import.meta.url), 'utf8'),
  }));
  const pack = await pdf.buildLicensedPack({ designs, licenseId: 'CBE-2026-ABC234', buyerName: 'Test Buyer' });
  assert.equal(Buffer.from(pack.slice(0, 4)).toString(), '%PDF');
  const packDoc = await PDFDocument.load(pack);
  assert.equal(packDoc.getPageCount(), designs.length + 1, 'cover + one page per design');
});

test('SQL migration carries the contract security points', () => {
  const sql = readFileSync(new URL('../supabase/commercial-license-2026-12-19.sql', import.meta.url), 'utf8');
  for (const table of ['license_settings', 'license_secrets', 'license_orders', 'license_codes', 'license_attempts']) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table}`), table);
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`), `${table} RLS`);
  }
  assert.match(sql, /skrill_pay_from_email/, 'pay_from_email stored on the order');
  assert.match(sql, /digest\(convert_to\(p_salt \|\| p_norm, 'UTF8'\), 'sha256'\)/, 'code hash formula');
  assert.match(sql, /upper\(md5\(v_secret\)\)/, 'skrill signature inner md5');
  assert.match(sql, /\^\[a-z0-9\]\{1,10\}\$/, 'secret word format rule');
  assert.match(sql, /revoke execute on function public\.license_issue_code\(uuid, boolean\) from public, anon, authenticated/);
  assert.match(sql, /revoke all on public\.license_secrets from authenticated/);
  assert.ok(!/create policy[^;]*on public\.license_secrets/.test(sql), 'no policy exposes license_secrets');
  assert.ok(!/grant[^;]*on public\.license_(orders|codes|attempts)[^;]*to anon/.test(sql), 'no anon table grants');
  const skrillFn = sql.slice(sql.indexOf('create or replace function public.license_skrill_status'));
  assert.ok(!skrillFn.slice(0, skrillFn.indexOf('returns jsonb')).includes('mb_transaction_id'),
    'skrill RPC takes no mb_transaction_id parameter');
  assert.match(sql, /insert into public\.license_settings[\s\S]*?\(1, false, 50, 'USD', '', ''/, 'production seed is disabled with empty emails');
});

test('.env.example documents LICENSE_TEST_MODE as local/test only', () => {
  const env = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  assert.match(env, /LICENSE_TEST_MODE/);
  assert.match(env, /never\s+#?\s*set in production/i);
});
