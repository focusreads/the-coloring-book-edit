/**
 * Browser verification for the Country Lock (2026-12-20), local mode.
 *
 * Runs against a LOCAL test build served at http://localhost:3100
 * with COUNTRY_LOCK_TEST_MODE=1 (localhost-only country simulation
 * via the x-country-lock-test-country header), a throwaway local
 * COUNTRY_LOCK_SECRET, and empty NEXT_PUBLIC_SUPABASE_* vars so the
 * site runs in local mode (Admin login is the local gate; the
 * bypass route's localhost test branch issues the cookie — the
 * production branch verifies the Supabase admin JWT instead and is
 * covered by code parity with /api/revalidate + unit tests).
 *
 * Scenarios: US allowed, BD blocked (page + API + sitemap), BD
 * Admin reachable, owner login → bypass → customer pages open from
 * BD, logout → blocked again, Googlebot UA allowed from BD,
 * unknown country fails open, Settings fields save (localStorage;
 * middleware reads Supabase in production — toggle effect there is
 * covered by unit tests on decideCountryLock).
 *
 * Run: NODE_PATH=~/workspace/ff-tests/node_modules node tests/browser-country-lock.cjs
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'http://localhost:3100';

/* The sandbox Chromium cannot reach the host's localhost directly;
 * proxy same-origin requests through Node (same pattern as
 * tests/browser-game-admin.cjs). Cookies and extra headers ride
 * along in both directions, so the bypass-cookie flow is real. */
async function proxyLocalhost(ctx) {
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
}
const SHOTS = path.join(process.env.HOME, 'workspace/goals/the-coloring-book-edit-website/hidden_files/country-lock-2026-12-20/screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

let pass = 0, fail = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

const BD = { 'x-country-lock-test-country': 'BD' };
const US = { 'x-country-lock-test-country': 'US' };
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

(async () => {
  const browser = await chromium.launch({ executablePath: '/opt/hatch/bin/hatch-chromium-sandbox', args: ['--no-sandbox'] });

  /* ---------- 1. US visitor: site open ---------- */
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: US });
    await proxyLocalhost(ctx);
    const page = await ctx.newPage();
    const res = await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    check('US: homepage HTTP 200', res.status() === 200, `status ${res.status()}`);
    check('US: decision header allow', (res.headers()['x-country-lock-decision'] || '').startsWith('allow'), res.headers()['x-country-lock-decision'] || 'none');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(SHOTS, 'us-home-desktop.png') });
    const img = await ctx.request.get(BASE + '/api/img/media/00000000-0000-0000-0000-000000000000');
    check('US: /api/img not country-blocked', img.status() !== 403, `status ${img.status()}`);
    const sm = await ctx.request.get(BASE + '/sitemap.xml');
    check('US: sitemap reachable', sm.status() === 200, `status ${sm.status()}`);
    await ctx.close();

    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: US });
    await proxyLocalhost(mctx);
    const mpage = await mctx.newPage();
    await mpage.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await mpage.waitForTimeout(1200);
    await mpage.screenshot({ path: path.join(SHOTS, 'us-home-mobile-390.png') });
    await mctx.close();
  }

  /* ---------- 2. BD visitor: blocked everywhere public ---------- */
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: BD });
    await proxyLocalhost(ctx);
    const page = await ctx.newPage();
    const res = await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    check('BD: homepage HTTP 403', res.status() === 403, `status ${res.status()}`);
    check('BD: noindex header on block', (res.headers()['x-robots-tag'] || '').includes('noindex'), res.headers()['x-robots-tag'] || 'none');
    const body = await page.textContent('body');
    check('BD: block page text', /Not available in your region/.test(body || '') && /The Coloring Book Edit/.test(body || ''));
    await page.screenshot({ path: path.join(SHOTS, 'bd-blocked-desktop.png') });

    const img = await ctx.request.get(BASE + '/api/img/media/00000000-0000-0000-0000-000000000000');
    check('BD: /api/img blocked 403', img.status() === 403, `status ${img.status()}`);
    const track = await ctx.request.post(BASE + '/api/track', { data: { type: 'pageview', path: '/', label: '' } });
    check('BD: /api/track blocked 403 (no fake events)', track.status() === 403, `status ${track.status()}`);
    const sm = await ctx.request.get(BASE + '/sitemap.xml');
    check('BD: sitemap blocked 403', sm.status() === 403, `status ${sm.status()}`);
    const robots = await ctx.request.get(BASE + '/robots.txt');
    check('BD: robots.txt still public', robots.status() === 200, `status ${robots.status()}`);
    const status = await ctx.request.get(BASE + '/api/country-lock/bypass');
    const statusJson = await status.json().catch(() => ({}));
    check('BD: bypass status reachable, no bypass yet', status.status() === 200 && statusJson.bypassActive === false && statusJson.configured === true,
      JSON.stringify(statusJson));
    const blog = await page.goto(BASE + '/blog', { waitUntil: 'domcontentloaded' });
    check('BD: /blog blocked 403', blog.status() === 403, `status ${blog.status()}`);
    await ctx.close();

    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: BD });
    await proxyLocalhost(mctx);
    const mpage = await mctx.newPage();
    await mpage.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await mpage.screenshot({ path: path.join(SHOTS, 'bd-blocked-mobile-390.png') });
    await mctx.close();
  }

  /* ---------- 3. BD owner: Admin login → bypass → full access ---------- */
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: BD });
    await proxyLocalhost(ctx);
    const page = await ctx.newPage();
    const adminRes = await page.goto(BASE + '/admin', { waitUntil: 'domcontentloaded' });
    check('BD owner: /admin reachable', adminRes.status() === 200, `status ${adminRes.status()}`);
    await page.waitForSelector('#aemail', { timeout: 15000 });
    await page.screenshot({ path: path.join(SHOTS, 'bd-admin-login.png') });

    await page.fill('#aemail', 'owner-test@example.com');
    await page.fill('#apass', 'local-test-pass-123');
    await page.click('button[type="submit"]');
    await page.waitForSelector('.a-sidebar', { timeout: 20000 });
    check('BD owner: local Admin login succeeded', true);

    const statusJson = await page.evaluate(async () => {
      const r = await fetch('/api/country-lock/bypass');
      return r.json();
    });
    check('BD owner: bypass cookie active after login', statusJson.bypassActive === true, JSON.stringify(statusJson));

    const home = await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    check('BD owner: customer homepage opens with bypass', home.status() === 200, `status ${home.status()}`);
    check('BD owner: decision = owner-bypass', (home.headers()['x-country-lock-decision'] || '') === 'allow:owner-bypass',
      home.headers()['x-country-lock-decision'] || 'none');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(SHOTS, 'bd-owner-home-desktop.png') });

    const capy = await page.goto(BASE + '/capybara', { waitUntil: 'domcontentloaded' });
    check('BD owner: /capybara opens with bypass', capy.status() === 200, `status ${capy.status()}`);

    // Settings: country lock fields + status panel
    await page.goto(BASE + '/admin', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.a-sidebar', { timeout: 20000 });
    await page.click('button[aria-label="Settings"]');
    await page.waitForTimeout(800);
    const panelText = await page.textContent('body');
    check('Admin Settings: Country Lock fields present', /Country Lock — Block Listed Countries/.test(panelText || ''));
    check('Admin Settings: status panel shows ON + BD', /Country Lock Status/.test(panelText || '') && /blocked countries: BD/.test(panelText || ''));
    check('Admin Settings: status panel shows bypass active', /Owner access on this browser: Active/.test(panelText || ''));
    await page.evaluate(() => {
      const els = [...document.querySelectorAll('h2')];
      const t = els.find((e) => e.textContent.includes('Country Lock Status'));
      t?.scrollIntoView();
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, 'admin-country-lock-status.png') });

    // Toggle save persistence (local mode: localStorage; production syncs via site_settings)
    const enabledInput = page.locator('label', { hasText: 'Country Lock — Block Listed Countries' }).locator('..').locator('input');
    await enabledInput.fill('off');
    await page.click('button:has-text("Save Changes")');
    await page.waitForTimeout(600);
    const savedOff = await page.evaluate(() => {
      const db = JSON.parse(localStorage.getItem('tcbe-db-v1') || '{}');
      return db.settings?.countryLockEnabled;
    });
    check('Admin Settings: lock off saves', savedOff === 'off', `saved=${savedOff}`);
    await enabledInput.fill('on');
    await page.click('button:has-text("Save Changes")');
    await page.waitForTimeout(600);
    const savedOn = await page.evaluate(() => {
      const db = JSON.parse(localStorage.getItem('tcbe-db-v1') || '{}');
      return db.settings?.countryLockEnabled;
    });
    check('Admin Settings: lock back on saves', savedOn === 'on', `saved=${savedOn}`);

    // Owner mobile view (same context cookies, narrow viewport)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SHOTS, 'bd-owner-home-mobile-390.png') });
    await page.setViewportSize({ width: 1440, height: 900 });

    // Logout clears bypass → blocked again
    await page.goto(BASE + '/admin', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.a-sidebar', { timeout: 20000 });
    await page.click('button:has-text("Log Out")');
    await page.waitForSelector('#aemail', { timeout: 15000 });
    const afterLogout = await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    check('BD owner: after logout, blocked again', afterLogout.status() === 403, `status ${afterLogout.status()}`);
    await ctx.close();
  }

  /* ---------- 4. Crawler + unknown country ---------- */
  {
    const ctx = await browser.newContext({ extraHTTPHeaders: BD, userAgent: GOOGLEBOT });
    await proxyLocalhost(ctx);
    const page = await ctx.newPage();
    const res = await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    check('Googlebot UA from BD: allowed (SEO safeguard)', res.status() === 200, `status ${res.status()}`);
    check('Googlebot decision = crawler', (res.headers()['x-country-lock-decision'] || '') === 'allow:crawler',
      res.headers()['x-country-lock-decision'] || 'none');
    await ctx.close();

    const uctx = await browser.newContext({});
    await proxyLocalhost(uctx);
    const upage = await uctx.newPage();
    const ures = await upage.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    check('Unknown country (no geo header): fails open', ures.status() === 200, `status ${ures.status()}`);
    await uctx.close();
  }

  await browser.close();
  console.log(`\nCountry Lock browser verification: ${pass} pass, ${fail} fail`);
  fs.writeFileSync(path.join(SHOTS, 'browser-results.json'), JSON.stringify({ pass, fail, results }, null, 2));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
