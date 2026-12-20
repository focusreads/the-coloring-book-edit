import 'server-only';

/**
 * Commercial License — server-side public settings (2026-12-19).
 *
 * SERVER ONLY: this module reaches lib/license/backend (which pulls
 * in the node:crypto test store), so it must never enter the client
 * bundle. lib/data.ts is shared with client components, which is
 * why the helper lives here instead and is imported only by server
 * components (site layout, play pages, sitemap, article page,
 * license page). Browser code reads the same settings from
 * GET /api/license/settings.
 *
 * Any failure (backend unavailable, database unreachable, feature
 * tables missing) falls back to { enabled: false }, which hides
 * every license surface and keeps the site exactly as it was.
 */

export interface LicensePublicSettings {
  enabled: boolean;
  priceUsd?: number;
  currency?: string;
  skrillEmail?: string;
  payoneerEmail?: string;
  termsText?: string;
  watermarkEnabled?: boolean;
  testMode?: boolean;
}

export async function fetchLicenseSettings(): Promise<LicensePublicSettings> {
  try {
    const mod = await import('@/lib/license/backend');
    const backend = mod.getBackend();
    const settings = await backend.publicSettings();
    return settings && typeof settings === 'object'
      ? { ...settings, enabled: Boolean(settings.enabled) }
      : { enabled: false };
  } catch {
    return { enabled: false };
  }
}
