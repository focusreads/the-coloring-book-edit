import { getBackend } from '@/lib/license/backend';
import { computeIpHash, json, rateLimited, tooMany } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/license/order-status?ref=&email=
 * Buyer-facing order lookup. The unlock code is included only
 * while the code's 30-day reveal window is open (backend rule).
 */
export async function GET(req: Request) {
  const ipHash = computeIpHash(req);
  if (rateLimited(`status:${ipHash}`, 60)) return tooMany();
  const url = new URL(req.url);
  const reference = (url.searchParams.get('ref') || '').slice(0, 60);
  const email = (url.searchParams.get('email') || '').slice(0, 200);
  if (!reference || !email) return json({ ok: false, error: 'missing_params' }, 400);
  const result = await getBackend().orderStatus({ reference, email, ipHash });
  if (!result.ok && result.error === 'rate_limited') return tooMany();
  return json(result);
}
