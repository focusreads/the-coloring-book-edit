/**
 * Commercial License — backend abstraction (2026-12-19).
 *
 * LICENSE_TEST_MODE=1 → in-memory test backend (identical rules,
 * fake payment details) for local builds and tests. Otherwise the
 * Supabase backend wraps the license_* RPCs. Server-side only.
 */
import 'server-only';
import { supabaseBackend } from './supabase-backend';
import { testBackend } from './test-store';
import type {
  CodeRow,
  CreateOrderResult,
  LicenseMethod,
  LicenseSettings,
  OkResult,
  OrderRow,
  OrderStatusResult,
  PublicSettings,
  SecretField,
  SecretStatus,
  SettingsInput,
  SkrillCallbackFields,
  SkrillStatusResult,
  ValidateResult,
} from './types';

export interface LicenseBackend {
  publicSettings(): Promise<PublicSettings>;
  createOrder(i: { email: string; name: string; method: LicenseMethod; ipHash: string }): Promise<CreateOrderResult>;
  skrillStatus(f: SkrillCallbackFields & { ipHash: string }): Promise<SkrillStatusResult>;
  submitClaim(i: { reference: string; email: string; txnId: string; ipHash: string }): Promise<OkResult>;
  orderStatus(i: { reference: string; email: string; ipHash: string }): Promise<OrderStatusResult>;
  validateCode(i: { code: string; ipHash: string }): Promise<ValidateResult>;
  /** Test mode + admin API only. */
  adminList(): Promise<{ orders: OrderRow[]; codes: CodeRow[] }>;
  /** Full settings for the Admin form (production Admin reads the table directly). */
  adminGetSettings(): Promise<LicenseSettings>;
  adminDecide(i: { orderId: string; decision: 'approve' | 'reject' }): Promise<OkResult>;
  adminReissue(i: { orderId: string }): Promise<OkResult>;
  adminRevoke(i: { codeId: string }): Promise<OkResult>;
  adminSaveSettings(s: SettingsInput): Promise<OkResult>;
  adminSetSecret(i: { field: SecretField; value: string }): Promise<OkResult>;
  adminSecretStatus(): Promise<SecretStatus>;
}

export function isLicenseTestMode(): boolean {
  return process.env.LICENSE_TEST_MODE === '1';
}

export function getBackend(): LicenseBackend {
  return isLicenseTestMode() ? testBackend : supabaseBackend;
}

export type {
  CodeRow,
  CreateOrderResult,
  LicenseMethod,
  LicenseSettings,
  OkResult,
  OrderRow,
  OrderStatusResult,
  PublicSettings,
  SecretField,
  SecretStatus,
  SettingsInput,
  SkrillCallbackFields,
  SkrillStatusResult,
  ValidateResult,
} from './types';
