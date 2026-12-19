import paletteData from './color-twin-palettes.json';
import { BLANK_FILL, type GameSettings } from './game';

/**
 * Color Twin — side-by-side coloring sheets (sir's order 2026-12-19).
 *
 * One US Letter sheet, two panels of the same picture: the LEFT
 * panel is the fixed black-and-white line art, the RIGHT panel is
 * the child's editable coloring. The Generate button fills the
 * right panel with curated, subject-appropriate colors — prepared
 * and visually verified by hand, never AI-generated artwork (sir:
 * "কোন AI টাচ হবে না"). Each Generate press moves to a different
 * curated variation; hand-coloring stays free before and after.
 *
 * Palette data: color-twin-palettes.json maps each picture slug to
 * 5 variants (Natural, Bright Pop, Pastel Dream, Sunset Glow,
 * Candy Fun), each an array of hex fills in the game's region
 * order (querySelectorAll('.region') document order, text regions
 * included). Variants were rendered and visually verified picture
 * by picture before shipping (evidence: goal hidden_files
 * color-twin-build-2026-12-19).
 *
 * Owner control is zero-SQL: Color Twin settings ride inside the
 * existing site_settings 'gameSettings' JSON (enabled switch,
 * per-picture inclusion, per-picture variant switches).
 */

export type TwinOrientation = 'landscape' | 'portrait';

export const TWIN_VARIANT_NAMES = ['Natural', 'Bright Pop', 'Pastel Dream', 'Sunset Glow', 'Candy Fun'] as const;

/** US Letter at 600 DPI (sir's decision 2026-12-19: Letter only, no A4; 600 DPI render). */
export const LETTER_JPG_SIZE: Record<TwinOrientation, { width: number; height: number }> = {
  portrait: { width: 5100, height: 6600 },
  landscape: { width: 6600, height: 5100 },
};

interface TwinPaletteEntry { roles: string[]; variants: string[][] }
const PALETTES = paletteData as unknown as Record<string, TwinPaletteEntry>;

export const twinPaletteSlugs = (): string[] => Object.keys(PALETTES);

export function twinHasPalette(slug: string): boolean {
  return Boolean(PALETTES[slug]?.variants?.length);
}

/** Variant indices the owner has left switched on for a picture (default: all). */
export function twinEnabledVariants(slug: string, settings: GameSettings): number[] {
  const all = (PALETTES[slug]?.variants || []).map((_, i) => i);
  const chosen = settings.colorTwinVariants?.[slug];
  if (!Array.isArray(chosen) || !chosen.length) return all;
  const valid = chosen.filter((i) => Number.isInteger(i) && i >= 0 && i < all.length);
  return valid.length ? [...new Set(valid)].sort((a, b) => a - b) : all;
}

/** Is this picture included in Color Twin (palette exists + owner has not switched it off)? */
export function twinPictureIncluded(slug: string, settings: GameSettings): boolean {
  if (!settings.colorTwinEnabled) return false;
  if (!twinHasPalette(slug)) return false;
  return !(settings.colorTwinDisabledSlugs || []).includes(slug);
}

/**
 * Next Generate variation: cycles through the enabled variants so
 * consecutive presses always differ (sir: "প্রত্যেকটা জেনারেটে যাতে
 * আলাদা আলাদা রং হয়"). `current` is the variant index last
 * generated, or -1 before the first press.
 */
export function nextTwinVariant(current: number, enabled: number[]): number {
  if (!enabled.length) return 0;
  const pos = enabled.indexOf(current);
  return enabled[(pos + 1) % enabled.length];
}

/** Region fills for one Generate press, as the game's fills record. */
export function twinVariantFills(slug: string, variant: number): Record<number, string> {
  const entry = PALETTES[slug];
  if (!entry) return {};
  const fills = entry.variants[variant] || entry.variants[0] || [];
  const out: Record<number, string> = {};
  // Pure white is the game's "not colored yet" marker, so curated
  // whites (clouds, snow, a snowman) use an imperceptibly off-white
  // tint — they look white and print white, but count as colored.
  fills.forEach((hex, i) => { out[i] = hex.toLowerCase() === BLANK_FILL ? '#fcfdff' : hex; });
  return out;
}

/* ---------------- sheet rendering (download JPG) ---------------- */

const REGION_RE = /<(rect|circle|ellipse|path|polygon|polyline|text)\b[^>]*?class="region"[^>]*?\/?>/g;

/** Pattern tokens (pattern:dots:#hex) become real SVG pattern defs. */
function patternDef(pid: string, hex: string): string {
  const id = `ct-pat-${pid}-${hex.replace('#', '')}`;
  if (pid === 'dots') return `<pattern id="${id}" width="26" height="26" patternUnits="userSpaceOnUse"><rect width="26" height="26" fill="${hex}"/><circle cx="7" cy="7" r="4" fill="#ffffff" opacity="0.55"/><circle cx="20" cy="20" r="4" fill="#ffffff" opacity="0.55"/></pattern>`;
  if (pid === 'stripes') return `<pattern id="${id}" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="24" height="24" fill="${hex}"/><rect width="9" height="24" fill="#ffffff" opacity="0.45"/></pattern>`;
  if (pid === 'stars') return `<pattern id="${id}" width="34" height="34" patternUnits="userSpaceOnUse"><rect width="34" height="34" fill="${hex}"/><path d="M17 6l3.2 7.2 7.8.8-5.8 5.3 1.6 7.7L17 23.2 10.2 27l1.6-7.7-5.8-5.3 7.8-.8z" fill="#ffffff" opacity="0.6"/></pattern>`;
  return `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="${hex}"/></pattern>`;
}

/**
 * Seed SVGs carry a few duplicate attributes (browsers tolerate
 * them in HTML, but an SVG loaded as an image must be strict XML).
 * Keep the first occurrence of each attribute — the same one the
 * browser uses — so the sheet rasterizes everywhere.
 */
export function dedupeSvgAttrs(svg: string): string {
  return svg.replace(/<([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"]*")+)(\s*\/?)>/g, (_m, tag, attrs, close) => {
    const seen = new Set<string>();
    const kept = (attrs as string).replace(/\s+([\w:-]+)="([^"]*)"/g, (a, name) => {
      if (seen.has(name)) return '';
      seen.add(name);
      return a;
    });
    return `<${tag}${kept}${close}>`;
  });
}

/** Return the SVG markup with region fills replaced (index order = document order). */
export function applyFillsToSvg(svg: string, fills: Record<number, string>): string {
  svg = dedupeSvgAttrs(svg);
  const defs = new Map<string, string>();
  const renderValue = (v: string): string => {
    if (!v.startsWith('pattern:')) return v;
    const [, pid, hex] = v.split(':');
    const id = `ct-pat-${pid}-${(hex || '#000000').replace('#', '')}`;
    if (!defs.has(id)) defs.set(id, patternDef(pid, hex || '#000000'));
    return `url(#${id})`;
  };
  let idx = -1;
  const out = svg.replace(REGION_RE, (el) => {
    idx += 1;
    const value = renderValue(fills[idx] || BLANK_FILL);
    if (/fill="[^"]*"/.test(el)) return el.replace(/fill="[^"]*"/, `fill="${value}"`);
    return el.replace(/\/?>$/, ` fill="${value}"/>`);
  });
  if (!defs.size) return out;
  return out.replace(/<svg[^>]*>/, (open) => `${open}<defs>${[...defs.values()].join('')}</defs>`);
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Build the full US Letter sheet as one SVG string, ready to
 * rasterize onto a 600-DPI canvas for the JPG download. The left
 * panel is always pure black-and-white; the right panel carries
 * the child's colors (or blank for the print-at-home sheet).
 * Landscape keeps the panels side by side; portrait stacks them
 * so each panel stays large on the page.
 */
export function buildTwinSheetSvg(opts: {
  svg: string;
  fills: Record<number, string>;
  orientation: TwinOrientation;
  title: string;
  blank?: boolean;
}): string {
  const { width: W, height: H } = LETTER_JPG_SIZE[opts.orientation];
  const margin = 150;
  const titleH = 190;
  const gap = 90;
  const labelH = 84;
  const pad = 36;
  const footerH = 90;
  // Picture viewBox is 800x600. Panels hug the picture (small pad),
  // then the panel pair is centered on the sheet.
  const availW = opts.orientation === 'landscape' ? (W - margin * 2 - gap) / 2 - pad * 2 : W - margin * 2 - pad * 2;
  const availH = opts.orientation === 'landscape'
    ? H - margin * 2 - titleH - labelH - footerH - pad * 2
    : (H - margin * 2 - titleH - gap - labelH * 2 - footerH) / 2 - pad * 2;
  const scale = Math.min(availW / 800, availH / 600);
  const picW = 800 * scale;
  const picH = 600 * scale;
  const panelW = picW + pad * 2;
  const panelH = picH + pad * 2;
  const leftSvg = applyFillsToSvg(opts.svg, {});
  const rightSvg = opts.blank ? leftSvg : applyFillsToSvg(opts.svg, opts.fills);
  const panel = (inner: string, x: number, y: number, label: string) => `
    <g>
      <rect x="${x}" y="${y}" width="${panelW}" height="${panelH}" fill="#ffffff" stroke="#263D32" stroke-width="6"/>
      <svg x="${x + (panelW - picW) / 2}" y="${y + (panelH - picH) / 2}" width="${picW}" height="${picH}" viewBox="0 0 800 600">${inner}</svg>
      <text x="${x + panelW / 2}" y="${y + panelH + 62}" font-family="Arial, Helvetica, sans-serif" font-size="52" font-weight="700" fill="#263D32" text-anchor="middle">${escapeXml(label)}</text>
    </g>`;
  const blockW = opts.orientation === 'landscape' ? panelW * 2 + gap : panelW;
  const blockH = opts.orientation === 'landscape' ? panelH + labelH : panelH * 2 + labelH * 2 + gap;
  const leftX = (W - blockW) / 2;
  const leftY = margin + titleH + (H - margin * 2 - titleH - footerH - blockH) / 2;
  const rightX = opts.orientation === 'landscape' ? leftX + panelW + gap : leftX;
  const rightY = opts.orientation === 'landscape' ? leftY : leftY + panelH + labelH + gap;
  const innerOf = (s: string) => s.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${W / 2}" y="${margin + 84}" font-family="Arial, Helvetica, sans-serif" font-size="92" font-weight="900" fill="#263D32" text-anchor="middle">Color Twin — ${escapeXml(opts.title)}</text>
  <text x="${W / 2}" y="${margin + 152}" font-family="Arial, Helvetica, sans-serif" font-size="46" fill="#5A6B62" text-anchor="middle">The Coloring Book Edit · free printable coloring sheet</text>
  ${panel(innerOf(leftSvg), leftX, leftY, 'Color me')}
  ${panel(innerOf(rightSvg), rightX, rightY, opts.blank ? 'Color me too' : 'My colors')}
  <text x="${W / 2}" y="${H - margin + 40}" font-family="Arial, Helvetica, sans-serif" font-size="42" fill="#5A6B62" text-anchor="middle">thecoloringbookedit.vercel.app/play/color-twin</text>
</svg>`;
}
