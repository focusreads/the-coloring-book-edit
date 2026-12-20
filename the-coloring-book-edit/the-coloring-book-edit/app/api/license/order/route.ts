import { getBackend } from '@/lib/license/backend';
import { formatAmount } from '@/lib/license/core';
import type { LicenseMethod } from '@/lib/license/types';
import {
  cleanStr,
  computeIpHash,
  forbidden,
  json,
  rateLimited,
  readJsonBody,
  sameSite,
  siteUrl,
  tooMany,
} from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/license/order { email, name, method }
 * Creates a pending order and returns the payment reference. For
 * Skrill it also returns the Quick Checkout form fields (the page
 * submits them to pay.skrill.com; in test mode the page uses the
 * mock callback instead). The reference travels as Skrill's
 * transaction_id and is echoed back in the status callback.
 */
export async function POST(req: Request) {
  if (!sameSite(req)) return forbidden();
  const ipHash = computeIpHash(req);
  if (rateLimited(`order:${ipHash}`, 10)) return tooMany();
  const body = await readJsonBody(req);
  if (!body) return json({ ok: false, error: 'invalid_body' }, 400);

  const email = cleanStr(body.email, 200);
  const name = cleanStr(body.name, 200);
  const methodRaw = cleanStr(body.method, 20);
  if (methodRaw !== 'skrill' && methodRaw !== 'payoneer') {
    return json({ ok: false, error: 'invalid_method' }, 400);
  }
  const method = methodRaw as LicenseMethod;

  const backend = getBackend();
  const result = await backend.createOrder({ email, name, method, ipHash });
  if (!result.ok || !result.reference) {
    const status = result.error === 'rate_limited' ? 429 : 400;
    return json({ ok: false, error: result.error || 'order_failed' }, status);
  }

  const settings = await backend.publicSettings();
  const site = siteUrl(req);
  const out: Record<string, unknown> = {
    ok: true,
    reference: result.reference,
    amount: result.amount,
    currency: result.currency,
    testMode: result.testMode === true,
  };
  if (method === 'skrill') {
    out.skrill = {
      action: 'https://pay.skrill.com',
      fields: {
        pay_to_email: settings.skrillEmail || '',
        transaction_id: result.reference,
        amount: formatAmount(result.amount ?? 0),
        currency: 'USD',
        language: 'EN',
        status_url: `${site}/api/license/skrill/status`,
        return_url: `${site}/license/success?ref=${encodeURIComponent(result.reference)}`,
        cancel_url: `${site}/license?cancelled=1`,
        detail1_description: 'Commercial License',
        detail1_text: result.reference,
        pay_from_email: email.trim(),
      },
    };
  } else {
    out.payoneerEmail = settings.payoneerEmail || '';
  }
  return json(out);
}
