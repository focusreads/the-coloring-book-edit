import { getBackend } from '@/lib/license/backend';
import { computeIpHash, rateLimited } from '../../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/license/skrill/status — Skrill Quick Checkout status
 * callback (server-to-server from Skrill; authenticated by the
 * md5sig verified inside the backend/RPC, so no same-site check).
 * Skrill retries the POST up to 10 times until it sees HTTP 200,
 * so every successfully parsed callback answers 200 'OK' — even a
 * rejected signature, which retrying cannot fix. Field values are
 * passed exactly as posted (the signature covers mb_amount etc.
 * verbatim). Nothing sensitive is logged.
 */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return new Response('Bad Request', { status: 400 });
  }
  const get = (key: string): string => {
    const v = form.get(key);
    return typeof v === 'string' ? v : '';
  };
  const ipHash = computeIpHash(req);
  if (rateLimited(`skrill-cb:${ipHash}`, 300)) {
    // Still 200: a burst guard must not make Skrill retry harder;
    // the signature check in the backend is the real gate. Skip
    // processing only under extreme burst.
    return new Response('OK', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  try {
    await getBackend().skrillStatus({
      payToEmail: get('pay_to_email'),
      payFromEmail: get('pay_from_email'),
      merchantId: get('merchant_id'),
      transactionId: get('transaction_id'),
      mbAmount: get('mb_amount'),
      mbCurrency: get('mb_currency'),
      status: get('status'),
      md5sig: get('md5sig'),
      amount: get('amount'),
      currency: get('currency'),
      paymentType: get('payment_type'),
      failedReasonCode: get('failed_reason_code'),
      mbTransactionId: get('mb_transaction_id'),
      ipHash,
    });
  } catch {
    // Answer 200 anyway: Skrill retries would only repeat the same
    // callback; a genuine payment can still be reconciled from the
    // order state (duplicate callbacks are idempotent).
  }
  return new Response('OK', { status: 200, headers: { 'Content-Type': 'text/plain' } });
}
