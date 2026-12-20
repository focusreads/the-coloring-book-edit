import { getBackend, isLicenseTestMode } from '@/lib/license/backend';
import { mockSkrillCallback, resetTestStore } from '@/lib/license/test-store';
import type { SecretField, SettingsInput } from '@/lib/license/types';
import { cleanStr, computeIpHash, json, rateLimited, readJsonBody, tooMany } from '../_shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/license/test-admin { action, ... }
 * Test-mode admin bridge for local/browser tests. Returns 404
 * unless LICENSE_TEST_MODE=1 (never set in production — see
 * .env.example). Because the route exists only in a local test
 * server, it does not require a same-site Origin; the env gate is
 * the protection. Actions: list, settings, decide, reissue,
 * revoke, saveSettings, setSecret, secretStatus, reset,
 * mockSkrillCallback.
 */
export async function POST(req: Request) {
  if (!isLicenseTestMode()) {
    return new Response('Not Found', { status: 404 });
  }
  const ipHash = computeIpHash(req);
  if (rateLimited(`test-admin:${ipHash}`, 300)) return tooMany();
  const body = await readJsonBody(req);
  if (!body) return json({ ok: false, error: 'invalid_body' }, 400);

  const backend = getBackend();
  const b = body;
  const action = cleanStr(b.action, 40);

  async function resolveOrderId(): Promise<string> {
    const direct = cleanStr(b.orderId, 80);
    if (direct) return direct;
    const reference = cleanStr(b.reference, 60);
    if (!reference) return '';
    const { orders } = await backend.adminList();
    return orders.find((o) => o.reference === reference.trim().toUpperCase())?.id || '';
  }

  async function resolveCodeId(): Promise<string> {
    const direct = cleanStr(b.codeId, 80);
    if (direct) return direct;
    const licenseId = cleanStr(b.licenseId, 40);
    const reference = cleanStr(b.reference, 60);
    if (!licenseId && !reference) return '';
    const { codes } = await backend.adminList();
    const found = codes.find(
      (c) =>
        (licenseId && c.licenseId === licenseId) ||
        (reference && c.reference === reference.trim().toUpperCase()),
    );
    return found?.id || '';
  }

  switch (action) {
    case 'list': {
      const [{ orders, codes }, settings, secretStatus] = await Promise.all([
        backend.adminList(),
        backend.adminGetSettings(),
        backend.adminSecretStatus(),
      ]);
      return json({ ok: true, orders, codes, settings, secretStatus });
    }
    case 'settings': {
      const [settings, secretStatus] = await Promise.all([
        backend.adminGetSettings(),
        backend.adminSecretStatus(),
      ]);
      return json({ ok: true, settings, secretStatus });
    }
    case 'decide': {
      const orderId = await resolveOrderId();
      const decision = cleanStr(body.decision, 20);
      if (!orderId) return json({ ok: false, error: 'not_found' });
      if (decision !== 'approve' && decision !== 'reject') {
        return json({ ok: false, error: 'invalid_decision' }, 400);
      }
      return json(await backend.adminDecide({ orderId, decision }));
    }
    case 'reissue': {
      const orderId = await resolveOrderId();
      if (!orderId) return json({ ok: false, error: 'not_found' });
      return json(await backend.adminReissue({ orderId }));
    }
    case 'revoke': {
      const codeId = await resolveCodeId();
      if (!codeId) return json({ ok: false, error: 'not_found' });
      return json(await backend.adminRevoke({ codeId }));
    }
    case 'saveSettings': {
      const raw = (body.settings && typeof body.settings === 'object' ? body.settings : body) as Record<string, unknown>;
      const input: SettingsInput = {};
      if (raw.enabled !== undefined) input.enabled = raw.enabled === true;
      if (raw.priceUsd !== undefined) input.priceUsd = Number(raw.priceUsd);
      if (raw.skrillEmail !== undefined) input.skrillEmail = cleanStr(raw.skrillEmail, 200);
      if (raw.payoneerEmail !== undefined) input.payoneerEmail = cleanStr(raw.payoneerEmail, 200);
      if (raw.termsText !== undefined) input.termsText = cleanStr(raw.termsText, 20000);
      if (raw.watermarkEnabled !== undefined) input.watermarkEnabled = raw.watermarkEnabled === true;
      if (raw.testMode !== undefined) input.testMode = raw.testMode === true;
      return json(await backend.adminSaveSettings(input));
    }
    case 'setSecret': {
      const field = cleanStr(body.field, 40) as SecretField;
      return json(await backend.adminSetSecret({ field, value: cleanStr(body.value, 200) }));
    }
    case 'secretStatus': {
      return json({ ok: true, ...(await backend.adminSecretStatus()) });
    }
    case 'reset': {
      resetTestStore();
      return json({ ok: true });
    }
    case 'mockSkrillCallback': {
      const result = mockSkrillCallback({
        reference: cleanStr(body.reference, 60),
        ...(body.status !== undefined ? { status: cleanStr(body.status, 10) } : {}),
        ...(body.amountOverride !== undefined ? { amountOverride: cleanStr(body.amountOverride, 20) } : {}),
        ...(body.mbAmountOverride !== undefined ? { mbAmountOverride: cleanStr(body.mbAmountOverride, 20) } : {}),
        ...(body.mbCurrencyOverride !== undefined ? { mbCurrencyOverride: cleanStr(body.mbCurrencyOverride, 10) } : {}),
        ...(body.badSig !== undefined ? { badSig: body.badSig === true } : {}),
        ...(body.payFromEmail !== undefined ? { payFromEmail: cleanStr(body.payFromEmail, 200) } : {}),
      });
      return json(result);
    }
    default:
      return json({ ok: false, error: 'unknown_action' }, 400);
  }
}
