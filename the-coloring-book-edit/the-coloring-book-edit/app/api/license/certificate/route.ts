import { getBackend } from '@/lib/license/backend';
import { TERMS_SUMMARY } from '@/lib/license/core';
import { buildCertificate } from '@/lib/license/pdf';
import { computeIpHash, json, rateLimited, tooMany } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/license/certificate?code=
 * Validates the unlock code, then returns the license certificate
 * PDF. The code in the query string is the credential; responses
 * are no-store and never cached.
 */
export async function GET(req: Request) {
  const ipHash = computeIpHash(req);
  if (rateLimited(`cert:${ipHash}`, 10)) return tooMany();
  const code = (new URL(req.url).searchParams.get('code') || '').slice(0, 60);
  if (!code) return json({ ok: false, error: 'missing_code' }, 400);

  const v = await getBackend().validateCode({ code, ipHash });
  if (!v.valid) {
    return json({ ok: false, error: v.error || 'invalid_code' }, v.error === 'rate_limited' ? 429 : 403);
  }
  try {
    const bytes = await buildCertificate({
      buyerName: v.buyerName || '',
      buyerEmail: v.buyerEmail || '',
      licenseId: v.licenseId || '',
      issuedAtISO: v.issuedAt || new Date().toISOString(),
      siteName: 'The Coloring Book Edit',
      termsSummary: TERMS_SUMMARY,
    });
    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="coloring-book-edit-license-certificate.pdf"',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return json({ ok: false, error: 'pdf_failed' }, 500);
  }
}
