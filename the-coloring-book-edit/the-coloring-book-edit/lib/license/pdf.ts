/**
 * Commercial License PDFs (2026-12-19, workstream C).
 *
 * buildCertificate: one-page US Letter portrait license certificate.
 * buildLicensedPack: cover page + one US Letter landscape page per
 * design, artwork drawn as real PDF vector paths (pdf-lib
 * drawSvgPath), so the pages print crisply at any size and stay
 * small. No watermark is drawn across licensed artwork; each design
 * page carries a small "Licensed to …" footer instead.
 *
 * SVG -> PDF conversion notes (verified visually, see
 * tests/license-pdf-visual.cjs and the pack evidence PNGs):
 * - pdf-lib drawSvgPath translates to (x, y) then scales (s, -s),
 *   i.e. it already flips the SVG y-down axis into PDF y-up space.
 *   Passing y = the PDF y of the artwork's top edge therefore
 *   renders the artwork upright and unmirrored.
 * - Shape elements (rect/line/circle/ellipse/polygon/polyline) are
 *   converted to path data; path data is normalized to absolute
 *   M/L/C/Z segments. Elliptical arcs (A/a) and quadratics (Q/q/T/t)
 *   are converted to cubic beziers here rather than relying on
 *   pdf-lib's arc parser, so arc flags packed without separators
 *   and reflected T control points are handled exactly per spec.
 * - Element and <g> transforms (translate/scale/rotate/matrix) are
 *   baked into the path coordinates; stroke widths are scaled by
 *   the transform's scale factor. <text> regions (the big letters
 *   and numbers) are drawn as outlined PDF text (white fill, dark
 *   outline) so they stay colorable.
 * - Duplicate attributes in the seed SVGs (e.g. two stroke-width
 *   values) resolve first-wins, matching how browsers parse them.
 *
 * Text uses pdf-lib standard fonts (Helvetica family + Courier for
 * the license id). Standard fonts cover the WinAnsi character set;
 * characters outside it (e.g. Bengali script in a buyer name) are
 * dropped by sanitizePdfText rather than crashing PDF generation.
 */
import {
  PDFDocument, StandardFonts, rgb, LineCapStyle, LineJoinStyle,
  pushGraphicsState, popGraphicsState, setLineJoin, setLineWidth,
  setStrokingRgbColor, setTextRenderingMode, TextRenderingMode,
  PDFName, PDFNull, PDFNumber, PDFString,
  type PDFFont, type PDFPage,
} from 'pdf-lib';

/* ============================== types ============================== */

export interface CertificateInput {
  buyerName: string;
  buyerEmail: string;
  licenseId: string;
  issuedAtISO: string;
  siteName: string;
  termsSummary?: string;
}

export interface LicensedDesign {
  title: string;
  svg: string;
}

export interface LicensedPackInput {
  designs: LicensedDesign[];
  licenseId: string;
  buyerName: string;
  /** Optional display date for the cover; defaults to today (UTC). */
  generatedAtISO?: string;
}

export interface RgbColor { r: number; g: number; b: number }

export interface SvgViewBox { minX: number; minY: number; width: number; height: number }

export interface PdfPathItem {
  kind: 'path';
  /** Normalized absolute M/L/C/Z path in SVG user units. */
  path: string;
  fill: RgbColor | null;
  stroke: RgbColor | null;
  /** Stroke width in SVG user units, transform scale applied. */
  strokeWidth: number;
}

export interface PdfTextItem {
  kind: 'text';
  text: string;
  /** Baseline anchor point in SVG user units, transform applied. */
  x: number;
  y: number;
  /** Font size in SVG user units, transform scale applied. */
  fontSize: number;
  bold: boolean;
  anchor: 'start' | 'middle' | 'end';
  fill: RgbColor | null;
  stroke: RgbColor | null;
  strokeWidth: number;
}

export type SvgDrawItem = PdfPathItem | PdfTextItem;

export interface ParsedSvgArtwork {
  viewBox: SvgViewBox;
  items: SvgDrawItem[];
}

type Seg =
  | { t: 'M' | 'L'; x: number; y: number }
  | { t: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { t: 'Z' };

/** Affine matrix [a,b,c,d,e,f]: x' = a*x + c*y + e, y' = b*x + d*y + f. */
type Mat = [number, number, number, number, number, number];

const INK: RgbColor = { r: 0.13, g: 0.16, b: 0.22 };
const TEAL: RgbColor = { r: 0.05, g: 0.45, b: 0.42 };
const GOLD: RgbColor = { r: 0.72, g: 0.53, b: 0.12 };
const GRAY: RgbColor = { r: 0.38, g: 0.41, b: 0.47 };
const STROKE_DARK: RgbColor = { r: 0.2, g: 0.2, b: 0.2 };
const WHITE: RgbColor = { r: 1, g: 1, b: 1 };

const LETTER_W = 612;
const LETTER_H = 792;
const DEFAULT_VIEWBOX: SvgViewBox = { minX: 0, minY: 0, width: 800, height: 600 };

/* ============================ text utils ============================ */

const WINANSI_EXTRA = new Set([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030,
  0x0160, 0x2039, 0x0152, 0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022,
  0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
]);

/** Keep only characters pdf-lib standard fonts can encode (WinAnsi). */
export function sanitizePdfText(text: string): string {
  let out = '';
  for (const ch of String(text ?? '')) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp === 0x0a || cp === 0x0d || cp === 0x09) { out += ' '; continue; }
    if ((cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || WINANSI_EXTRA.has(cp)) out += ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function wrapLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = sanitizePdfText(text).split(' ').filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(trial, size) <= maxWidth || !line) line = trial;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

function fitSize(text: string, font: PDFFont, startSize: number, maxWidth: number, minSize = 7): number {
  let size = startSize;
  while (size > minSize && font.widthOfTextAtSize(text, size) > maxWidth) size -= 0.5;
  return size;
}

function drawCentered(page: PDFPage, text: string, opts: {
  y: number; font: PDFFont; size: number; color: RgbColor; centerX?: number; maxWidth?: number;
}): void {
  const clean = sanitizePdfText(text);
  if (!clean) return;
  const pageW = page.getSize().width;
  const size = opts.maxWidth ? fitSize(clean, opts.font, opts.size, opts.maxWidth) : opts.size;
  const w = opts.font.widthOfTextAtSize(clean, size);
  page.drawText(clean, {
    x: (opts.centerX ?? pageW / 2) - w / 2, y: opts.y, font: opts.font, size,
    color: rgb(opts.color.r, opts.color.g, opts.color.b),
  });
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return sanitizePdfText(iso);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

/* ============================ SVG parsing ============================ */

function parseAttrs(tagInner: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tagInner)) !== null) {
    const name = m[1].toLowerCase();
    if (!attrs.has(name)) attrs.set(name, m[2] ?? m[3] ?? ''); // first wins (browser behavior)
  }
  return attrs;
}

function styleProps(attrs: Map<string, string>): Map<string, string> {
  const props = new Map<string, string>();
  const style = attrs.get('style');
  if (!style) return props;
  for (const decl of style.split(';')) {
    const i = decl.indexOf(':');
    if (i > 0) props.set(decl.slice(0, i).trim().toLowerCase(), decl.slice(i + 1).trim());
  }
  return props;
}

function num(value: string | undefined, fallback = 0): number {
  if (value === undefined) return fallback;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
}

const NAMED_COLORS: Record<string, RgbColor> = {
  white: { r: 1, g: 1, b: 1 }, black: { r: 0, g: 0, b: 0 },
  red: { r: 1, g: 0, b: 0 }, green: { r: 0, g: 0.5, b: 0 }, blue: { r: 0, g: 0, b: 1 },
  gray: { r: 0.5, g: 0.5, b: 0.5 }, grey: { r: 0.5, g: 0.5, b: 0.5 },
};

/** Parse an SVG paint value. Returns null for none/transparent/unpaintable. */
export function parseSvgColor(value: string | undefined): RgbColor | null {
  if (value === undefined) return null;
  const v = value.trim().toLowerCase();
  if (!v || v === 'none' || v === 'transparent') return null;
  if (v.startsWith('url(')) return { ...WHITE }; // pattern fills only exist in live play; print as blank region
  const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const h = hex[1];
    if (h.length === 3) {
      return { r: parseInt(h[0] + h[0], 16) / 255, g: parseInt(h[1] + h[1], 16) / 255, b: parseInt(h[2] + h[2], 16) / 255 };
    }
    return { r: parseInt(h.slice(0, 2), 16) / 255, g: parseInt(h.slice(2, 4), 16) / 255, b: parseInt(h.slice(4, 6), 16) / 255 };
  }
  const fn = v.match(/^rgb\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*\)$/);
  if (fn) return { r: num(fn[1]) / 255, g: num(fn[2]) / 255, b: num(fn[3]) / 255 };
  return NAMED_COLORS[v] ? { ...NAMED_COLORS[v] } : null;
}

/* ------------------------- transforms ------------------------- */

const IDENTITY: Mat = [1, 0, 0, 1, 0, 0];

/** m1 ∘ m2 (m2 applies to the point first). */
function multiply(m1: Mat, m2: Mat): Mat {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMat(m: Mat, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

function matScale(m: Mat): number {
  const sx = Math.hypot(m[0], m[1]);
  const sy = Math.hypot(m[2], m[3]);
  return (sx + sy) / 2 || 1;
}

export function parseSvgTransform(value: string | undefined): Mat {
  if (!value) return [...IDENTITY] as Mat;
  let acc: Mat = [...IDENTITY] as Mat;
  const re = /([a-zA-Z]+)\(([^)]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value)) !== null) {
    const fn = m[1].toLowerCase();
    const args = m[2].split(/[\s,]+/).filter(Boolean).map((s) => parseFloat(s));
    let mat: Mat = [...IDENTITY] as Mat;
    if (fn === 'translate') mat = [1, 0, 0, 1, args[0] || 0, args[1] || 0];
    else if (fn === 'scale') mat = [args[0] ?? 1, 0, 0, args[1] ?? args[0] ?? 1, 0, 0];
    else if (fn === 'rotate') {
      const rad = ((args[0] || 0) * Math.PI) / 180;
      const cos = Math.cos(rad); const sin = Math.sin(rad);
      const rot: Mat = [cos, sin, -sin, cos, 0, 0];
      if (args.length >= 3) {
        mat = multiply(multiply([1, 0, 0, 1, args[1], args[2]], rot), [1, 0, 0, 1, -args[1], -args[2]]);
      } else mat = rot;
    } else if (fn === 'matrix' && args.length >= 6) {
      mat = [args[0], args[1], args[2], args[3], args[4], args[5]];
    } else if (fn === 'skewx') mat = [1, 0, Math.tan(((args[0] || 0) * Math.PI) / 180), 1, 0, 0];
    else if (fn === 'skewy') mat = [1, Math.tan(((args[0] || 0) * Math.PI) / 180), 0, 1, 0, 0];
    acc = multiply(acc, mat);
  }
  return acc;
}

/* ---------------------- path normalization ---------------------- */

const KAPPA = 0.5522847498307936;

function arcToCubics(
  x1: number, y1: number, rxIn: number, ryIn: number, angleDeg: number,
  largeArc: boolean, sweep: boolean, x2: number, y2: number,
): Seg[] {
  if ((x1 === x2 && y1 === y2) || rxIn === 0 || ryIn === 0) return [{ t: 'L', x: x2, y: y2 }];
  let rx = Math.abs(rxIn); let ry = Math.abs(ryIn);
  const phi = ((angleDeg % 360) * Math.PI) / 180;
  const cosPhi = Math.cos(phi); const sinPhi = Math.sin(phi);
  const dx = (x1 - x2) / 2; const dy = (y1 - y2) / 2;
  const x1p = cosPhi * dx + sinPhi * dy;
  const y1p = -sinPhi * dx + cosPhi * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) { const s = Math.sqrt(lambda); rx *= s; ry *= s; }
  const numC = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const denC = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = denC === 0 ? 0 : Math.sqrt(Math.max(0, numC / denC));
  if (largeArc === sweep) co = -co;
  const cxp = (co * rx * y1p) / ry;
  const cyp = (-co * ry * x1p) / rx;
  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;
  const angleOf = (ux: number, uy: number, vx: number, vy: number): number => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    let a = Math.acos(Math.min(1, Math.max(-1, dot / len)));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  };
  const theta1 = angleOf(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dTheta = angleOf((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
  if (sweep && dTheta < 0) dTheta += 2 * Math.PI;
  const segments = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI / 2)));
  const delta = dTheta / segments;
  const alpha = (4 / 3) * Math.tan(delta / 4);
  const pointAt = (theta: number): [number, number] => {
    const ex = rx * Math.cos(theta); const ey = ry * Math.sin(theta);
    return [cx + cosPhi * ex - sinPhi * ey, cy + sinPhi * ex + cosPhi * ey];
  };
  const derivAt = (theta: number): [number, number] => {
    const ex = -rx * Math.sin(theta); const ey = ry * Math.cos(theta);
    return [cosPhi * ex - sinPhi * ey, sinPhi * ex + cosPhi * ey];
  };
  const out: Seg[] = [];
  for (let i = 0; i < segments; i++) {
    const t1 = theta1 + i * delta;
    const t2 = t1 + delta;
    const [px1, py1] = pointAt(t1);
    const [px2, py2] = pointAt(t2);
    const [d1x, d1y] = derivAt(t1);
    const [d2x, d2y] = derivAt(t2);
    out.push({
      t: 'C',
      x1: px1 + alpha * d1x, y1: py1 + alpha * d1y,
      x2: px2 - alpha * d2x, y2: py2 - alpha * d2y,
      x: i === segments - 1 ? x2 : px2, y: i === segments - 1 ? y2 : py2,
    });
  }
  return out;
}

function quadToCubic(x0: number, y0: number, qx: number, qy: number, x: number, y: number): Seg {
  return {
    t: 'C',
    x1: x0 + (2 / 3) * (qx - x0), y1: y0 + (2 / 3) * (qy - y0),
    x2: x + (2 / 3) * (qx - x), y2: y + (2 / 3) * (qy - y),
    x, y,
  };
}

/**
 * Parse SVG path data into absolute M/L/C/Z segments.
 * Handles M L H V C S Q T A Z in absolute and relative forms,
 * implicit command repetition, and packed arc flags.
 */
export function parseSvgPathData(d: string): Seg[] {
  const segs: Seg[] = [];
  const s = String(d ?? '');
  let i = 0;
  const n = s.length;
  let cmd = '';
  let cx = 0; let cy = 0; // current point
  let sx = 0; let sy = 0; // subpath start
  let prevCubicCtrl: [number, number] | null = null;
  let prevQuadCtrl: [number, number] | null = null;
  let prevCmd = '';

  const skipSep = (): void => { while (i < n && /[\s,]/.test(s[i])) i++; };
  const readNumber = (): number | null => {
    skipSep();
    const m = /^[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const readFlag = (): boolean | null => {
    skipSep();
    if (s[i] === '0' || s[i] === '1') { const v = s[i] === '1'; i++; return v; }
    return null;
  };

  while (i < n) {
    skipSep();
    if (i >= n) break;
    if (/[a-zA-Z]/.test(s[i])) { cmd = s[i]; i++; }
    if (!cmd) break;
    const upper = cmd.toUpperCase();
    const rel = cmd === cmd.toLowerCase() && cmd !== cmd.toUpperCase();
    if (upper === 'Z') {
      segs.push({ t: 'Z' });
      cx = sx; cy = sy;
      prevCubicCtrl = null; prevQuadCtrl = null; prevCmd = 'Z';
      cmd = '';
      continue;
    }
    // One parameter group per iteration; loop repeats implicitly.
    let firstGroup = true;
    while (true) {
      const save = i;
      if (upper === 'M' || upper === 'L') {
        const x = readNumber(); const y = x === null ? null : readNumber();
        if (x === null || y === null) { i = save; break; }
        const ax = rel ? cx + x : x; const ay = rel ? cy + y : y;
        if (upper === 'M' && firstGroup) { segs.push({ t: 'M', x: ax, y: ay }); sx = ax; sy = ay; }
        else segs.push({ t: 'L', x: ax, y: ay });
        cx = ax; cy = ay;
        prevCubicCtrl = null; prevQuadCtrl = null;
      } else if (upper === 'H') {
        const x = readNumber(); if (x === null) { i = save; break; }
        cx = rel ? cx + x : x;
        segs.push({ t: 'L', x: cx, y: cy });
        prevCubicCtrl = null; prevQuadCtrl = null;
      } else if (upper === 'V') {
        const y = readNumber(); if (y === null) { i = save; break; }
        cy = rel ? cy + y : y;
        segs.push({ t: 'L', x: cx, y: cy });
        prevCubicCtrl = null; prevQuadCtrl = null;
      } else if (upper === 'C') {
        const v = [readNumber(), readNumber(), readNumber(), readNumber(), readNumber(), readNumber()];
        if (v.some((x) => x === null)) { i = save; break; }
        const [a, b, c, e, f, g] = v as number[];
        const seg: Seg = rel
          ? { t: 'C', x1: cx + a, y1: cy + b, x2: cx + c, y2: cy + e, x: cx + f, y: cy + g }
          : { t: 'C', x1: a, y1: b, x2: c, y2: e, x: f, y: g };
        segs.push(seg);
        if (seg.t === 'C') { prevCubicCtrl = [seg.x2, seg.y2]; cx = seg.x; cy = seg.y; }
        prevQuadCtrl = null;
      } else if (upper === 'S') {
        const v = [readNumber(), readNumber(), readNumber(), readNumber()];
        if (v.some((x) => x === null)) { i = save; break; }
        const [a, b, f, g] = v as number[];
        const x1: number = prevCubicCtrl ? 2 * cx - prevCubicCtrl[0] : cx;
        const y1: number = prevCubicCtrl ? 2 * cy - prevCubicCtrl[1] : cy;
        const seg: Seg = rel
          ? { t: 'C', x1, y1, x2: cx + a, y2: cy + b, x: cx + f, y: cy + g }
          : { t: 'C', x1, y1, x2: a, y2: b, x: f, y: g };
        segs.push(seg);
        if (seg.t === 'C') { prevCubicCtrl = [seg.x2, seg.y2]; cx = seg.x; cy = seg.y; }
        prevQuadCtrl = null;
      } else if (upper === 'Q') {
        const v = [readNumber(), readNumber(), readNumber(), readNumber()];
        if (v.some((x) => x === null)) { i = save; break; }
        const [a, b, f, g] = v as number[];
        const qx = rel ? cx + a : a; const qy = rel ? cy + b : b;
        const x = rel ? cx + f : f; const y = rel ? cy + g : g;
        segs.push(quadToCubic(cx, cy, qx, qy, x, y));
        prevQuadCtrl = [qx, qy]; prevCubicCtrl = null;
        cx = x; cy = y;
      } else if (upper === 'T') {
        const v = [readNumber(), readNumber()];
        if (v.some((x) => x === null)) { i = save; break; }
        const [f, g] = v as number[];
        const qx: number = prevQuadCtrl ? 2 * cx - prevQuadCtrl[0] : cx;
        const qy: number = prevQuadCtrl ? 2 * cy - prevQuadCtrl[1] : cy;
        const x = rel ? cx + f : f; const y = rel ? cy + g : g;
        segs.push(quadToCubic(cx, cy, qx, qy, x, y));
        prevQuadCtrl = [qx, qy]; prevCubicCtrl = null;
        cx = x; cy = y;
      } else if (upper === 'A') {
        const rx = readNumber(); const ry = rx === null ? null : readNumber();
        const rot = ry === null ? null : readNumber();
        const large = rot === null ? null : readFlag();
        const sweep = large === null ? null : readFlag();
        const x = sweep === null ? null : readNumber();
        const y = x === null ? null : readNumber();
        if (rx === null || ry === null || rot === null || large === null || sweep === null || x === null || y === null) { i = save; break; }
        const ax = rel ? cx + x : x; const ay = rel ? cy + y : y;
        segs.push(...arcToCubics(cx, cy, rx, ry, rot, large, sweep, ax, ay));
        prevCubicCtrl = null; prevQuadCtrl = null;
        cx = ax; cy = ay;
      } else {
        break;
      }
      firstGroup = false;
      prevCmd = upper;
      // Continue only if another number follows (implicit repetition).
      const peekSave = i;
      skipSep();
      if (i >= n || /[a-zA-Z]/.test(s[i])) { i = peekSave; break; }
    }
    void prevCmd;
  }
  return segs;
}

function fmt(v: number): string {
  const r = Math.round(v * 10000) / 10000;
  return Object.is(r, -0) ? '0' : String(r);
}

function segsToPath(segs: Seg[], mat: Mat): string {
  const parts: string[] = [];
  for (const seg of segs) {
    if (seg.t === 'M' || seg.t === 'L') {
      const [x, y] = applyMat(mat, seg.x, seg.y);
      parts.push(`${seg.t}${fmt(x)} ${fmt(y)}`);
    } else if (seg.t === 'C') {
      const [x1, y1] = applyMat(mat, seg.x1, seg.y1);
      const [x2, y2] = applyMat(mat, seg.x2, seg.y2);
      const [x, y] = applyMat(mat, seg.x, seg.y);
      parts.push(`C${fmt(x1)} ${fmt(y1)} ${fmt(x2)} ${fmt(y2)} ${fmt(x)} ${fmt(y)}`);
    } else parts.push('Z');
  }
  return parts.join(' ');
}

/** Normalize raw path data to an absolute M/L/C/Z string (arcs become cubics). */
export function normalizeSvgPath(d: string): string {
  return segsToPath(parseSvgPathData(d), IDENTITY);
}

/* ---------------------- shape -> segments ---------------------- */

export function rectToSegments(x: number, y: number, w: number, h: number, rxIn = 0, ryIn = 0): Seg[] {
  let rx = rxIn; let ry = ryIn;
  if (rx === 0 && ry !== 0) rx = ry;
  if (ry === 0 && rx !== 0) ry = rx;
  rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
  if (rx <= 0 || ry <= 0) {
    return [
      { t: 'M', x, y }, { t: 'L', x: x + w, y }, { t: 'L', x: x + w, y: y + h },
      { t: 'L', x, y: y + h }, { t: 'Z' },
    ];
  }
  const kx = rx * KAPPA; const ky = ry * KAPPA;
  return [
    { t: 'M', x: x + rx, y },
    { t: 'L', x: x + w - rx, y },
    { t: 'C', x1: x + w - rx + kx, y1: y, x2: x + w, y2: y + ry - ky, x: x + w, y: y + ry },
    { t: 'L', x: x + w, y: y + h - ry },
    { t: 'C', x1: x + w, y1: y + h - ry + ky, x2: x + w - rx + kx, y2: y + h, x: x + w - rx, y: y + h },
    { t: 'L', x: x + rx, y: y + h },
    { t: 'C', x1: x + rx - kx, y1: y + h, x2: x, y2: y + h - ry + ky, x, y: y + h - ry },
    { t: 'L', x, y: y + ry },
    { t: 'C', x1: x, y1: y + ry - ky, x2: x + rx - kx, y2: y, x: x + rx, y },
    { t: 'Z' },
  ];
}

export function ellipseToSegments(cx: number, cy: number, rx: number, ry: number): Seg[] {
  const kx = rx * KAPPA; const ky = ry * KAPPA;
  return [
    { t: 'M', x: cx + rx, y: cy },
    { t: 'C', x1: cx + rx, y1: cy + ky, x2: cx + kx, y2: cy + ry, x: cx, y: cy + ry },
    { t: 'C', x1: cx - kx, y1: cy + ry, x2: cx - rx, y2: cy + ky, x: cx - rx, y: cy },
    { t: 'C', x1: cx - rx, y1: cy - ky, x2: cx - kx, y2: cy - ry, x: cx, y: cy - ry },
    { t: 'C', x1: cx + kx, y1: cy - ry, x2: cx + rx, y2: cy - ky, x: cx + rx, y: cy },
    { t: 'Z' },
  ];
}

export function rectToPath(x: number, y: number, w: number, h: number, rx = 0, ry = 0): string {
  return segsToPath(rectToSegments(x, y, w, h, rx, ry), IDENTITY);
}

export function ellipseToPath(cx: number, cy: number, rx: number, ry: number): string {
  return segsToPath(ellipseToSegments(cx, cy, rx, ry), IDENTITY);
}

export function circleToPath(cx: number, cy: number, r: number): string {
  return ellipseToPath(cx, cy, r, r);
}

function parsePoints(points: string): [number, number][] {
  const nums = (points.match(/[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/g) ?? []).map(parseFloat);
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < nums.length; k += 2) out.push([nums[k], nums[k + 1]]);
  return out;
}

export function polygonToPath(points: string, close = true): string {
  const pts = parsePoints(points);
  if (pts.length === 0) return '';
  const segs: Seg[] = [{ t: 'M', x: pts[0][0], y: pts[0][1] }];
  for (let k = 1; k < pts.length; k++) segs.push({ t: 'L', x: pts[k][0], y: pts[k][1] });
  if (close) segs.push({ t: 'Z' });
  return segsToPath(segs, IDENTITY);
}

/* ---------------------- whole-SVG parsing ---------------------- */

interface PaintContext {
  mat: Mat;
  fill: string | undefined;
  stroke: string | undefined;
  strokeWidth: string | undefined;
}

function resolvePaint(
  attrs: Map<string, string>, style: Map<string, string>, ctx: PaintContext,
): { fill: RgbColor | null; stroke: RgbColor | null; strokeWidth: number } {
  const fillRaw = style.get('fill') ?? attrs.get('fill') ?? ctx.fill ?? '#000000';
  const strokeRaw = style.get('stroke') ?? attrs.get('stroke') ?? ctx.stroke;
  const swRaw = style.get('stroke-width') ?? attrs.get('stroke-width') ?? ctx.strokeWidth;
  const fill = parseSvgColor(fillRaw);
  const stroke = strokeRaw === undefined ? null : parseSvgColor(strokeRaw);
  const strokeWidth = stroke ? num(swRaw, 1) : 0;
  return { fill, stroke, strokeWidth };
}

/**
 * Parse a game SVG (full document or inner-markup fragment) into
 * drawable items in SVG user units. Defaults to the 800x600
 * viewBox when the markup carries none.
 */
export function parseSvgArtwork(svg: string): ParsedSvgArtwork {
  const source = String(svg ?? '');
  let viewBox: SvgViewBox = { ...DEFAULT_VIEWBOX };
  const items: SvgDrawItem[] = [];
  const stack: PaintContext[] = [{ mat: [...IDENTITY] as Mat, fill: undefined, stroke: undefined, strokeWidth: undefined }];
  let defsDepth = 0;

  const tagRe = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(source)) !== null) {
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    const selfClose = m[4] === '/';
    const attrs = parseAttrs(m[3] ?? '');
    const style = styleProps(attrs);
    const ctx = stack[stack.length - 1];

    if (tag === 'defs') { defsDepth = closing ? Math.max(0, defsDepth - 1) : defsDepth + (selfClose ? 0 : 1); continue; }
    if (defsDepth > 0) continue;

    if (tag === 'svg' && !closing) {
      const vb = (attrs.get('viewbox') ?? '').split(/[\s,]+/).filter(Boolean).map(parseFloat);
      if (vb.length === 4 && vb.every((v) => Number.isFinite(v)) && vb[2] > 0 && vb[3] > 0) {
        viewBox = { minX: vb[0], minY: vb[1], width: vb[2], height: vb[3] };
      } else {
        const w = num(attrs.get('width'), 0); const h = num(attrs.get('height'), 0);
        if (w > 0 && h > 0) viewBox = { minX: 0, minY: 0, width: w, height: h };
      }
      continue;
    }
    if (tag === 'g') {
      if (closing) { if (stack.length > 1) stack.pop(); }
      else if (!selfClose) {
        stack.push({
          mat: multiply(ctx.mat, parseSvgTransform(attrs.get('transform'))),
          fill: style.get('fill') ?? attrs.get('fill') ?? ctx.fill,
          stroke: style.get('stroke') ?? attrs.get('stroke') ?? ctx.stroke,
          strokeWidth: style.get('stroke-width') ?? attrs.get('stroke-width') ?? ctx.strokeWidth,
        });
      }
      continue;
    }
    if (closing) continue;

    const mat = multiply(ctx.mat, parseSvgTransform(attrs.get('transform')));
    const scaleF = matScale(mat);
    const paint = resolvePaint(attrs, style, ctx);
    const pushPath = (segs: Seg[]): void => {
      if (segs.length === 0) return;
      if (!paint.fill && !paint.stroke) return;
      items.push({
        kind: 'path',
        path: segsToPath(segs, mat),
        fill: paint.fill,
        stroke: paint.stroke,
        strokeWidth: paint.strokeWidth * scaleF,
      });
    };

    switch (tag) {
      case 'rect':
        pushPath(rectToSegments(num(attrs.get('x')), num(attrs.get('y')), num(attrs.get('width')), num(attrs.get('height')), num(attrs.get('rx')), num(attrs.get('ry'))));
        break;
      case 'circle': {
        const r = num(attrs.get('r'));
        if (r > 0) pushPath(ellipseToSegments(num(attrs.get('cx')), num(attrs.get('cy')), r, r));
        break;
      }
      case 'ellipse': {
        const rx = num(attrs.get('rx')); const ry = num(attrs.get('ry'));
        if (rx > 0 && ry > 0) pushPath(ellipseToSegments(num(attrs.get('cx')), num(attrs.get('cy')), rx, ry));
        break;
      }
      case 'line':
        pushPath([
          { t: 'M', x: num(attrs.get('x1')), y: num(attrs.get('y1')) },
          { t: 'L', x: num(attrs.get('x2')), y: num(attrs.get('y2')) },
        ]);
        break;
      case 'polygon': {
        const pts = parsePoints(attrs.get('points') ?? '');
        if (pts.length > 0) {
          const segs: Seg[] = [{ t: 'M', x: pts[0][0], y: pts[0][1] }];
          for (let k = 1; k < pts.length; k++) segs.push({ t: 'L', x: pts[k][0], y: pts[k][1] });
          segs.push({ t: 'Z' });
          pushPath(segs);
        }
        break;
      }
      case 'polyline': {
        const pts = parsePoints(attrs.get('points') ?? '');
        if (pts.length > 0) {
          const segs: Seg[] = [{ t: 'M', x: pts[0][0], y: pts[0][1] }];
          for (let k = 1; k < pts.length; k++) segs.push({ t: 'L', x: pts[k][0], y: pts[k][1] });
          pushPath(segs);
        }
        break;
      }
      case 'path': {
        const d = attrs.get('d') ?? '';
        if (d.trim()) pushPath(parseSvgPathData(d));
        break;
      }
      case 'text': {
        let content = '';
        if (!selfClose) {
          const end = source.indexOf('</text>', tagRe.lastIndex);
          if (end >= 0) {
            content = source.slice(tagRe.lastIndex, end).replace(/<[^>]*>/g, '');
            tagRe.lastIndex = end;
          }
        }
        const text = content.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim();
        if (!text) break;
        const [tx, ty] = applyMat(mat, num(attrs.get('x')), num(attrs.get('y')));
        const weight = (style.get('font-weight') ?? attrs.get('font-weight') ?? '').toLowerCase();
        const anchorRaw = (style.get('text-anchor') ?? attrs.get('text-anchor') ?? 'start').toLowerCase();
        items.push({
          kind: 'text',
          text,
          x: tx, y: ty,
          fontSize: num(style.get('font-size') ?? attrs.get('font-size'), 16) * scaleF,
          bold: weight === 'bold' || parseInt(weight, 10) >= 600,
          anchor: anchorRaw === 'middle' ? 'middle' : anchorRaw === 'end' ? 'end' : 'start',
          fill: paint.fill,
          stroke: paint.stroke,
          strokeWidth: paint.strokeWidth * scaleF,
        });
        break;
      }
      default:
        break;
    }
  }
  return { viewBox, items };
}

/* ============================ PDF drawing ============================ */

interface Fonts { regular: PDFFont; bold: PDFFont; oblique: PDFFont; mono: PDFFont }

async function loadFonts(doc: PDFDocument): Promise<Fonts> {
  return {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    oblique: await doc.embedFont(StandardFonts.HelveticaOblique),
    mono: await doc.embedFont(StandardFonts.CourierBold),
  };
}

function drawArtwork(
  page: PDFPage, artwork: ParsedSvgArtwork, fonts: Fonts,
  area: { x: number; yTop: number; width: number; height: number },
): void {
  const { viewBox, items } = artwork;
  const scale = Math.min(area.width / viewBox.width, area.height / viewBox.height);
  const artW = viewBox.width * scale;
  const artH = viewBox.height * scale;
  const x0 = area.x + (area.width - artW) / 2;
  const yTop = area.yTop - (area.height - artH) / 2;
  // drawSvgPath maps (sx, sy) -> (x + scale*sx, y - scale*sy).
  const ox = x0 - scale * viewBox.minX;
  const oy = yTop + scale * viewBox.minY;

  page.pushOperators(setLineJoin(LineJoinStyle.Round));
  for (const item of items) {
    if (item.kind === 'path') {
      const hasStroke = item.stroke !== null && item.strokeWidth > 0;
      if (!item.fill && !hasStroke) continue;
      page.drawSvgPath(item.path, {
        x: ox, y: oy, scale,
        color: item.fill ? rgb(item.fill.r, item.fill.g, item.fill.b) : undefined,
        borderColor: hasStroke && item.stroke ? rgb(item.stroke.r, item.stroke.g, item.stroke.b) : undefined,
        borderWidth: hasStroke ? item.strokeWidth * scale : 0,
        borderLineCap: LineCapStyle.Round,
      });
    } else {
      const clean = sanitizePdfText(item.text);
      if (!clean) continue;
      const font = item.bold ? fonts.bold : fonts.regular;
      const size = Math.max(1, item.fontSize * scale);
      const w = font.widthOfTextAtSize(clean, size);
      let tx = ox + scale * item.x;
      if (item.anchor === 'middle') tx -= w / 2;
      else if (item.anchor === 'end') tx -= w;
      const ty = oy - scale * item.y;
      const hasStroke = item.stroke !== null && item.strokeWidth > 0;
      if (hasStroke && item.stroke) {
        // Outline pass, then the fill pass below paints over the
        // inner half — exactly SVG paint-order:stroke, so the
        // visible outline is strokeWidth/2 outside the glyph.
        page.pushOperators(
          pushGraphicsState(),
          setStrokingRgbColor(item.stroke.r, item.stroke.g, item.stroke.b),
          setLineWidth(item.strokeWidth * scale),
          setTextRenderingMode(TextRenderingMode.Outline),
        );
        page.drawText(clean, { x: tx, y: ty, font, size, color: rgb(1, 1, 1) });
        page.pushOperators(popGraphicsState());
      }
      if (item.fill) {
        page.drawText(clean, { x: tx, y: ty, font, size, color: rgb(item.fill.r, item.fill.g, item.fill.b) });
      } else if (!hasStroke) {
        page.drawText(clean, { x: tx, y: ty, font, size, color: rgb(STROKE_DARK.r, STROKE_DARK.g, STROKE_DARK.b) });
      }
    }
  }
}

function drawFrame(page: PDFPage, margin: number): void {
  const { width, height } = page.getSize();
  page.drawRectangle({
    x: margin, y: margin, width: width - margin * 2, height: height - margin * 2,
    borderColor: rgb(INK.r, INK.g, INK.b), borderWidth: 1.6,
  });
  page.drawRectangle({
    x: margin + 8, y: margin + 8, width: width - (margin + 8) * 2, height: height - (margin + 8) * 2,
    borderColor: rgb(GOLD.r, GOLD.g, GOLD.b), borderWidth: 0.7,
  });
}

function drawRuleWithDiamond(page: PDFPage, centerX: number, y: number, halfWidth: number): void {
  page.drawLine({
    start: { x: centerX - halfWidth, y }, end: { x: centerX + halfWidth, y },
    thickness: 1.1, color: rgb(GOLD.r, GOLD.g, GOLD.b),
  });
  page.drawSvgPath('M0 -5 L5 0 L0 5 L-5 0 Z', {
    x: centerX, y, color: rgb(GOLD.r, GOLD.g, GOLD.b),
  });
}

const DEFAULT_BULLETS = [
  'Print and sell physical products using the designs — coloring books, worksheets, activity packs, classroom materials, and merchandise.',
  'Use the designs in digital products you sell, such as printable packs and e-books, as part of a finished product.',
  'Color, resize, and combine the designs with your own work.',
];

const NOT_ALLOWED_NOTE =
  'Not allowed: selling, sharing, or giving away the raw design files on their own, claiming the designs as your own artwork, or suggesting that the site endorses your product.';

function certificateBullets(termsSummary: string | undefined): { bullets: string[]; intro: string } {
  const raw = String(termsSummary ?? '').trim();
  if (!raw) return { bullets: DEFAULT_BULLETS, intro: '' };
  const lines = raw.split(/\n+/).map((l) => l.replace(/^[\s•\-*·]+/, '').trim()).filter(Boolean);
  if (lines.length >= 2) return { bullets: lines.slice(0, 7), intro: '' };
  if (lines.length === 1) return { bullets: DEFAULT_BULLETS, intro: lines[0] };
  return { bullets: DEFAULT_BULLETS, intro: '' };
}

/* ============================ certificate ============================ */

export async function buildCertificate(input: CertificateInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonts = await loadFonts(doc);
  const page = doc.addPage([LETTER_W, LETTER_H]);
  const siteName = sanitizePdfText(input.siteName) || 'The Coloring Book Edit';
  const buyerName = sanitizePdfText(input.buyerName);
  const buyerEmail = sanitizePdfText(input.buyerEmail);
  const licenseId = sanitizePdfText(input.licenseId);
  const centerX = LETTER_W / 2;

  doc.setTitle(`Commercial License Certificate — ${licenseId}`);
  doc.setAuthor(siteName);
  doc.setSubject('Commercial license certificate');
  doc.setCreator(siteName);

  drawFrame(page, 36);

  drawCentered(page, siteName.toUpperCase(), { y: 706, font: fonts.bold, size: 11, color: TEAL, maxWidth: 480 });
  drawRuleWithDiamond(page, centerX, 690, 150);
  drawCentered(page, 'Commercial License Certificate', { y: 648, font: fonts.bold, size: 27, color: INK, maxWidth: 500 });
  drawCentered(page, 'This certificate confirms that', { y: 622, font: fonts.oblique, size: 12, color: GRAY });

  const displayName = buyerName || buyerEmail || 'Licensed buyer';
  drawCentered(page, displayName, { y: 588, font: fonts.bold, size: 23, color: INK, maxWidth: 480 });
  if (buyerName && buyerEmail) {
    drawCentered(page, buyerEmail, { y: 564, font: fonts.regular, size: 11.5, color: GRAY, maxWidth: 480 });
  }
  drawCentered(page, 'holds a commercial license for the coloring page designs of', { y: 538, font: fonts.regular, size: 11, color: GRAY });
  drawCentered(page, siteName, { y: 518, font: fonts.bold, size: 12.5, color: INK, maxWidth: 480 });

  // License ID box
  const boxW = 360; const boxH = 62; const boxX = centerX - boxW / 2; const boxY = 430;
  page.drawRectangle({
    x: boxX, y: boxY, width: boxW, height: boxH,
    color: rgb(0.95, 0.98, 0.97), borderColor: rgb(TEAL.r, TEAL.g, TEAL.b), borderWidth: 0.9,
  });
  drawCentered(page, 'LICENSE ID', { y: boxY + boxH - 18, font: fonts.bold, size: 8, color: TEAL });
  drawCentered(page, licenseId, { y: boxY + 16, font: fonts.mono, size: 17, color: INK, maxWidth: boxW - 24 });

  drawCentered(page, `Issued on ${formatDate(input.issuedAtISO)}`, { y: 404, font: fonts.regular, size: 11.5, color: INK });
  drawCentered(page, 'License type: Commercial  ·  Does not expire  ·  Covers one buyer (person or business)', {
    y: 384, font: fonts.regular, size: 9.5, color: GRAY, maxWidth: 480,
  });

  // What this license allows
  const { bullets, intro } = certificateBullets(input.termsSummary);
  const left = 84; const right = LETTER_W - 84;
  let cursor = 344;
  page.drawText('What this license allows', { x: left, y: cursor, font: fonts.bold, size: 13.5, color: rgb(TEAL.r, TEAL.g, TEAL.b) });
  page.drawLine({ start: { x: left, y: cursor - 8 }, end: { x: right, y: cursor - 8 }, thickness: 0.8, color: rgb(GOLD.r, GOLD.g, GOLD.b) });
  cursor -= 30;
  if (intro) {
    for (const line of wrapLines(intro, fonts.regular, 10.5, right - left)) {
      page.drawText(line, { x: left, y: cursor, font: fonts.regular, size: 10.5, color: rgb(INK.r, INK.g, INK.b) });
      cursor -= 15;
    }
    cursor -= 4;
  }
  let truncated = false;
  for (const bullet of bullets) {
    const lines = wrapLines(bullet, fonts.regular, 10.5, right - left - 18);
    if (cursor - lines.length * 15 < 150) { truncated = true; break; }
    page.drawText('•', { x: left + 2, y: cursor, font: fonts.bold, size: 10.5, color: rgb(GOLD.r, GOLD.g, GOLD.b) });
    for (const line of lines) {
      page.drawText(line, { x: left + 18, y: cursor, font: fonts.regular, size: 10.5, color: rgb(INK.r, INK.g, INK.b) });
      cursor -= 15;
    }
    cursor -= 5;
  }
  if (truncated) {
    page.drawText('See the full license terms on the website.', { x: left + 18, y: cursor, font: fonts.oblique, size: 9.5, color: rgb(GRAY.r, GRAY.g, GRAY.b) });
    cursor -= 20;
  }
  cursor -= 2;
  // The default note repeats restrictions a caller-supplied summary
  // already states, so it only appears with the default bullets.
  if (!intro) {
    for (const line of wrapLines(NOT_ALLOWED_NOTE, fonts.oblique, 9, right - left)) {
      page.drawText(line, { x: left, y: cursor, font: fonts.oblique, size: 9, color: rgb(GRAY.r, GRAY.g, GRAY.b) });
      cursor -= 12.5;
    }
  }

  if (cursor - 50 >= 132) {
    drawRuleWithDiamond(page, centerX, cursor - 26, 110);
    drawCentered(page, `Thank you for choosing ${siteName}`, {
      y: cursor - 50, font: fonts.oblique, size: 10.5, color: TEAL, maxWidth: 440,
    });
  }

  const keepLines = wrapLines(
    'Keep this certificate together with your license code as proof of purchase. If a payment is refunded or charged back, the license ends.',
    fonts.regular, 9, 440,
  );
  let keepY = 116;
  for (const line of keepLines) {
    drawCentered(page, line, { y: keepY, font: fonts.regular, size: 9, color: GRAY });
    keepY -= 12.5;
  }

  drawCentered(page, siteName, { y: 76, font: fonts.bold, size: 9, color: TEAL });
  drawCentered(page, `Commercial License · ${licenseId}`, { y: 60, font: fonts.regular, size: 8, color: GRAY, maxWidth: 480 });

  return doc.save({ useObjectStreams: false });
}

/* ============================ licensed pack ============================ */

const STAR_PATH = 'M0 -14 L3.3 -4.5 L13.3 -4.3 L5.4 1.7 L8.2 11.3 L0 5.6 L-8.2 11.3 L-5.4 1.7 L-13.3 -4.3 L-3.3 -4.5 Z';
const HEART_PATH = 'M0 12 C-14 2 -16 -6 -9 -11 C-4.5 -14 0 -11 0 -6 C0 -11 4.5 -14 9 -11 C16 -6 14 2 0 12 Z';

function packFooter(page: PDFPage, fonts: Fonts, buyerName: string, licenseId: string, pageNum: number, totalPages: number): void {
  const { width } = page.getSize();
  const left = sanitizePdfText(`Licensed to ${buyerName} · ${licenseId} · The Coloring Book Edit`);
  page.drawText(left, { x: 36, y: 26, font: fonts.regular, size: 8, color: rgb(GRAY.r, GRAY.g, GRAY.b) });
  const right = `Page ${pageNum} of ${totalPages}`;
  const w = fonts.regular.widthOfTextAtSize(right, 8);
  page.drawText(right, { x: width - 36 - w, y: 26, font: fonts.regular, size: 8, color: rgb(GRAY.r, GRAY.g, GRAY.b) });
}

/**
 * Add a PDF outline (bookmarks) so buyers can jump straight to a
 * design in a long pack: "Cover" plus one entry per design.
 */
function addPackOutline(doc: PDFDocument, entries: { title: string; page: PDFPage }[]): void {
  if (entries.length === 0) return;
  const context = doc.context;
  const outlineRef = context.nextRef();
  const itemRefs = entries.map(() => context.nextRef());
  entries.forEach((entry, idx) => {
    const dest = context.obj([entry.page.ref, PDFName.of('XYZ'), PDFNull, PDFNull, PDFNull]);
    const item = context.obj({
      Title: PDFString.of(sanitizePdfText(entry.title) || `Page ${idx + 1}`),
      Parent: outlineRef,
      Dest: dest,
    });
    if (idx > 0) item.set(PDFName.of('Prev'), itemRefs[idx - 1]);
    if (idx < entries.length - 1) item.set(PDFName.of('Next'), itemRefs[idx + 1]);
    context.assign(itemRefs[idx], item);
  });
  context.assign(outlineRef, context.obj({
    Type: PDFName.of('Outlines'),
    First: itemRefs[0],
    Last: itemRefs[itemRefs.length - 1],
    Count: PDFNumber.of(entries.length),
  }));
  doc.catalog.set(PDFName.of('Outlines'), outlineRef);
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
}

export async function buildLicensedPack(input: LicensedPackInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonts = await loadFonts(doc);
  const buyerName = sanitizePdfText(input.buyerName) || 'Licensed buyer';
  const licenseId = sanitizePdfText(input.licenseId);
  const designs = input.designs ?? [];
  const totalPages = designs.length + 1;
  const dateText = formatDate(input.generatedAtISO ?? new Date().toISOString());

  doc.setTitle(`Licensed Coloring Pages — ${licenseId}`);
  doc.setAuthor('The Coloring Book Edit');
  doc.setSubject(`Commercial license pack for ${buyerName}`);
  doc.setCreator('The Coloring Book Edit');

  /* ---- cover ---- */
  const cover = doc.addPage([LETTER_H, LETTER_W]);
  const centerX = LETTER_H / 2;
  drawFrame(cover, 36);
  drawCentered(cover, 'THE COLORING BOOK EDIT', { y: 536, font: fonts.bold, size: 11, color: TEAL });
  drawCentered(cover, 'Licensed Coloring Pages', { y: 492, font: fonts.bold, size: 34, color: INK, maxWidth: 640 });
  drawCentered(cover, 'Commercial License Pack', { y: 462, font: fonts.bold, size: 16, color: TEAL });
  drawRuleWithDiamond(cover, centerX, 440, 170);
  cover.drawSvgPath(STAR_PATH, { x: centerX - 44, y: 412, color: rgb(GOLD.r, GOLD.g, GOLD.b) });
  cover.drawSvgPath(HEART_PATH, { x: centerX, y: 412, color: rgb(TEAL.r, TEAL.g, TEAL.b) });
  cover.drawSvgPath(STAR_PATH, { x: centerX + 44, y: 412, color: rgb(GOLD.r, GOLD.g, GOLD.b) });

  const boxW = 430; const boxH = 118; const boxX = centerX - boxW / 2; const boxY = 262;
  cover.drawRectangle({
    x: boxX, y: boxY, width: boxW, height: boxH,
    color: rgb(0.95, 0.98, 0.97), borderColor: rgb(TEAL.r, TEAL.g, TEAL.b), borderWidth: 0.9,
  });
  const rows: [string, string, PDFFont][] = [
    ['License ID', licenseId, fonts.mono],
    ['Licensed to', buyerName, fonts.bold],
    ['Designs', `${designs.length} coloring pages`, fonts.regular],
    ['Generated', dateText, fonts.regular],
  ];
  let rowY = boxY + boxH - 28;
  for (const [label, value, font] of rows) {
    cover.drawText(label, { x: boxX + 24, y: rowY, font: fonts.bold, size: 9.5, color: rgb(TEAL.r, TEAL.g, TEAL.b) });
    const size = fitSize(sanitizePdfText(value), font, 11.5, boxW - 150);
    cover.drawText(sanitizePdfText(value), { x: boxX + 130, y: rowY, font, size, color: rgb(INK.r, INK.g, INK.b) });
    rowY -= 24;
  }

  const noteLines = wrapLines(
    'Print these pages and use the designs in products you sell. Keep your license certificate and code as proof of purchase. Please do not resell or share the raw design files.',
    fonts.regular, 9.5, 520,
  );
  let noteY = 230;
  for (const line of noteLines) {
    drawCentered(cover, line, { y: noteY, font: fonts.regular, size: 9.5, color: GRAY });
    noteY -= 13.5;
  }

  if (designs.length > 0 && designs.length <= 36) {
    drawCentered(cover, 'In this pack', { y: noteY - 8, font: fonts.bold, size: 11, color: TEAL });
    const cols = 3;
    const perCol = Math.ceil(designs.length / cols);
    const colW = 200;
    const startX = centerX - (cols * colW) / 2 + 10;
    let listY = noteY - 28;
    designs.forEach((design, idx) => {
      const col = Math.floor(idx / perCol);
      const row = idx % perCol;
      const title = sanitizePdfText(design.title) || `Design ${idx + 1}`;
      const size = fitSize(`${idx + 1}. ${title}`, fonts.regular, 8.5, colW - 16);
      cover.drawText(`${idx + 1}. ${title}`, {
        x: startX + col * colW, y: listY - row * 13, font: fonts.regular, size,
        color: rgb(INK.r, INK.g, INK.b),
      });
    });
  } else if (designs.length > 36) {
    drawCentered(cover, `This pack includes ${designs.length} designs — one design per page, in order.`, {
      y: noteY - 10, font: fonts.regular, size: 10, color: INK,
    });
  }
  drawRuleWithDiamond(cover, centerX, 104, 110);
  drawCentered(cover, 'Thank you for supporting independent coloring page design.', {
    y: 82, font: fonts.oblique, size: 10, color: TEAL, maxWidth: 520,
  });
  packFooter(cover, fonts, buyerName, licenseId, 1, totalPages);

  /* ---- design pages ---- */
  const outlineEntries: { title: string; page: PDFPage }[] = [{ title: 'Cover', page: cover }];
  designs.forEach((design, idx) => {
    const page = doc.addPage([LETTER_H, LETTER_W]);
    const artwork = parseSvgArtwork(design.svg);
    drawArtwork(page, artwork, fonts, { x: 48, yTop: 576, width: 696, height: 500 });
    const title = sanitizePdfText(design.title) || `Design ${idx + 1}`;
    drawCentered(page, title, { y: 52, font: fonts.bold, size: 15, color: INK, maxWidth: 696 });
    packFooter(page, fonts, buyerName, licenseId, idx + 2, totalPages);
    outlineEntries.push({ title, page });
  });
  addPackOutline(doc, outlineEntries);

  // Classic xref (no object streams) for widest reader/printer compatibility.
  return doc.save({ useObjectStreams: false });
}
