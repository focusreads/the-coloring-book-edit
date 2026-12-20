/**
 * Commercial License — Supabase backend (2026-12-19).
 *
 * Thin wrappers over the SECURITY DEFINER license_* RPCs
 * (supabase/commercial-license-2026-12-19.sql). The app only ever
 * uses the anon key; the Skrill secret lives in license_secrets and
 * is read only inside the RPCs — it is never returned here.
 *
 * Admin operations: the production Admin UI calls Supabase directly
 * from the browser with the admin session (RLS + RPC admin checks).
 * These server-side admin wrappers exist for interface parity; with
 * the server anon session they return not_admin / save failures,
 * which is expected — admin mutations are only exposed server-side
 * through the test-admin route in LICENSE_TEST_MODE.
 */
import 'server-only';
import { getSupabase } from '@/lib/supabase';
import type { LicenseBackend } from './backend';
import type {
  CodeRow,
  LicenseSettings,
  OrderRow,
  PublicSettings,
} from './types';

type RpcResult = Record<string, unknown> | null;

async function rpc(name: string, params?: Record<string, unknown>): Promise<RpcResult> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc(name, params ?? {});
  if (error) return null;
  return (data ?? null) as RpcResult;
}

function okResult(data: RpcResult): { ok: boolean; error?: string } {
  if (!data) return { ok: false, error: 'backend_unavailable' };
  return {
    ok: data.ok === true,
    ...(typeof data.error === 'string' && data.error ? { error: data.error } : {}),
  };
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}

function mapOrderRow(r: Record<string, unknown>): OrderRow {
  return {
    id: str(r.id),
    reference: str(r.reference),
    buyerEmail: str(r.buyer_email),
    buyerName: str(r.buyer_name),
    method: r.method === 'payoneer' ? 'payoneer' : 'skrill',
    amount: num(r.amount),
    currency: str(r.currency) || 'USD',
    status: (str(r.status) || 'pending') as OrderRow['status'],
    skrillTxnId: strOrNull(r.skrill_txn_id),
    skrillPayFromEmail: strOrNull(r.skrill_pay_from_email),
    payoneerTxnId: strOrNull(r.payoneer_txn_id),
    testMode: r.test_mode === true,
    note: strOrNull(r.note),
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
    paidAt: strOrNull(r.paid_at),
    decidedAt: strOrNull(r.decided_at),
    decidedBy: strOrNull(r.decided_by),
  };
}

function mapCodeRow(r: Record<string, unknown>): CodeRow {
  const joined = (r.license_orders ?? null) as Record<string, unknown> | null;
  return {
    id: str(r.id),
    orderId: str(r.order_id),
    licenseId: str(r.license_id),
    codePrefix: str(r.code_prefix),
    codePlain: strOrNull(r.code_plain),
    plainUntil: strOrNull(r.plain_until),
    status: r.status === 'revoked' ? 'revoked' : 'active',
    issuedAt: str(r.issued_at),
    lastValidatedAt: strOrNull(r.last_validated_at),
    validationCount: num(r.validation_count),
    ...(joined
      ? {
          reference: str(joined.reference),
          buyerEmail: str(joined.buyer_email),
          buyerName: str(joined.buyer_name),
        }
      : {}),
  };
}

export const supabaseBackend: LicenseBackend = {
  async publicSettings(): Promise<PublicSettings> {
    const data = await rpc('license_public_settings');
    if (!data || data.enabled !== true) return { enabled: false };
    return {
      enabled: true,
      priceUsd: num(data.priceUsd),
      currency: str(data.currency) || 'USD',
      skrillEmail: str(data.skrillEmail),
      payoneerEmail: str(data.payoneerEmail),
      termsText: str(data.termsText),
      watermarkEnabled: data.watermarkEnabled === true,
      testMode: data.testMode === true,
    };
  },

  async createOrder(input) {
    const data = await rpc('license_create_order', {
      p_email: input.email,
      p_name: input.name,
      p_method: input.method,
      p_ip_hash: input.ipHash,
    });
    if (!data) return { ok: false, error: 'backend_unavailable' };
    if (data.ok !== true) return { ok: false, error: str(data.error) || 'order_failed' };
    return {
      ok: true,
      reference: str(data.reference),
      amount: num(data.amount),
      currency: str(data.currency) || 'USD',
      testMode: data.testMode === true,
    };
  },

  async skrillStatus(f) {
    const data = await rpc('license_skrill_status', {
      p_pay_to_email: f.payToEmail,
      p_pay_from_email: f.payFromEmail,
      p_merchant_id: f.merchantId,
      p_mb_amount: f.mbAmount,
      p_mb_currency: f.mbCurrency,
      p_status: f.status,
      p_md5sig: f.md5sig,
      p_transaction_id: f.transactionId,
      p_amount: f.amount,
      p_currency: f.currency,
      p_payment_type: f.paymentType ?? '',
      p_failed_reason_code: f.failedReasonCode ?? '',
      p_ip_hash: f.ipHash,
    });
    if (!data) return { ok: false, result: 'ignored', error: 'backend_unavailable' };
    return {
      ok: data.ok === true,
      result: str(data.result) || 'ignored',
      ...(typeof data.error === 'string' && data.error ? { error: data.error } : {}),
    };
  },

  async submitClaim(input) {
    const data = await rpc('license_submit_claim', {
      p_reference: input.reference,
      p_email: input.email,
      p_txn_id: input.txnId,
      p_ip_hash: input.ipHash,
    });
    return okResult(data);
  },

  async orderStatus(input) {
    const data = await rpc('license_order_status', {
      p_reference: input.reference,
      p_email: input.email,
      p_ip_hash: input.ipHash,
    });
    if (!data) return { ok: false, error: 'backend_unavailable' };
    if (data.ok !== true) return { ok: false, error: str(data.error) || 'not_found' };
    return {
      ok: true,
      status: str(data.status) as OrderRow['status'],
      method: data.method === 'payoneer' ? 'payoneer' : 'skrill',
      amount: num(data.amount),
      currency: str(data.currency) || 'USD',
      ...(data.licenseId ? { licenseId: str(data.licenseId) } : {}),
      ...(data.code ? { code: str(data.code) } : {}),
      ...(data.issuedAt ? { issuedAt: str(data.issuedAt) } : {}),
    };
  },

  async validateCode(input) {
    const data = await rpc('license_validate_code', {
      p_code: input.code,
      p_ip_hash: input.ipHash,
    });
    if (!data) return { valid: false, error: 'backend_unavailable' };
    if (data.valid !== true) return { valid: false, error: str(data.error) || 'invalid_code' };
    return {
      valid: true,
      licenseId: str(data.licenseId),
      buyerName: str(data.buyerName),
      buyerEmail: str(data.buyerEmail),
      issuedAt: str(data.issuedAt),
    };
  },

  async adminList() {
    const sb = getSupabase();
    if (!sb) return { orders: [], codes: [] };
    const [ordersRes, codesRes] = await Promise.all([
      sb.from('license_orders').select('*').order('created_at', { ascending: false }).limit(500),
      sb
        .from('license_codes')
        .select('*, license_orders(reference, buyer_email, buyer_name)')
        .order('issued_at', { ascending: false })
        .limit(500),
    ]);
    const orders = (ordersRes.data ?? []).map((r) => mapOrderRow(r as Record<string, unknown>));
    const codes = (codesRes.data ?? []).map((r) => mapCodeRow(r as Record<string, unknown>));
    return { orders, codes };
  },

  async adminGetSettings(): Promise<LicenseSettings> {
    const sb = getSupabase();
    const fallback: LicenseSettings = {
      enabled: false,
      priceUsd: 50,
      currency: 'USD',
      skrillEmail: '',
      payoneerEmail: '',
      termsText: '',
      watermarkEnabled: true,
      testMode: false,
    };
    if (!sb) return fallback;
    const { data } = await sb.from('license_settings').select('*').eq('id', 1).maybeSingle();
    if (!data) return fallback;
    const r = data as Record<string, unknown>;
    return {
      enabled: r.enabled === true,
      priceUsd: num(r.price_usd),
      currency: str(r.currency) || 'USD',
      skrillEmail: str(r.skrill_email),
      payoneerEmail: str(r.payoneer_email),
      termsText: str(r.terms_text),
      watermarkEnabled: r.watermark_enabled === true,
      testMode: r.test_mode === true,
    };
  },

  async adminDecide(input) {
    return okResult(
      await rpc('license_admin_decide', { p_order_id: input.orderId, p_decision: input.decision }),
    );
  },

  async adminReissue(input) {
    return okResult(await rpc('license_admin_reissue', { p_order_id: input.orderId }));
  },

  async adminRevoke(input) {
    return okResult(await rpc('license_admin_revoke', { p_code_id: input.codeId }));
  },

  async adminSaveSettings(input) {
    const sb = getSupabase();
    if (!sb) return { ok: false, error: 'backend_unavailable' };
    const patch: Record<string, unknown> = {};
    if (input.enabled !== undefined) patch.enabled = input.enabled;
    if (input.priceUsd !== undefined) patch.price_usd = input.priceUsd;
    if (input.skrillEmail !== undefined) patch.skrill_email = input.skrillEmail;
    if (input.payoneerEmail !== undefined) patch.payoneer_email = input.payoneerEmail;
    if (input.termsText !== undefined) patch.terms_text = input.termsText;
    if (input.watermarkEnabled !== undefined) patch.watermark_enabled = input.watermarkEnabled;
    if (input.testMode !== undefined) patch.test_mode = input.testMode;
    patch.currency = 'USD';
    const { error } = await sb.from('license_settings').update(patch).eq('id', 1);
    if (error) return { ok: false, error: 'save_failed' };
    return { ok: true };
  },

  async adminSetSecret(input) {
    return okResult(
      await rpc('license_admin_set_secret', { p_field: input.field, p_value: input.value }),
    );
  },

  async adminSecretStatus() {
    const data = await rpc('license_admin_secret_status');
    return {
      skrillSecretSet: data?.skrillSecretSet === true,
      testEmailSet: data?.testEmailSet === true,
      testSecretSet: data?.testSecretSet === true,
    };
  },
};
