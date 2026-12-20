/**
 * Commercial License — shared types (2026-12-19).
 * Shapes mirror the jsonb returned by the license_* RPCs
 * (supabase/commercial-license-2026-12-19.sql) so the Supabase
 * backend is a thin wrapper and the test backend is identical.
 */

export type LicenseMethod = 'skrill' | 'payoneer';

export type OrderStatus =
  | 'pending'
  | 'claim_submitted'
  | 'paid'
  | 'approved'
  | 'rejected'
  | 'expired'
  | 'refunded';

export type CodeStatus = 'active' | 'revoked';

export type SecretField =
  | 'skrill_secret_word'
  | 'skrill_test_email'
  | 'skrill_test_secret_word';

/** Public settings. When licensing is disabled only { enabled:false } is returned. */
export interface PublicSettings {
  enabled: boolean;
  priceUsd?: number;
  currency?: string;
  /** Effective Skrill merchant email (test email while test mode is on). */
  skrillEmail?: string;
  payoneerEmail?: string;
  termsText?: string;
  watermarkEnabled?: boolean;
  testMode?: boolean;
}

/** Full settings as edited in Admin (test-admin / admin table read). */
export interface LicenseSettings {
  enabled: boolean;
  priceUsd: number;
  currency: string;
  skrillEmail: string;
  payoneerEmail: string;
  termsText: string;
  watermarkEnabled: boolean;
  testMode: boolean;
}

export type SettingsInput = Partial<LicenseSettings>;

export interface OrderRow {
  id: string;
  reference: string;
  buyerEmail: string;
  buyerName: string;
  method: LicenseMethod;
  amount: number;
  currency: string;
  status: OrderStatus;
  skrillTxnId: string | null;
  skrillPayFromEmail: string | null;
  payoneerTxnId: string | null;
  testMode: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
}

export interface CodeRow {
  id: string;
  orderId: string;
  licenseId: string;
  codePrefix: string;
  /** Plain code, only while inside the 30-day reveal window; admin/test views only. */
  codePlain: string | null;
  plainUntil: string | null;
  status: CodeStatus;
  issuedAt: string;
  lastValidatedAt: string | null;
  validationCount: number;
  /** Joined order fields for admin lists. */
  reference?: string;
  buyerEmail?: string;
  buyerName?: string;
}

export interface CreateOrderResult {
  ok: boolean;
  reference?: string;
  amount?: number;
  currency?: string;
  testMode?: boolean;
  error?: string;
}

export interface OrderStatusResult {
  ok: boolean;
  status?: OrderStatus;
  method?: LicenseMethod;
  amount?: number;
  currency?: string;
  licenseId?: string;
  /** Formatted unlock code, only while the 30-day reveal window is open. */
  code?: string;
  issuedAt?: string;
  error?: string;
}

export interface ValidateResult {
  valid: boolean;
  licenseId?: string;
  buyerName?: string;
  buyerEmail?: string;
  issuedAt?: string;
  error?: string;
}

export type SkrillResultKind =
  | 'paid'
  | 'duplicate'
  | 'pending'
  | 'rejected'
  | 'refunded'
  | 'ignored';

export interface SkrillStatusResult {
  ok: boolean;
  result: SkrillResultKind | string;
  error?: string;
}

/**
 * Skrill Quick Checkout status callback fields, exactly as posted
 * (Paysafe Wallet Checkout). The current callback has no
 * mb_transaction_id; mb_amount/mb_currency are in the merchant
 * wallet currency, amount/currency are the form values.
 */
export interface SkrillCallbackFields {
  payToEmail: string;
  payFromEmail: string;
  merchantId: string;
  transactionId: string;
  mbAmount: string;
  mbCurrency: string;
  status: string;
  md5sig: string;
  amount: string;
  currency: string;
  paymentType?: string;
  failedReasonCode?: string;
  /** Legacy field, accepted and ignored when present. */
  mbTransactionId?: string;
}

export interface SecretStatus {
  skrillSecretSet: boolean;
  testEmailSet: boolean;
  testSecretSet: boolean;
}

export interface OkResult {
  ok: boolean;
  error?: string;
}
