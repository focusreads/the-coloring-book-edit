import { getBackend } from '@/lib/license/backend';
import { computeIpHash, json, rateLimited, tooMany } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/license/settings — public license settings (no secrets, ever). */
export async function GET(req: Request) {
  if (rateLimited(`settings:${computeIpHash(req)}`, 120)) return tooMany();
  const settings = await getBackend().publicSettings();
  return json(settings);
}
