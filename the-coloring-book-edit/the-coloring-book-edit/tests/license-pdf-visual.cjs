/**
 * License PDF visual evidence (2026-12-19, workstream C).
 *
 * Builds the sample certificate + licensed pack (capybara-face,
 * big-star, christmas-tree) plus an extras pack exercising <text>
 * regions, <g> transforms and multi-word text, and a full-catalog
 * pack from lib/coloring-game/pages.json (every real design must
 * parse and render). Pages are rasterized with pdftoppm into the
 * pack evidence folder for visual inspection (orientation, arcs,
 * cropping, line quality). Reference PNGs of the source SVGs are
 * screenshotted with Chromium when Playwright is available.
 *
 * Run: NODE_PATH=~/workspace/ff-tests/node_modules node tests/license-pdf-visual.cjs
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const EVIDENCE = path.join(
  process.env.HOME,
  'workspace/goals/the-coloring-book-edit-website/hidden_files/commercial-license-2026-12-19/evidence',
);
fs.mkdirSync(EVIDENCE, { recursive: true });

let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const seed = (name) => fs.readFileSync(path.join(ROOT, 'supabase/game-seed', name), 'utf8');

function renderPdf(pdfPath, prefix, firstPage, lastPage) {
  const args = ['-png', '-r', '110'];
  if (firstPage) args.push('-f', String(firstPage));
  if (lastPage) args.push('-l', String(lastPage));
  args.push(pdfPath, path.join(EVIDENCE, prefix));
  execFileSync('pdftoppm', args, { stdio: 'pipe' });
  const re = new RegExp(`^${prefix}-\\d+\\.png$`);
  return fs.readdirSync(EVIDENCE).filter((f) => re.test(f)).sort();
}

async function referenceShots(slugs) {
  let chromium;
  try {
    ({ chromium } = require('playwright'));
  } catch {
    console.log('SKIP  reference SVG screenshots (playwright not on NODE_PATH)');
    return;
  }
  const browser = await chromium.launch({ executablePath: '/opt/hatch/bin/hatch-chromium-sandbox', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  for (const slug of slugs) {
    const svgPath = path.join(ROOT, 'supabase/game-seed', `${slug}.svg`);
    if (!fs.existsSync(svgPath)) continue;
    // Render the way the game does (HTML innerHTML), not as an XML
    // document: seed SVGs carry duplicate attributes that strict
    // XML parsing rejects but HTML parsing resolves first-wins.
    const markup = fs.readFileSync(svgPath, 'utf8');
    await page.setContent('<!doctype html><html><body style="margin:0"><div id="art"></div></body></html>');
    await page.evaluate((svg) => {
      const host = document.getElementById('art');
      host.innerHTML = svg;
      const el = host.querySelector('svg');
      if (el) { el.setAttribute('width', '800'); el.setAttribute('height', '600'); }
    }, markup);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(EVIDENCE, `ref-${slug}.png`) });
  }
  await browser.close();
  console.log('PASS  reference SVG screenshots written');
}

(async () => {
  const { buildCertificate, buildLicensedPack } = await import('../lib/license/pdf.ts');
  const { PDFDocument } = await import('pdf-lib');

  const buyer = { buyerName: 'Test Buyer', licenseId: 'CBE-2026-TEST01' };

  /* ---- certificate ---- */
  const certBytes = await buildCertificate({
    ...buyer,
    buyerEmail: 'buyer-test@example.com',
    issuedAtISO: '2026-12-19T10:00:00.000Z',
    siteName: 'The Coloring Book Edit',
  });
  const certPath = path.join(EVIDENCE, 'sample-certificate.pdf');
  fs.writeFileSync(certPath, certBytes);
  check('certificate PDF written', certBytes.length > 2000, `${certBytes.length} bytes`);
  const certPngs = renderPdf(certPath, 'cert');
  check('certificate rendered to PNG', certPngs.length === 1, certPngs.join(','));

  /* ---- required 3-design sample pack ---- */
  const sample = [
    { title: 'Capybara Face', svg: seed('capybara-face.svg') },
    { title: 'Big Star', svg: seed('big-star.svg') },
    { title: 'Christmas Tree', svg: seed('christmas-tree.svg') },
  ];
  const packBytes = await buildLicensedPack({ designs: sample, ...buyer });
  const packPath = path.join(EVIDENCE, 'sample-licensed-pack.pdf');
  fs.writeFileSync(packPath, packBytes);
  const packDoc = await PDFDocument.load(packBytes);
  check('sample pack has 4 pages', packDoc.getPageCount() === 4, `${packBytes.length} bytes`);
  const packPngs = renderPdf(packPath, 'pack');
  check('sample pack rendered to PNGs', packPngs.length === 4, packPngs.join(','));

  /* ---- extras: text regions, g transforms, multi-word text ---- */
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'lib/coloring-game/pages.json'), 'utf8'));
  const bySlug = Object.fromEntries(catalog.pages.map((p) => [p.slug, p]));
  const extras = [
    { title: 'Letter A — Apple', svg: seed('letter-a-apple.svg') },
    { title: 'Capybara Pond', svg: seed('capybara-pond.svg') },
    { title: bySlug['first-words'].title, svg: bySlug['first-words'].svg },
    { title: bySlug['number-10-stars'].title, svg: bySlug['number-10-stars'].svg },
  ];
  const extrasBytes = await buildLicensedPack({ designs: extras, ...buyer });
  const extrasPath = path.join(EVIDENCE, 'extras-licensed-pack.pdf');
  fs.writeFileSync(extrasPath, extrasBytes);
  const extrasPngs = renderPdf(extrasPath, 'extras');
  check('extras pack rendered to PNGs', extrasPngs.length === 5, extrasPngs.join(','));

  /* ---- full catalog smoke: every real design parses + renders ---- */
  const allDesigns = catalog.pages.map((p) => ({ title: p.title, svg: p.svg }));
  const started = Date.now();
  const fullBytes = await buildLicensedPack({ designs: allDesigns, ...buyer });
  const elapsed = Date.now() - started;
  const fullPath = path.join(EVIDENCE, 'full-catalog-pack.pdf');
  fs.writeFileSync(fullPath, fullBytes);
  const fullDoc = await PDFDocument.load(fullBytes);
  check(
    `full catalog pack builds (${allDesigns.length} designs)`,
    fullDoc.getPageCount() === allDesigns.length + 1,
    `${fullBytes.length} bytes in ${elapsed}ms`,
  );
  // Spot-render: a rotate() page (capybara-garden, design idx 6 -> page 8)
  // and a complex late-catalog page.
  const spot1 = renderPdf(fullPath, 'full-rotate', 8, 8);
  const spot2 = renderPdf(fullPath, 'full-letter-m', 141, 141);
  check('full catalog spot pages rendered', spot1.length === 1 && spot2.length === 1, [...spot1, ...spot2].join(','));

  await referenceShots(['capybara-face', 'big-star', 'christmas-tree', 'letter-a-apple', 'capybara-pond']);

  console.log(`\nTOTAL: ${pass} PASS, ${fail} FAIL`);
  console.log('Evidence dir:', EVIDENCE);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
