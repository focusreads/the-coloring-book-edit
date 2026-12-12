'use client';
/**
 * Admin image upload compression (perf fix 2026-12-12).
 * Uploads are stored as base64 data URLs in Supabase rows; uncompressed
 * artwork made articles ~6 MB and hoodies ~2.5 MB, causing 10-36 s page
 * loads and statement timeouts. New uploads are downscaled to max
 * 1200 px and re-encoded as JPEG (quality 0.82) in the browser before
 * saving — typically 100-250 KB instead of 1-2 MB. SVG/GIF pass through
 * unchanged (vector/animation), as does anything already small.
 */
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export async function compressImageFile(file: File): Promise<{ dataUrl: string; size: number; type: string }> {
  // Security (audit 2026-12-12): reject non-images, SVG (can carry script)
  // and oversized files before reading them into memory/base64.
  if (!ALLOWED_TYPES.includes(file.type)) throw new Error('Only PNG, JPEG, WebP or GIF images are allowed.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Image is too large (max 8 MB).');
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.readAsDataURL(file);
  });
  if (file.type === 'image/gif' || file.size < 180_000) {
    return { dataUrl: raw, size: file.size, type: file.type };
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not decode the image.'));
      i.src = raw;
    });
    const MAX = 1200;
    const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return { dataUrl: raw, size: file.size, type: file.type };
    ctx.fillStyle = '#ffffff'; // JPEG has no transparency; artwork sits on ivory/white cards
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const size = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
    return size < file.size ? { dataUrl, size, type: 'image/jpeg' } : { dataUrl: raw, size: file.size, type: file.type };
  } catch {
    return { dataUrl: raw, size: file.size, type: file.type };
  }
}
