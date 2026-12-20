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

/** POST /api/license/validate { code } — check an unlock code. */
export async function POST(req: Request) {
  if (!sameSite(req)) return forbidden();
  const ipHash = computeIpHash(req);
  if (rateLimited(`validate:${ipHash}`, 30)) return tooMany();
  const body = await readJsonBody(req);
  if (!body) return json({ valid: false, error: 'invalid_body' }, 400);
  const result = await getBackend().validateCode({
    code: cleanStr(body.code, 60),
    ipHash,
  });
  if (!result.valid && result.error === 'rate_limited') return tooMany();
  return json(result);
}
