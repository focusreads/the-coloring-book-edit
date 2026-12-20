'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabase, supabaseConfigured } from '@/lib/supabase';
import { SearchBar, useConfirm } from '@/components/admin-ui';

/**
 * Admin → Commercial License (2026-12-19). Owner control over the
 * license feature: on/off, price, Skrill/Payoneer merchant emails,
 * terms text, watermark and test-mode switches, write-only Skrill
 * secret words, plus order approval (Payoneer claims), code
 * reissue and revocation.
 *
 * Adapter: with Supabase configured the panel talks to the database
 * directly under the admin session (license_settings read/update,
 * license_orders/license_codes reads, license_admin_* RPCs for
 * decisions and secrets). Without Supabase it uses the test-mode
 * API (POST /api/license/test-admin), which only exists while the
 * server runs with LICENSE_TEST_MODE=1.
 *
 * Settings saves are always verified by re-reading the stored row
 * and showing the values that came back — never just the typed ones.
 */

interface AdminSettings {
  enabled: boolean;
  priceUsd: number;
  currency: string;
  skrillEmail: string;
  payoneerEmail: string;
  termsText: string;
  watermarkEnabled: boolean;
  testMode: boolean;
}

interface OrderRow {
  id: string;
  reference: string;
  buyerEmail: string;
  buyerName: string;
  method: string;
  amount: number;
  currency: string;
  status: string;
  skrillTxnId: string;
  payoneerTxnId: string;
  createdAt: string;
}

interface CodeRow {
  id: string;
  orderId: string;
  licenseId: string;
  status: string;
  issuedAt: string;
  validationCount: number;
}

interface SecretStatus {
  skrillSecretSet: boolean;
  testEmailSet: boolean;
  testSecretSet: boolean;
}

interface LicenseAdminData {
  settings: AdminSettings;
  orders: OrderRow[];
  codes: CodeRow[];
  secrets: SecretStatus;
}

type SecretField = 'skrill_secret_word' | 'skrill_test_email' | 'skrill_test_secret_word';

const pick = (o: Record<string, unknown> | null | undefined, ...keys: string[]): unknown => {
  if (!o) return undefined;
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const num = (v: unknown, fallback = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };
const bool = (v: unknown) => v === true || v === 'true' || v === 1;

function mapSettings(o: Record<string, unknown> | null | undefined): AdminSettings {
  return {
    enabled: bool(pick(o, 'enabled')),
    priceUsd: num(pick(o, 'priceUsd', 'price_usd', 'price'), 50),
    currency: str(pick(o, 'currency')) || 'USD',
    skrillEmail: str(pick(o, 'skrillEmail', 'skrill_email')),
    payoneerEmail: str(pick(o, 'payoneerEmail', 'payoneer_email')),
    termsText: str(pick(o, 'termsText', 'terms_text')),
    watermarkEnabled: pick(o, 'watermarkEnabled', 'watermark_enabled') === undefined
      ? true : bool(pick(o, 'watermarkEnabled', 'watermark_enabled')),
    testMode: bool(pick(o, 'testMode', 'test_mode')),
  };
}

function mapOrder(o: Record<string, unknown>): OrderRow {
  return {
    id: str(pick(o, 'id')),
    reference: str(pick(o, 'reference')),
    buyerEmail: str(pick(o, 'buyerEmail', 'buyer_email')),
    buyerName: str(pick(o, 'buyerName', 'buyer_name')),
    method: str(pick(o, 'method')),
    amount: num(pick(o, 'amount')),
    currency: str(pick(o, 'currency')) || 'USD',
    status: str(pick(o, 'status')),
    skrillTxnId: str(pick(o, 'skrillTxnId', 'skrill_txn_id')),
    payoneerTxnId: str(pick(o, 'payoneerTxnId', 'payoneer_txn_id')),
    createdAt: str(pick(o, 'createdAt', 'created_at')),
  };
}

function mapCode(o: Record<string, unknown>): CodeRow {
  return {
    id: str(pick(o, 'id')),
    orderId: str(pick(o, 'orderId', 'order_id')),
    licenseId: str(pick(o, 'licenseId', 'license_id')),
    status: str(pick(o, 'status')),
    issuedAt: str(pick(o, 'issuedAt', 'issued_at')),
    validationCount: num(pick(o, 'validationCount', 'validation_count')),
  };
}

function mapSecrets(o: Record<string, unknown> | null | undefined): SecretStatus {
  return {
    skrillSecretSet: bool(pick(o, 'skrillSecretSet', 'skrill_secret_set')),
    testEmailSet: bool(pick(o, 'testEmailSet', 'test_email_set')),
    testSecretSet: bool(pick(o, 'testSecretSet', 'test_secret_set')),
  };
}

/* ---------------- adapters ---------------- */

interface LicenseAdapter {
  load(): Promise<LicenseAdminData>;
  saveSettings(s: AdminSettings): Promise<void>;
  decide(orderId: string, decision: 'approve' | 'reject'): Promise<void>;
  reissue(orderId: string): Promise<void>;
  revoke(codeId: string): Promise<void>;
  setSecret(field: SecretField, value: string): Promise<void>;
}

function rpcError(data: unknown, error: { message: string } | null): string | null {
  if (error) return error.message;
  const d = data as { ok?: boolean; error?: string } | null;
  if (d && d.ok === false) return d.error || 'The request was refused.';
  return null;
}

const supabaseAdapter: LicenseAdapter = {
  async load() {
    const sb = getSupabase();
    if (!sb) throw new Error('Supabase is not configured.');
    const [sRes, oRes, cRes, secRes] = await Promise.all([
      sb.from('license_settings').select('*').eq('id', 1).maybeSingle(),
      sb.from('license_orders').select('*').order('created_at', { ascending: false }).limit(200),
      sb.from('license_codes').select('*').order('issued_at', { ascending: false }).limit(200),
      sb.rpc('license_admin_secret_status'),
    ]);
    const firstError = sRes.error || oRes.error || cRes.error || secRes.error;
    if (firstError) {
      throw new Error(
        /license_(settings|orders|codes)/.test(firstError.message) || firstError.code === '42P01'
          ? 'The Commercial License database tables were not found yet. Run supabase/commercial-license-2026-12-19.sql in the Supabase SQL Editor, then reload this panel.'
          : firstError.message,
      );
    }
    return {
      settings: mapSettings((sRes.data || {}) as Record<string, unknown>),
      orders: ((oRes.data || []) as Record<string, unknown>[]).map(mapOrder),
      codes: ((cRes.data || []) as Record<string, unknown>[]).map(mapCode),
      secrets: mapSecrets((secRes.data || {}) as Record<string, unknown>),
    };
  },
  async saveSettings(s) {
    const sb = getSupabase();
    if (!sb) throw new Error('Supabase is not configured.');
    const row = {
      enabled: s.enabled,
      price_usd: s.priceUsd,
      currency: s.currency || 'USD',
      skrill_email: s.skrillEmail,
      payoneer_email: s.payoneerEmail,
      terms_text: s.termsText,
      watermark_enabled: s.watermarkEnabled,
      test_mode: s.testMode,
      updated_at: new Date().toISOString(),
    };
    const upd = await sb.from('license_settings').update(row).eq('id', 1).select('id');
    if (upd.error) throw new Error(upd.error.message);
    if (!upd.data?.length) {
      const ins = await sb.from('license_settings').insert({ id: 1, ...row });
      if (ins.error) throw new Error(ins.error.message);
    }
  },
  async decide(orderId, decision) {
    const sb = getSupabase(); if (!sb) throw new Error('Supabase is not configured.');
    const { data, error } = await sb.rpc('license_admin_decide', { p_order_id: orderId, p_decision: decision });
    const msg = rpcError(data, error); if (msg) throw new Error(msg);
  },
  async reissue(orderId) {
    const sb = getSupabase(); if (!sb) throw new Error('Supabase is not configured.');
    const { data, error } = await sb.rpc('license_admin_reissue', { p_order_id: orderId });
    const msg = rpcError(data, error); if (msg) throw new Error(msg);
  },
  async revoke(codeId) {
    const sb = getSupabase(); if (!sb) throw new Error('Supabase is not configured.');
    const { data, error } = await sb.rpc('license_admin_revoke', { p_code_id: codeId });
    const msg = rpcError(data, error); if (msg) throw new Error(msg);
  },
  async setSecret(field, value) {
    const sb = getSupabase(); if (!sb) throw new Error('Supabase is not configured.');
    const { data, error } = await sb.rpc('license_admin_set_secret', { p_field: field, p_value: value });
    const msg = rpcError(data, error); if (msg) throw new Error(msg);
  },
};

async function testAdmin(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch('/api/license/test-admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.status === 404) {
    throw new Error('License test admin is not available: the server is not running in license test mode, and Supabase is not configured. Connect Supabase to manage the live license settings.');
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || data.ok === false) throw new Error(str(data.error) || 'The test admin request failed.');
  return data;
}

function settingsPayload(s: AdminSettings): Record<string, unknown> {
  return {
    enabled: s.enabled,
    priceUsd: s.priceUsd, price_usd: s.priceUsd,
    currency: s.currency,
    skrillEmail: s.skrillEmail, skrill_email: s.skrillEmail,
    payoneerEmail: s.payoneerEmail, payoneer_email: s.payoneerEmail,
    termsText: s.termsText, terms_text: s.termsText,
    watermarkEnabled: s.watermarkEnabled, watermark_enabled: s.watermarkEnabled,
    testMode: s.testMode, test_mode: s.testMode,
  };
}

const testAdapter: LicenseAdapter = {
  async load() {
    const list = await testAdmin({ action: 'list' });
    let settingsRaw = (list.settings || (list.data as Record<string, unknown> | undefined)?.settings) as Record<string, unknown> | undefined;
    if (!settingsRaw) {
      const res = await fetch('/api/license/settings');
      settingsRaw = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    }
    let secretsRaw = (list.secretStatus || list.secrets) as Record<string, unknown> | undefined;
    if (!secretsRaw) {
      const sec = await testAdmin({ action: 'secretStatus' });
      secretsRaw = (sec.secretStatus || sec) as Record<string, unknown>;
    }
    return {
      settings: mapSettings(settingsRaw),
      orders: ((list.orders || []) as Record<string, unknown>[]).map(mapOrder),
      codes: ((list.codes || []) as Record<string, unknown>[]).map(mapCode),
      secrets: mapSecrets(secretsRaw),
    };
  },
  async saveSettings(s) {
    const payload = settingsPayload(s);
    await testAdmin({ action: 'saveSettings', settings: payload, ...payload });
  },
  async decide(orderId, decision) {
    await testAdmin({ action: 'decide', orderId, order_id: orderId, decision });
  },
  async reissue(orderId) {
    await testAdmin({ action: 'reissue', orderId, order_id: orderId });
  },
  async revoke(codeId) {
    await testAdmin({ action: 'revoke', codeId, code_id: codeId });
  },
  async setSecret(field, value) {
    await testAdmin({ action: 'setSecret', field, value });
  },
};

/* ---------------- UI ---------------- */

function statusBadge(status: string) {
  const cls = status === 'approved' || status === 'paid' || status === 'active' ? 'green'
    : status === 'pending' || status === 'claim_submitted' ? 'amber'
    : status === 'rejected' || status === 'refunded' || status === 'revoked' || status === 'expired' ? 'red' : '';
  return <span className={'a-badge ' + cls}>{status}</span>;
}

const fmtDate = (iso: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' });
};

export function LicenseSection({ notify }: { notify: (m: string) => void }) {
  const confirm = useConfirm();
  const adapter = supabaseConfigured ? supabaseAdapter : testAdapter;
  const [data, setData] = useState<LicenseAdminData | null>(null);
  const [form, setForm] = useState<AdminSettings | null>(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedSummary, setSavedSummary] = useState('');
  const [query, setQuery] = useState('');
  const [secretInputs, setSecretInputs] = useState<Record<SecretField, string>>({
    skrill_secret_word: '', skrill_test_email: '', skrill_test_secret_word: '',
  });

  const reload = useCallback(async () => {
    const fresh = await adapter.load();
    setData(fresh);
    setForm(fresh.settings);
    return fresh;
    // adapter identity is stable per mode; reload on demand only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    reload().catch((e) => { if (!cancelled) setLoadError(e instanceof Error ? e.message : 'License data could not be loaded.'); });
    return () => { cancelled = true; };
  }, [reload]);

  const run = async (fn: () => Promise<void>, success: string) => {
    setActionError('');
    try {
      await fn();
      await reload();
      notify(success);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'The action failed. Please try again.');
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setActionError(''); setSavedSummary('');
    if (!Number.isFinite(form.priceUsd) || form.priceUsd < 1) {
      setActionError('Price must be at least 1 (USD).');
      return;
    }
    for (const [label, value] of [['Skrill email', form.skrillEmail], ['Payoneer email', form.payoneerEmail]] as const) {
      if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
        setActionError(`${label} must be a valid email address, or left empty to hide that payment method.`);
        return;
      }
    }
    setSaving(true);
    try {
      await adapter.saveSettings({ ...form, skrillEmail: form.skrillEmail.trim(), payoneerEmail: form.payoneerEmail.trim() });
      // Verify by re-reading: the form now shows the stored values.
      const fresh = await reload();
      const s = fresh.settings;
      setSavedSummary(
        `Saved and re-read: ${s.enabled ? 'Enabled' : 'Disabled'} · $${s.priceUsd} ${s.currency} · ` +
        `Skrill ${s.skrillEmail || '(hidden)'} · Payoneer ${s.payoneerEmail || '(hidden)'} · ` +
        `Watermark ${s.watermarkEnabled ? 'on' : 'off'} · Test mode ${s.testMode ? 'on' : 'off'}.`,
      );
      if (Number(s.priceUsd) !== Number(form.priceUsd)) {
        setActionError('The re-read price does not match what you saved. Please check the values above and save again.');
      } else {
        notify('Commercial License settings saved and verified by re-read.');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Settings could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const saveSecret = (field: SecretField, label: string) => {
    const value = secretInputs[field];
    void run(async () => {
      await adapter.setSecret(field, value);
      setSecretInputs((prev) => ({ ...prev, [field]: '' }));
    }, `${label} saved. Secret values are write-only and are never shown again.`);
  };

  if (loadError) {
    return (
      <div className="a-panel" data-testid="admin-license">
        <h2>Commercial License</h2>
        <p className="a-msg err" role="alert">{loadError}</p>
      </div>
    );
  }
  if (!data || !form) {
    return (
      <div className="a-panel" data-testid="admin-license">
        <h2>Commercial License</h2>
        <p className="hint" role="status">Loading license settings, orders and codes…</p>
      </div>
    );
  }

  const codeByOrder = new Map(data.codes.map((c) => [c.orderId, c]));
  const orderById = new Map(data.orders.map((o) => [o.id, o]));
  const q = query.trim().toLowerCase();
  const visibleOrders = q
    ? data.orders.filter((o) => o.reference.toLowerCase().includes(q) || o.buyerEmail.toLowerCase().includes(q) || o.buyerName.toLowerCase().includes(q))
    : data.orders;
  const pendingClaims = data.orders.filter((o) => o.status === 'claim_submitted').length;

  const secretRow = (field: SecretField, label: string, isSet: boolean, testId: string, type: 'password' | 'email', hint: string) => (
    <div className="full" key={field}>
      <label htmlFor={`lic-secret-${field}`}>{label} — <span data-testid={`${testId}-status`}>{isSet ? 'Set' : 'Not set'}</span></label>
      <div className="a-row" style={{ gap: 8 }}>
        <input id={`lic-secret-${field}`} data-testid={testId} type={type} value={secretInputs[field]}
          placeholder={isSet ? 'Saved (hidden) — type to replace, empty to clear' : 'Not saved yet'}
          autoComplete="off"
          onChange={(e) => setSecretInputs((prev) => ({ ...prev, [field]: e.target.value }))}
          style={{ flex: 1 }} />
        <button type="button" className="a-btn dark" data-testid={`${testId}-save`} onClick={() => saveSecret(field, label)}>
          Save secret
        </button>
      </div>
      <p className="hint" style={{ marginTop: 4 }}>{hint}</p>
    </div>
  );

  return (
    <div data-testid="admin-license">
      <div className="a-panel">
        <h2>Commercial License</h2>
        <p className="hint">
          Sell a one-time license for commercial use of our coloring page designs. A payment
          method appears on the license page only while its email is filled in below. Skrill
          codes issue automatically after Skrill confirms payment; Payoneer claims wait for
          your approval here. {pendingClaims > 0 && <strong>{pendingClaims} Payoneer claim{pendingClaims === 1 ? '' : 's'} waiting for review.</strong>}
        </p>
        {form.testMode && (
          <p className="a-msg err" role="status">Test mode is ON — payments are simulated and no real money moves. Turn it off before selling for real.</p>
        )}
        {actionError && <p className="a-msg err" role="alert">{actionError}</p>}

        <form className="a-form" onSubmit={saveSettings}>
          <div>
            <label htmlFor="lic-enabled">License feature</label>
            <label className="toggle">
              <input id="lic-enabled" data-testid="admin-license-enabled" type="checkbox" checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Enabled (license page, footer link and offers visible)
            </label>
          </div>
          <div>
            <label htmlFor="lic-price">Price (USD)</label>
            <input id="lic-price" data-testid="admin-license-price" type="number" min="1" step="0.01" value={form.priceUsd}
              onChange={(e) => setForm({ ...form, priceUsd: Number(e.target.value) })} />
          </div>
          <div>
            <label htmlFor="lic-skrill-email">Skrill merchant email (empty hides Skrill)</label>
            <input id="lic-skrill-email" data-testid="admin-license-skrill-email" type="email" value={form.skrillEmail}
              placeholder="merchant@example.com" onChange={(e) => setForm({ ...form, skrillEmail: e.target.value })} />
          </div>
          <div>
            <label htmlFor="lic-payoneer-email">Payoneer email (empty hides Payoneer)</label>
            <input id="lic-payoneer-email" data-testid="admin-license-payoneer-email" type="email" value={form.payoneerEmail}
              placeholder="payoneer@example.com" onChange={(e) => setForm({ ...form, payoneerEmail: e.target.value })} />
          </div>
          <div>
            <label htmlFor="lic-watermark">Free-use watermark on game downloads</label>
            <label className="toggle">
              <input id="lic-watermark" data-testid="admin-license-watermark" type="checkbox" checked={form.watermarkEnabled}
                onChange={(e) => setForm({ ...form, watermarkEnabled: e.target.checked })} /> On (licensed buyers download without it)
            </label>
          </div>
          <div>
            <label htmlFor="lic-testmode">Test mode</label>
            <label className="toggle">
              <input id="lic-testmode" data-testid="admin-license-testmode" type="checkbox" checked={form.testMode}
                onChange={(e) => setForm({ ...form, testMode: e.target.checked })} /> On (simulated payments, test banner on the license page)
            </label>
          </div>
          <div className="full">
            <label htmlFor="lic-terms">License terms (shown on the license page; blank line = new paragraph, • = bullet)</label>
            <textarea id="lic-terms" data-testid="admin-license-terms" rows={12} value={form.termsText}
              onChange={(e) => setForm({ ...form, termsText: e.target.value })} />
          </div>
          <div className="a-row full" style={{ marginTop: 16 }}>
            <button className="a-btn" type="submit" data-testid="admin-license-save" disabled={saving}>
              {saving ? 'Saving…' : 'Save License Settings'}
            </button>
            <button className="a-btn dark" type="button" data-testid="admin-license-refresh"
              onClick={() => { void reload().then(() => notify('License data reloaded.')).catch((e) => setActionError(e instanceof Error ? e.message : 'Reload failed.')); }}>
              Reload
            </button>
          </div>
          {savedSummary && <p className="a-msg ok full" role="status" data-testid="admin-license-saved-summary">{savedSummary}</p>}
        </form>

        <h3 style={{ margin: '28px 0 6px' }}>Skrill secrets (write-only)</h3>
        <p className="hint">Secret words verify Skrill payment callbacks. They are stored privately, can never be read back here, and only the Set / Not set status is shown. Save an empty value to clear one.</p>
        <div className="a-form">
          {secretRow('skrill_secret_word', 'Skrill secret word', data.secrets.skrillSecretSet, 'admin-license-secret-skrill', 'password',
            'From your Skrill merchant account (Settings → Merchant Tools). Required for real Skrill payments to be accepted.')}
          {secretRow('skrill_test_email', 'Skrill test email', data.secrets.testEmailSet, 'admin-license-secret-test-email', 'email',
            'Merchant email used while test mode is on (for example a Skrill test account).')}
          {secretRow('skrill_test_secret_word', 'Skrill test secret word', data.secrets.testSecretSet, 'admin-license-secret-test-secret', 'password',
            'Secret word matching the test email, used to verify simulated callbacks in test mode.')}
        </div>
      </div>

      <div className="a-panel">
        <h2>License Orders ({data.orders.length})</h2>
        <p className="hint">Approve a Payoneer claim after you see the payment in your Payoneer account. Approving issues the buyer&apos;s unlock code immediately.</p>
        <SearchBar value={query} onChange={setQuery} placeholder="Search orders by reference, email or name…" />
        <div className="a-table-wrap" style={{ marginTop: 14 }}>
          <table className="a-table" data-testid="admin-license-orders">
            <thead>
              <tr><th>Reference</th><th>Buyer</th><th>Method</th><th>Amount</th><th>Status</th><th>Transaction ID</th><th>Date</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {visibleOrders.map((o) => {
                const code = codeByOrder.get(o.id);
                const decidable = o.method === 'payoneer' && (o.status === 'pending' || o.status === 'claim_submitted');
                return (
                  <tr key={o.id}>
                    <td><code>{o.reference}</code></td>
                    <td>{o.buyerName || '—'}<br /><small>{o.buyerEmail}</small></td>
                    <td>{o.method}</td>
                    <td>${o.amount} {o.currency}</td>
                    <td>{statusBadge(o.status)}</td>
                    <td><small>{o.payoneerTxnId || o.skrillTxnId || '—'}</small></td>
                    <td><small>{fmtDate(o.createdAt)}</small></td>
                    <td>
                      <div className="a-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        {decidable && (
                          <>
                            <button type="button" className="a-btn small" data-testid={`admin-order-approve-${o.reference}`}
                              onClick={() => void run(() => adapter.decide(o.id, 'approve'), `Order ${o.reference} approved — unlock code issued.`)}>
                              Approve
                            </button>
                            <button type="button" className="a-btn dark small" data-testid={`admin-order-reject-${o.reference}`}
                              onClick={() => confirm({
                                title: 'Reject this order?',
                                message: `Order ${o.reference} (${o.buyerEmail}) will be marked rejected and no code will be issued.`,
                                confirmLabel: 'Reject order',
                                onConfirm: () => void run(() => adapter.decide(o.id, 'reject'), `Order ${o.reference} rejected.`),
                              })}>
                              Reject
                            </button>
                          </>
                        )}
                        {code && (
                          <button type="button" className="a-btn dark small" data-testid={`admin-order-reissue-${o.reference}`}
                            onClick={() => confirm({
                              title: 'Reissue the unlock code?',
                              message: `The current code for ${o.reference} stops working and a fresh code is issued. The buyer sees the new code in the order checker.`,
                              confirmLabel: 'Reissue code',
                              onConfirm: () => void run(() => adapter.reissue(o.id), `New unlock code issued for ${o.reference}.`),
                            })}>
                            Reissue code
                          </button>
                        )}
                        {code && code.status === 'active' && (
                          <button type="button" className="a-btn danger small" data-testid={`admin-order-revoke-${o.reference}`}
                            onClick={() => confirm({
                              title: 'Revoke this license code?',
                              message: `Code ${code.licenseId} for ${o.reference} stops working immediately: watermark-free downloads, certificate and pack end.`,
                              confirmLabel: 'Revoke code',
                              onConfirm: () => void run(() => adapter.revoke(code.id), `Code ${code.licenseId} revoked.`),
                            })}>
                            Revoke code
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {visibleOrders.length === 0 && (
                <tr><td colSpan={8}>No license orders yet{q ? ' match this search' : ''}.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="a-panel">
        <h2>Issued Codes ({data.codes.length})</h2>
        <div className="a-table-wrap">
          <table className="a-table" data-testid="admin-license-codes">
            <thead>
              <tr><th>License ID</th><th>Order</th><th>Status</th><th>Issued</th><th>Validations</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {data.codes.map((c) => (
                <tr key={c.id}>
                  <td><code>{c.licenseId}</code></td>
                  <td><code>{orderById.get(c.orderId)?.reference || '—'}</code></td>
                  <td>{statusBadge(c.status)}</td>
                  <td><small>{fmtDate(c.issuedAt)}</small></td>
                  <td>{c.validationCount}</td>
                  <td>
                    {c.status === 'active' && (
                      <button type="button" className="a-btn danger small" data-testid={`admin-code-revoke-${c.licenseId}`}
                        onClick={() => confirm({
                          title: 'Revoke this license code?',
                          message: `Code ${c.licenseId} stops working immediately.`,
                          confirmLabel: 'Revoke code',
                          onConfirm: () => void run(() => adapter.revoke(c.id), `Code ${c.licenseId} revoked.`),
                        })}>
                        Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {data.codes.length === 0 && <tr><td colSpan={6}>No codes issued yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
