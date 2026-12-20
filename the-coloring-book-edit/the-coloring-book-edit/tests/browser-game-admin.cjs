/**
 * Browser test (local mode, 2026-12-18): drives the real built site
 * at http://localhost:3100 with headless Chromium — game interactions
 * + Admin CRUD + 390px screenshots. Local mode persists Admin edits
 * to localStorage (Admin-side); the production Admin→public sync is
 * the Supabase path, verified live only after sir's SQL + deploy.
 * Run: NODE_PATH=~/workspace/ff-tests/node_modules node tests/browser-game-admin.cjs
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'http://localhost:3100';
const SHOTS = path.join(process.env.HOME, 'workspace/goals/the-coloring-book-edit-website/files/game-screenshots-2026-12-18');
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/hatch/bin/hatch-chromium-sandbox', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  // The sandbox Chromium cannot reach the host's localhost directly;
  // proxy same-origin requests through Node (FindFreelancer pattern).
  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    if (!url.startsWith(BASE)) return route.abort();
    try {
      const res = await fetch(url, {
        method: req.method(),
        headers: req.headers(),
        body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postDataBuffer() || undefined,
        redirect: 'manual',
      });
      const body = Buffer.from(await res.arrayBuffer());
      const headers = {};
      res.headers.forEach((v, k) => { if (!['content-encoding', 'transfer-encoding', 'content-length'].includes(k)) headers[k] = v; });
      await route.fulfill({ status: res.status, headers, body });
    } catch {
      await route.abort();
    }
  });

  // ---------- Game: grid ----------
  await page.goto(`${BASE}/play`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.cg-card');
  const cardCount = await page.locator('.cg-card').count();
  check('game grid shows 45 starter pictures', cardCount === 45, `count=${cardCount}`);
  const strip = await page.locator('.cg-progress-strip').innerText();
  check('progress strip starts at 0 stars / 0 stickers', /0 stars/.test(strip) && /0 stickers/.test(strip), strip.replace(/\n/g, ' '));
  await page.screenshot({ path: path.join(SHOTS, '01-game-grid-390.png') });

  await page.locator('.cg-tab', { hasText: /^Capybara/ }).click();
  await sleep(300);
  check('Capybara category filter shows 9', (await page.locator('.cg-card').count()) === 9);
  await page.locator('.cg-tab', { hasText: /^All$/ }).click();
  await page.locator('.cg-tab', { hasText: 'Ages 6-8' }).click();
  await sleep(300);
  const ageCount = await page.locator('.cg-card').count();
  check('Ages 6-8 filter shows 22', ageCount === 22, `count=${ageCount}`);
  await page.locator('.cg-tab', { hasText: 'Ages 3-5' }).click();
  await sleep(300);
  const youngCount = await page.locator('.cg-card').count();
  check('Ages 3-5 filter shows 7', youngCount === 7, `count=${youngCount}`);
  await page.locator('.cg-tab', { hasText: 'All ages' }).click();
  await sleep(300);

  // ---------- Game: color capybara-pond ----------
  await page.locator('.cg-card', { hasText: 'Capybara Swim Day' }).click();
  await page.waitForSelector('.cg-art .region');
  await sleep(500);
  const regionCount = await page.locator('.cg-art .region').count();
  check('coloring stage loads regions', regionCount === 26, `regions=${regionCount}`);
  await page.screenshot({ path: path.join(SHOTS, '02-coloring-stage-390.png') });

  await page.locator('.cg-art .region').first().click({ force: true });
  await sleep(200);
  const nonWhite = await page.locator('.cg-art .region').evaluateAll((els) => els.filter((e) => e.getAttribute('fill') !== '#ffffff').length);
  check('tap-to-fill colors a region', nonWhite === 1, `colored=${nonWhite}`);
  const prog = await page.locator('.cg-progress-text').innerText();
  check('progress counter updates', /1 of 26/.test(prog), prog);

  // Numbers mode
  await page.getByRole('button', { name: /Numbers/ }).click();
  await sleep(400);
  const numLabels = await page.locator('.cg-art text').count();
  check('color-by-number shows number labels', numLabels >= 20, `labels=${numLabels} (tiny regions unlabeled)`);
  await page.screenshot({ path: path.join(SHOTS, '03-numbers-mode-390.png') });
  // Fill a region with its matching number color: read region 1's number, tap that swatch, tap region.
  const targetNum = await page.locator('.cg-art text').nth(1).textContent();
  await page.locator('.cg-swatch-num', { hasText: new RegExp(`^${targetNum}$`) }).click();
  await page.locator('.cg-art .region').nth(1).click({ force: true });
  await sleep(200);
  const matched = await page.locator('.cg-progress-text').innerText();
  check('matching a number counts as matched', /[1-9]\d* number matches/.test(matched), matched);
  await page.getByRole('button', { name: 'Fill', exact: true }).click();

  // Paint-drag mode
  await page.getByRole('button', { name: 'Paint-drag', exact: true }).click();
  await sleep(200);
  await page.locator('.cg-art').scrollIntoViewIfNeeded();
  await sleep(300);
  const centers = await page.locator('.cg-art .region').evaluateAll((els) => els.slice(0, 12).map((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }));
  await page.mouse.move(centers[0].x, centers[0].y);
  await page.mouse.down();
  for (const c of centers.slice(1)) await page.mouse.move(c.x, c.y, { steps: 6 });
  await page.mouse.up();
  await sleep(300);
  const painted = await page.locator('.cg-progress-text').innerText();
  const paintedN = parseInt(painted.match(/(\d+) of/)[1], 10);
  check('paint-drag fills multiple regions', paintedN >= 3, painted);

  // Undo + Clear
  await page.getByRole('button', { name: /Undo/ }).click();
  await sleep(150);
  const afterUndo = parseInt((await page.locator('.cg-progress-text').innerText()).match(/(\d+) of/)[1], 10);
  check('undo reverts last fill', afterUndo === paintedN - 1, `${paintedN} -> ${afterUndo}`);
  await page.getByRole('button', { name: /Clear/ }).click();
  await sleep(150);
  const afterClear = await page.locator('.cg-progress-text').innerText();
  check('clear resets to 0', /^0 of/.test(afterClear), afterClear);

  // Surprise finish -> stars + sticker + gallery
  await page.getByRole('button', { name: /Surprise colors/ }).click();
  await page.waitForSelector('.cg-cheer');
  const cheer = await page.locator('.cg-cheer').innerText();
  check('finish celebration shows stars + sticker', /★/.test(cheer) && /sticker/i.test(cheer), cheer.replace(/\n/g, ' '));
  await page.screenshot({ path: path.join(SHOTS, '04-finish-cheer-390.png') });
  await page.locator('.cg-cheer').click();
  await sleep(400);
  const stillPainted = await page.locator('.cg-art .region').evaluateAll((els) => els.filter((e) => e.getAttribute('fill') !== '#ffffff').length);
  check('finished picture stays painted after celebration', stillPainted === 26, `painted=${stillPainted}`);
  await page.getByRole('button', { name: /All pictures/ }).click();
  await sleep(300);
  const strip2 = await page.locator('.cg-progress-strip').innerText();
  check('sticker recorded after finish', /1 stickers/.test(strip2) && /[1-3] stars/.test(strip2), strip2.replace(/\n/g, ' '));

  await page.locator('.cg-tab', { hasText: 'My Gallery' }).click();
  await sleep(300);
  check('gallery holds the finished picture', (await page.locator('.cg-gallery-card').count()) === 1);
  await page.screenshot({ path: path.join(SHOTS, '05-gallery-390.png') });
  await page.locator('.cg-gallery-card').getByRole('button', { name: /Color again/ }).click();
  await page.waitForSelector('.cg-art .region');
  await sleep(400);
  const restored = await page.locator('.cg-progress-text').innerText();
  check('Color again restores the finished fills', /26 of 26/.test(restored), restored);
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 8000 }),
    page.getByRole('button', { name: 'Save picture', exact: true }).click(),
  ]);
  check('Save picture downloads a PNG', /\.png$/i.test(download.suggestedFilename()), download.suggestedFilename());
  await page.getByRole('button', { name: 'All pictures' }).click();
  await sleep(300);
  await page.locator('.cg-tab', { hasText: /^Pictures$/ }).click();
  await sleep(300);

  // 9–12 pattern fill
  await page.locator('.cg-tab', { hasText: 'Ages 9-12' }).click();
  await sleep(300);
  await page.locator('.cg-card').first().click();
  await page.waitForSelector('.cg-art .region');
  await sleep(400);
  check('9–12 page shows pattern tools', await page.getByRole('button', { name: /Dots/ }).isVisible());
  await page.getByRole('button', { name: /Dots/ }).click();
  await page.locator('.cg-art').scrollIntoViewIfNeeded();
  await sleep(300);
  await page.evaluate(() => {
    const regions = document.querySelectorAll('.cg-art .region');
    [3, 5, 7].forEach((i) => {
      const r = regions[i].getBoundingClientRect();
      regions[i].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 1, isPrimary: true }));
    });
  });
  await sleep(200);
  const patCount = await page.locator('.cg-art .region').evaluateAll((els) => els.filter((e) => /^url\(#cg-pat-/.test(e.getAttribute('fill') || '')).length);
  check('pattern fill applies', patCount >= 1, `patterned=${patCount}`);
  await page.screenshot({ path: path.join(SHOTS, '06-pattern-fill-390.png') });
  await page.getByRole('button', { name: /All pictures/ }).click();
  await sleep(300);

  // Parent gate + shelf
  await page.getByRole('button', { name: /For parents/ }).click();
  await page.waitForSelector('.cg-gate');
  const gateText = await page.locator('.cg-gate').innerText();
  const m = gateText.match(/(\d+)\s*\+\s*(\d+)/);
  check('parent gate asks a math question', !!m, gateText.replace(/\n/g, ' ').slice(0, 80));
  await page.locator('.cg-gate input').fill('999');
  await page.locator('.cg-gate').getByRole('button', { name: /Open/ }).click();
  await sleep(200);
  check('wrong answer is rejected', await page.locator('.cg-gate-msg').isVisible());
  await page.locator('.cg-gate input').fill(String(parseInt(m[1], 10) + parseInt(m[2], 10)));
  await page.locator('.cg-gate').getByRole('button', { name: /Open/ }).click();
  await page.waitForSelector('.cg-shelf');
  const amazonHrefs = await page.locator('.cg-shelf a[href*="amazon.com"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  check('parent shelf Amazon links all carry the tag', amazonHrefs.length >= 3 && amazonHrefs.every((h) => h.includes('tag=thecoloring00-20')), `${amazonHrefs.length} links`);
  const bookHrefs = await page.locator('.cg-shelf a[href^="/books/"]').count();
  check('parent shelf links 5 live kids books', bookHrefs === 5, `count=${bookHrefs}`);
  await page.screenshot({ path: path.join(SHOTS, '07-parent-shelf-390.png') });

  // ---------- Admin: local gate ----------
  await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
  await sleep(800);
  const bodyText = await page.locator('body').innerText();
  if (/Create Your Admin Account/i.test(bodyText)) {
    await page.locator('#aemail').fill('test@example.com');
    await page.locator('#apass').fill('TestPass123');
    await page.locator('button[type="submit"]').click();
    await sleep(1500);
  } else if (/Admin Login/i.test(bodyText)) {
    await page.locator('#aemail').fill('test@example.com');
    await page.locator('#apass').fill('TestPass123');
    await page.locator('button[type="submit"]').click();
    await sleep(1500);
  }
  const afterGate = await page.locator('body').innerText();
  check('admin opens (local gate)', /Dashboard|Coloring Game/.test(afterGate));

  await page.getByRole('button', { name: /Coloring Game/ }).first().click();
  await sleep(600);
  const rows = await page.locator('table tbody tr').count();
  check('Admin Pictures lists 45 starter pictures', rows === 45, `rows=${rows}`);
  await page.screenshot({ path: path.join(SHOTS, '08-admin-pictures-390.png') });

  // Add a picture (SVG upload -> validation -> save)
  const testSvgPath = path.join(SHOTS, 'test-rocket.svg');
  fs.writeFileSync(testSvgPath, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">' +
    '<rect class="region" x="100" y="100" width="200" height="200" fill="#ffffff" stroke="#222" stroke-width="5"/>' +
    '<circle class="region" cx="500" cy="200" r="90" fill="#ffffff" stroke="#222" stroke-width="5"/>' +
    '<rect class="region" x="200" y="380" width="400" height="120" fill="#ffffff" stroke="#222" stroke-width="5"/></svg>');
  await page.getByRole('button', { name: '+ Add New Picture' }).click();
  await sleep(400);
  await page.getByLabel(/Picture Title/).fill('Test Rocket');
  await page.getByLabel('Category', { exact: true }).selectOption('animals');
  await page.getByLabel(/Age Group/).selectOption('6-8');
  await page.getByLabel(/Publication Status/).selectOption('published');
  await page.locator('input[type="file"]').setInputFiles(testSvgPath);
  await page.waitForSelector('text=/3 regions/', { timeout: 8000 }).catch(() => {});
  const svgNote = await page.locator('text=/3 regions/').first().innerText().catch(() => '');
  check('SVG upload validates regions', /3 regions/.test(svgNote), svgNote.slice(0, 90));
  await page.screenshot({ path: path.join(SHOTS, '09-admin-picture-editor-390.png') });
  await page.getByRole('button', { name: 'Save Picture' }).click();
  await sleep(800);
  check('new picture appears in Admin list', /Test Rocket/.test(await page.locator('table').innerText()));

  // Hide / show / delete it
  await page.locator('tr', { hasText: 'Test Rocket' }).getByRole('button', { name: 'Hide' }).click();
  await sleep(400);
  check('hide sets status hidden', /hidden/.test(await page.locator('tr', { hasText: 'Test Rocket' }).innerText()));
  await page.locator('tr', { hasText: 'Test Rocket' }).getByRole('button', { name: 'Show' }).click();
  await sleep(400);
  check('show restores published', /published/.test(await page.locator('tr', { hasText: 'Test Rocket' }).innerText()));

  // Reorder: move first row down, verify order changed, move back
  const firstBefore = await page.locator('table tbody tr').first().innerText();
  await page.locator('table tbody tr').first().getByRole('button', { name: 'Move down' }).click();
  await sleep(400);
  const firstAfter = await page.locator('table tbody tr').first().innerText();
  check('reorder changes display order', firstBefore !== firstAfter);
  await page.locator('table tbody tr').nth(1).getByRole('button', { name: 'Move up' }).click();
  await sleep(400);

  await page.locator('tr', { hasText: 'Test Rocket' }).getByRole('button', { name: 'Delete' }).click();
  await sleep(400);
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await sleep(600);
  check('delete removes the picture', !/Test Rocket/.test(await page.locator('table').innerText()));

  // Categories
  await page.getByRole('main').getByRole('button', { name: 'Categories', exact: true }).click();
  await sleep(400);
  await page.getByRole('button', { name: '+ Add New Category' }).click();
  await page.getByLabel(/Category Name/).fill('Space');
  await page.getByRole('button', { name: 'Save Category' }).click();
  await sleep(600);
  check('category add works', /Space/.test(await page.locator('table').innerText()));
  await page.locator('tr', { hasText: 'Capybara' }).getByRole('button', { name: 'Delete' }).click();
  await sleep(400);
  const blockedMsg = await page.locator('body').innerText();
  check('category with pictures cannot be deleted', /still holds/.test(blockedMsg) && /Capybara/.test(await page.locator('table').innerText()));
  await page.locator('tr', { hasText: 'Space' }).getByRole('button', { name: 'Delete' }).click();
  await sleep(400);
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await sleep(500);
  check('category delete works (unused)', !/Space/.test(await page.locator('table').innerText()));

  // Parent shelf links
  await page.getByRole('main').getByRole('button', { name: 'Parent Shelf' }).click();
  await sleep(400);
  const linkRows = await page.locator('table tbody tr').count();
  check('Parent Shelf lists 11 starter links', linkRows === 11, `rows=${linkRows}`);
  await page.getByRole('button', { name: '+ Add Parent-Shelf Link' }).click();
  await sleep(300);
  await page.getByLabel(/Link Type/).selectOption('amazon');
  await page.getByLabel(/Link Text/).fill('Bad Amazon Link');
  await page.getByLabel(/Link Address/).fill('https://www.amazon.com/dp/B000TEST');
  await page.getByLabel(/Publication Status/).selectOption('published');
  await page.getByRole('button', { name: 'Save Link' }).click();
  await sleep(500);
  const tagError = await page.locator('body').innerText();
  check('Amazon link without tag is blocked', /tag=/.test(tagError) && !/Bad Amazon Link/.test(await page.locator('table').innerText()));
  await page.getByLabel(/Link Address/).fill('https://www.amazon.com/dp/B000TEST?tag=thecoloring00-20');
  await page.getByRole('button', { name: 'Save Link' }).click();
  await sleep(600);
  check('tagged Amazon link saves', /Bad Amazon Link/.test(await page.locator('table').innerText()));
  await page.locator('tr', { hasText: 'Bad Amazon Link' }).getByRole('button', { name: 'Delete' }).click();
  await sleep(400);
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await sleep(500);

  // Game settings
  await page.getByRole('main').getByRole('button', { name: 'Game Settings' }).click();
  await sleep(400);
  await page.screenshot({ path: path.join(SHOTS, '10-admin-game-settings-390.png') });
  const enabledBox = page.locator('input[type="checkbox"]').first();
  check('game starts enabled in settings', (await enabledBox.isChecked()) === true);
  await enabledBox.click();
  await page.getByRole('button', { name: 'Save Game Settings' }).click();
  await sleep(600);
  check('settings save confirms (paused note)', /coming soon/.test(await page.locator('body').innerText()));
  await enabledBox.click();
  await page.getByRole('button', { name: 'Save Game Settings' }).click();
  await sleep(400);

  // Persistence: reload Admin, game section still 45 rows
  await page.reload({ waitUntil: 'networkidle' });
  await sleep(800);
  await page.getByRole('button', { name: /Coloring Game/ }).first().click();
  await sleep(600);
  check('Admin game data persists after reload', (await page.locator('table tbody tr').count()) === 45);

  // Desktop screenshot of the game
  const desk = await ctx.newPage();
  await desk.setViewportSize({ width: 1280, height: 900 });
  await desk.goto(`${BASE}/play`, { waitUntil: 'networkidle' });
  await desk.waitForSelector('.cg-card');
  await desk.screenshot({ path: path.join(SHOTS, '11-game-grid-desktop.png') });
  check('desktop game grid renders', (await desk.locator('.cg-card').count()) === 45);

  console.log(`\nTOTAL: ${pass} PASS, ${fail} FAIL`);
  fs.writeFileSync(path.join(SHOTS, 'browser-test-results.json'), JSON.stringify({ pass, fail, results }, null, 2));
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
