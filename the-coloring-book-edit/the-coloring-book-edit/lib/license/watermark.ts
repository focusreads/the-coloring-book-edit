/**
 * Free-download watermark + download authorization (2026-12-19,
 * workstream C).
 *
 * Game downloads (Play & Color PNG, Color Twin JPG) are free for
 * personal use. When the commercial license feature is enabled,
 * free downloads carry a small strip along the bottom edge so the
 * free/commercial boundary is visible on the file itself; licensed
 * buyers (a valid code stored on the device) download clean files.
 *
 * Authorization flow: the client reads the stored license code
 * from localStorage ('cbe-license', written by the license code
 * box) and POSTs it to /api/license/download-authorize. The server
 * validates the code and answers { licensed, watermark }.
 *
 * Fail-safe (contract): if the authorization request fails
 * (offline, server error, timeout), a download with NO stored code
 * is treated as free and watermarked, while a download WITH a
 * stored code is treated as licensed and left clean — a network
 * hiccup must not punish a paying buyer, and the conservative
 * default for anonymous downloads is the watermark. When the
 * license feature is disabled server-side, the endpoint answers
 * watermark:false and downloads behave exactly as before.
 */

export const LICENSE_STORAGE_KEY = 'cbe-license';

export type DownloadKind = 'picture' | 'sheet-colored' | 'sheet-blank';

export interface DownloadAuthorization {
  licensed: boolean;
  watermark: boolean;
  licenseId?: string;
}

export const WATERMARK_TEXT =
  'The Coloring Book Edit · Free personal use · Commercial license available';

/** Read the stored license code, if any. Returns null when absent/unreadable. */
export function getStoredLicenseCode(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { code?: unknown };
      if (parsed && typeof parsed.code === 'string' && parsed.code.trim()) return parsed.code.trim();
      return null;
    } catch {
      // Tolerate a plain-string stored value.
      const trimmed = raw.trim();
      return trimmed.length >= 8 ? trimmed : null;
    }
  } catch {
    return null;
  }
}

/**
 * Ask the server whether this download is licensed and whether the
 * free-use watermark strip should be drawn. Never throws.
 */
export async function authorizeDownload(kind: DownloadKind): Promise<DownloadAuthorization> {
  const storedCode = getStoredLicenseCode();
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
    let res: Response;
    try {
      res = await fetch('/api/license/download-authorize', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: storedCode ?? undefined, kind }),
        signal: controller?.signal,
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) throw new Error(`download-authorize ${res.status}`);
    const data = (await res.json()) as { licensed?: unknown; watermark?: unknown; licenseId?: unknown };
    return {
      licensed: data.licensed === true,
      watermark: data.watermark === true,
      licenseId: typeof data.licenseId === 'string' ? data.licenseId : undefined,
    };
  } catch {
    // Fail-safe: watermark only when no code is stored (see header).
    return { licensed: false, watermark: !storedCode };
  }
}

/**
 * Draw the free-use strip along the bottom edge of a canvas:
 * translucent white band, hairline top border, centered text.
 * The strip covers only the bottom ~5% so the artwork itself
 * stays fully usable for personal printing.
 */
export function drawWatermarkStrip(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  if (!ctx || w <= 0 || h <= 0) return;
  const stripH = Math.min(90, Math.max(30, h * 0.05));
  const y = h - stripH;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(0, y, w, stripH);
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.fillRect(0, y, w, Math.max(1, Math.round(stripH * 0.03)));
  let fontSize = stripH * 0.42;
  ctx.font = `600 ${fontSize}px Arial, Helvetica, sans-serif`;
  const maxTextW = w * 0.94;
  const measured = ctx.measureText(WATERMARK_TEXT).width;
  if (measured > maxTextW && measured > 0) {
    fontSize = Math.max(9, fontSize * (maxTextW / measured));
    ctx.font = `600 ${fontSize}px Arial, Helvetica, sans-serif`;
  }
  ctx.fillStyle = '#555555';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(WATERMARK_TEXT, w / 2, y + stripH / 2);
  ctx.restore();
}
