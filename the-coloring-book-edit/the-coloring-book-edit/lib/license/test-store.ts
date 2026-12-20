/**
 * Commercial License — typed re-export of the in-memory test
 * backend (2026-12-19). Implementation lives in test-store.mjs so
 * `node --test` runs the exact same rules. Only used when
 * LICENSE_TEST_MODE=1; never imported by client components.
 */
import 'server-only';
import type { LicenseBackend } from './backend';
import {
  testBackend as testBackendImpl,
  testStore as testStoreImpl,
  resetTestStore as resetTestStoreImpl,
  mockSkrillCallback as mockSkrillCallbackImpl,
  createTestStore as createTestStoreImpl,
} from './test-store.mjs';

export const testBackend = testBackendImpl as unknown as LicenseBackend;
export const testStore = testStoreImpl as unknown as LicenseBackend & {
  reset: () => void;
  mockSkrillCallback: (input: {
    reference: string;
    status?: string;
    amountOverride?: string;
    mbAmountOverride?: string;
    mbCurrencyOverride?: string;
    badSig?: boolean;
    payFromEmail?: string;
  }) => { ok: boolean; result: string; error?: string; callback?: Record<string, string> };
};
export const resetTestStore = resetTestStoreImpl as () => void;
export const mockSkrillCallback = mockSkrillCallbackImpl as typeof testStore.mockSkrillCallback;
export const createTestStore = createTestStoreImpl as (opts?: { now?: () => number }) => typeof testStore;
