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

/**
 * POST /api/license/download-authorize { code?, kind }
 * Decides whether a game download is licensed (no watermark).
 * Watermark applies only when licensing is enabled AND the
 * watermark switch is on AND the download is not licensed. When
 * licensing is disabled entirely the answer is the old behavior:
 * licensed:false, watermark:false.
 */
export async function POST(req: Request) {
  if (!sameSite(req)) return forbidden();
  const ipHash = computeIpHash(req);
  if (rateLimited(`dl-auth:${ipHash}`, 60)) return tooMany();
  const body = await readJsonBody(req);
  if (!body) return json({ ok: false, error: 'invalid_body' }, 400);

  const backend = getBackend();
  const settings = await backend.publicSettings();
  if (!settings.enabled) {
    return json({ licensed: false, watermark: false });
  }
  const code = cleanStr(body.code, 60).trim();
  let licensed = false;
  let licenseId: string | undefined;
  if (code) {
    const v = await backend.validateCode({ code, ipHash });
    licensed = v.valid;
    if (v.valid) licenseId = v.licenseId;
  }
  const watermark = settings.watermarkEnabled === true && !licensed;
  return json({ licensed, watermark, ...(licenseId ? { licenseId } : {}) });
}
