import { getBackend } from '@/lib/license/backend';
import {
  cleanStr,
  computeIpHash,
  forbidden,
  json,
  rateLimited,
  readJsonBody,
  sameSite,
  tooMany,
} from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/license/claim { reference, email, txnId } — Payoneer payment claim. */
export async function POST(req: Request) {
  if (!sameSite(req)) return forbidden();
  const ipHash = computeIpHash(req);
  if (rateLimited(`claim:${ipHash}`, 20)) return tooMany();
  const body = await readJsonBody(req);
  if (!body) return json({ ok: false, error: 'invalid_body' }, 400);
  const result = await getBackend().submitClaim({
    reference: cleanStr(body.reference, 60),
    email: cleanStr(body.email, 200),
    txnId: cleanStr(body.txnId, 120),
    ipHash,
  });
  if (!result.ok && result.error === 'rate_limited') return tooMany();
  return json(result);
}
