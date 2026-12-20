/**
 * Build the free printable lead-magnet pack (2026-12-19, email
 * collection system): public/free-coloring-pages-pack.pdf
 *
 * US Letter (612x792 pt), cover page + 10 design pages. Designs are
 * the site's own original SVG line art from lib/coloring-game/
 * pages.json (same library as the Play & Color game and the
 * printable hub), rasterized at 300 DPI and laid out with pdf-lib.
 *
 * Runs as part of `npm run build` (2026-12-20): the PDF is a
 * binary that cannot ride the GitHub text push, so the build
 * regenerates it from pages.json on every deploy.
 * @resvg/resvg-js is a build dependency (RESVG_PATH override and
 * the /tmp/pdftools fallback remain for local experiments).
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const require = createRequire(import.meta.url);
let Resvg;
try {
  ({ Resvg } = require(process.env.RESVG_PATH || '@resvg/resvg-js'));
} catch {
  ({ Resvg } = require('/tmp/pdftools/node_modules/@resvg/resvg-js'));
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'lib/coloring-game/pages.json'), 'utf8'));

// Ten varied, detailed designs: Capybara x2, Animals x4, Flowers x3,
// plus one detailed animal showpiece (Zebra, 61 regions).
const PICKS = [
  'capybara-pond', 'capybara-garden',
  'cat-yarn', 'owl-night', 'elephant-tree', 'butterfly-garden', 'zebra-stripes',
  'sunflower-bee', 'daisy-garden', 'rainbow-garden',
];
const bySlug = new Map(data.pages.map((p) => [p.slug, p]));
const designs = PICKS.map((slug) => {
  const page = bySlug.get(slug);
  if (!page) throw new Error(`design not found in pages.json: ${slug}`);
  return page;
});

const PAGE_W = 612; // US Letter
const PAGE_H = 792;
const MARGIN = 36;
const FOREST = rgb(0.15, 0.24, 0.19);
const GOLD = rgb(0.72, 0.58, 0.30);
const INK = rgb(0.13, 0.13, 0.13);
const MUTED = rgb(0.42, 0.42, 0.42);

// The bundled game SVGs carry duplicate attributes on some elements
// (e.g. stroke-width twice), which browsers tolerate but strict XML
// parsers reject. Dedupe attributes per tag, keeping the last value
// (the same one browsers apply).
function dedupeAttrs(svgInner) {
  return svgInner.replace(/<([a-zA-Z][\w-]*)((?:\s+[\w-]+="[^"]*")+)\s*(\/?)>/g, (m, tag, attrs, close) => {
    const seen = new Map();
    for (const [, name, value] of attrs.matchAll(/([\w-]+)="([^"]*)"/g)) seen.set(name, value);
    const rebuilt = [...seen.entries()].map(([n, v]) => ` ${n}="${v}"`).join('');
    return `<${tag}${rebuilt}${close ? '/' : ''}>`;
  });
}

function renderPng(svgInner, widthPx) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">${dedupeAttrs(svgInner)}</svg>`;
  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: widthPx }, background: 'white' });
  return resvg.render().asPng();
}

const pdf = await PDFDocument.create();
pdf.setTitle('Free Coloring Pages Pack — The Coloring Book Edit');
pdf.setAuthor('The Coloring Book Edit');
pdf.setSubject('10 free printable coloring pages (US Letter)');
const serif = await pdf.embedFont(StandardFonts.TimesRomanBold);
const sans = await pdf.embedFont(StandardFonts.Helvetica);
const sansBold = await pdf.embedFont(StandardFonts.HelveticaBold);

const centerText = (page, text, y, font, size, color = INK) => {
  const w = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: (PAGE_W - w) / 2, y, font, size, color });
};

// ---- Cover ----
{
  const page = pdf.addPage([PAGE_W, PAGE_H]);
  page.drawRectangle({ x: 0, y: PAGE_H - 150, width: PAGE_W, height: 150, color: FOREST });
  centerText(page, 'The Coloring Book Edit', PAGE_H - 84, serif, 30, rgb(1, 1, 1));
  centerText(page, 'Free Coloring Pages Pack', PAGE_H - 122, sans, 15, rgb(0.96, 0.93, 0.86));
  centerText(page, '10 printable coloring pages', PAGE_H - 196, serif, 26, FOREST);
  centerText(page, 'Capybaras, animals and garden flowers — ready to print on US Letter.', PAGE_H - 222, sans, 11.5, MUTED);
  // Preview strip: three designs side by side.
  const preview = [designs[0], designs[8], designs[4]];
  const pw = (PAGE_W - MARGIN * 2 - 16) / 3;
  const ph = pw * 0.75;
  for (let i = 0; i < preview.length; i++) {
    const img = await pdf.embedPng(renderPng(preview[i].svg, 900));
    page.drawImage(img, { x: MARGIN + i * (pw + 8), y: PAGE_H - 260 - ph, width: pw, height: ph });
  }
  let y = PAGE_H - 300 - ph;
  centerText(page, 'Print at 100% (Actual size) on US Letter paper.', y, sansBold, 12, FOREST); y -= 20;
  centerText(page, 'Colored pencils and markers both work well on these pages.', y, sans, 11, MUTED); y -= 34;
  centerText(page, 'Inside this pack:', y, sansBold, 12, FOREST); y -= 18;
  for (const d of designs) {
    centerText(page, d.title, y, sans, 11, INK); y -= 16;
  }
  y -= 10;
  centerText(page, 'Free for personal use. Please do not resell these pages.', y, sans, 10, MUTED); y -= 16;
  centerText(page, 'More free pages and our coloring game: the-coloring-book-edit.vercel.app', y, sans, 10, MUTED);
}

// ---- Design pages ----
for (let i = 0; i < designs.length; i++) {
  const d = designs[i];
  const page = pdf.addPage([PAGE_W, PAGE_H]);
  centerText(page, d.title, PAGE_H - 64, serif, 22, FOREST);
  centerText(page, `${d.category} · Page ${i + 1} of ${designs.length}`, PAGE_H - 86, sans, 10.5, MUTED);
  const imgW = PAGE_W - MARGIN * 2;
  const imgH = imgW * 0.75;
  const img = await pdf.embedPng(renderPng(d.svg, 2400)); // ~300 DPI at print size
  page.drawImage(img, { x: MARGIN, y: PAGE_H - 110 - imgH, width: imgW, height: imgH });
  centerText(page, 'The Coloring Book Edit — the-coloring-book-edit.vercel.app', 56, sans, 9.5, MUTED);
  centerText(page, 'Free for personal use · Print at 100% on US Letter', 42, sans, 9.5, MUTED);
}

const bytes = await pdf.save();
const out = join(root, 'public/free-coloring-pages-pack.pdf');
writeFileSync(out, bytes);
console.log(`Wrote ${out} (${bytes.length} bytes, ${pdf.getPageCount()} pages)`);
