import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4199';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const dobRecord = id => `https://data.cityofnewyork.us/resource/g76y-dcqj.json?ahv_permit_number=${id}`;
const assetPath = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|after-hours\/(?:PROVENANCE\.json|permits-[a-f\d]{16}\.json\.gz)$)/;

// Site counts were calculated independently from DOB rows and NYC address points using WGS84.
const samples = [
  ['360 Adams St', 'Brooklyn', '11201', 6, 'B5770017'],
  ['350 5 Ave', 'Manhattan', '10118', 7, 'M9434548'],
  ['234 E 149 St', 'Bronx', '10451', 3, 'X6314566'],
  ['120-55 Queens Blvd', 'Queens', '11415', 1, 'Q6462161'],
  ['10 Richmond Ter', 'Staten Island', '10301', 1, 'S5416877'],
];
const queensAddresses = [
  { neighborhood: 'Richmond Hill', typed: '8927 118th St, Richmond Hill, NY 11418', short: '89-27 118 St', zip: '11418' },
  { neighborhood: 'Oakland Gardens', typed: '21955 67th Ave, Oakland Gardens, NY 11364', short: '219-55 67 Ave', zip: '11364' },
];
const sensitive = /(?:360\s+adams|350\s+5\s+ave|234\s+e\s+149|120-55\s+queens|10\s+richmond\s+ter|89-?27\s+118|219-?55\s+67|richmond hill|oakland gardens|11418|11364|40\.(?:6939|69639|74545)|73\.(?:98921|82993|75623)|were there after.hours|2026-11-(?:20|28)T)/i;
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function check(browser, width) {
  const mobile = width < 600;
  const action = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile, hasTouch: mobile,
    serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  try {
    const requests = [];
    const errors = [];
    let approvedSource;
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    await context.addInitScript(touch => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: touch ? async payload => { window.sharedPermit = payload; } : undefined });
      if (touch) Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    }, mobile);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.href === approvedSource && request.isNavigationRequest()) return route.continue();
      requests.push({ url, headers: await request.allHeaders(), method: request.method(), body: request.postData() });
      if (url.origin === origin && assetPath.test(url.pathname)) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    assert.ok((await page.goto(origin))?.ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    const toolChooser = page.getByRole('group', { name: 'Around your block tools' });
    const lookup = page.getByRole('form', { name: 'Search after-hours construction' });
    const reply = page.getByRole('region', { name: 'After-hours construction' });
    const list = reply.getByRole('region', { name: 'Matching construction sites' });
    await page.getByRole('button', { name: 'Around your block', exact: true })[action]();
    await toolChooser.getByRole('button', { name: 'After-hours construction', exact: true })[action]();
    await input.fill('construction variance');
    await page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option').first().waitFor();

    async function chooseAddress(short, borough, zip, { typed = short, day = 'November 28' } = {}) {
      const prefix = `Were there after-hours construction permits near ${typed}`;
      const tail = ` on ${day}?`;
      await input.fill(prefix + tail);
      await input.evaluate((element, caret) => element.setSelectionRange(caret, caret), prefix.length);
      await input.press('ArrowLeft');
      await input.press('ArrowRight');
      const menu = page.getByRole('listbox', { name: 'Matching NYC addresses' });
      const option = menu.getByRole('option', { name: new RegExp(`${escapeRegex(short)}.*${borough} ${zip}`, 'i') });
      await option.waitFor();
      if (mobile) await option.tap();
      else {
        const index = await option.evaluate(node => Array.from(node.parentElement.children).indexOf(node));
        for (let i = 0; i <= index; i++) await input.press('ArrowDown');
        await input.press('Enter');
      }
      assert.match(await input.inputValue(), new RegExp(`${escapeRegex(short)}, ${borough} ${zip}${escapeRegex(tail)}$`, 'i'));
      await lookup.getByRole('button', { name: 'Check permits', exact: true })[action]();
    }

    async function ask(question) {
      await input.fill(question);
      await lookup.getByRole('button', { name: 'Check permits', exact: true })[action]();
    }

    async function reset() {
      await reply.getByRole('button', { name: 'New question', exact: true })[action]();
      assert.equal(await input.inputValue(), '');
    }

    async function openDobRecord(source, permit, start, end) {
      assert.equal(await source.getAttribute('rel'), 'noreferrer');
      approvedSource = dobRecord(permit);
      const [popup, navigation] = await Promise.all([
        context.waitForEvent('page'),
        context.waitForEvent('request', { predicate: request => request.url() === approvedSource }),
        source[action](),
      ]);
      try {
        assert.equal(await navigation.headerValue('referer'), null);
        assert.equal(navigation.method(), 'GET');
        assert.equal(navigation.postData(), null);
        const response = await navigation.response();
        assert.equal(response?.status(), 200);
        const rows = await response.json();
        assert.ok(rows.some(row => row.ahv_permit_number === permit
          && row.variance_start_date_time === start && row.variance_end_date_time === end));
      } finally {
        await popup.close();
        approvedSource = undefined;
      }
    }

    for (const [short, borough, zip, sites, permit] of samples) {
      await chooseAddress(short, borough, zip);
      await reply.getByText(`${sites} ${sites === 1 ? 'site' : 'sites'} with issued permit windows`, { exact: true }).waitFor();
      await list.getByRole('link', { name: `DOB record ${permit}` }).waitFor();
      await reply.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await reply.locator('.local-marker').count(), sites);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

      if (permit === 'B5770017') {
        const pin = reply.getByRole('button', { name: '1. 360 ADAMS STREET', exact: true });
        if (!mobile) {
          await pin.hover();
          await reply.getByRole('tooltip').getByText('Permit B5770017', { exact: true }).waitFor();
        }
        await pin[action]();
        const details = reply.getByRole('region', { name: '360 ADAMS STREET', exact: true });
        await details.getByRole('listitem').filter({ hasText: 'Permit B5770017' })
          .getByText('November 28, 2026 · 7:00 AM–5:00 PM', { exact: true }).waitFor();
        await openDobRecord(details.getByRole('link', { name: 'DOB record B5770017' }), permit,
          '2026-11-28T07:00:00.000', '2026-11-28T17:00:00.000');
      }
      await reset();
    }

    for (const { short, zip, typed } of queensAddresses) {
      await chooseAddress(short, 'Queens', zip, { typed });
      await reply.getByText('No matching issued permit windows in this snapshot', { exact: true }).waitFor();
      await reply.getByText(`Within about 1,000 feet of ${short}, Queens ${zip} · Straight-line distance`, { exact: true }).waitFor();
      await reset();
    }
    const oakland = queensAddresses[1];
    await chooseAddress(oakland.short, 'Queens', oakland.zip, { typed: oakland.typed, day: 'November 20' });
    await reply.getByText('1 site with issued permit windows', { exact: true }).waitFor();
    const oaklandSource = list.getByRole('link', { name: 'DOB record Q8777469' });
    await list.getByText('November 20, 2026 · 6:00 PM–11:59 PM', { exact: true }).waitFor();
    await reply.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    await openDobRecord(oaklandSource, 'Q8777469', '2026-11-20T18:00:00.000', '2026-11-20T23:59:00.000');
    await reset();

    await ask('Show after-hours construction permits near 360 Adams St, Brooklyn 11201');
    const date = reply.getByLabel('Work date');
    await date.fill('2026-11-28');
    await reply.getByRole('button', { name: 'Check permits', exact: true })[action]();
    await reply.getByText('6 sites with issued permit windows', { exact: true }).waitFor();
    await reply.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    await reply.getByRole('button', { name: 'Share', exact: true })[action]();
    const consent = reply.getByRole('checkbox', { name: 'Include the exact address or location' });
    assert.equal(await consent.isChecked(), false);
    await reply.getByRole('button', { name: 'Share link', exact: true })[action]();
    async function readSharedLink() {
      if (mobile) {
        await page.waitForFunction(() => Boolean(window.sharedPermit));
        return page.evaluate(() => window.sharedPermit.url);
      }
      await reply.getByText('Link copied.', { exact: true }).waitFor();
      return page.evaluate(() => navigator.clipboard.readText());
    }
    const safeLink = await readSharedLink();
    assert.doesNotMatch(decodeURIComponent(safeLink), /360\s+adams|11201|40\.6939|73\.98921/iu);
    assert.match(decodeURIComponent(safeLink), /\[NYC address\]/);
    if (mobile) await page.evaluate(() => { window.sharedPermit = undefined; });
    await consent[action]();
    await reply.getByRole('button', { name: 'Share link', exact: true })[action]();
    const exactLink = await readSharedLink();
    const other = await context.newPage();
    assert.ok((await other.goto(exactLink))?.ok());
    await other.getByText('6 sites with issued permit windows', { exact: true }).waitFor();
    await other.getByRole('link', { name: 'DOB record B5770017' }).waitFor();
    await other.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    await other.close();
    await reset();

    const beforeOffline = requests.length;
    await context.setOffline(true);
    await ask('Were there after-hours construction permits near 350 5 Ave, Manhattan 10118 on December 8, 2026 at midnight?');
    await list.getByRole('link', { name: 'DOB record M2088210' }).waitFor();
    await reset();
    await ask('Were there after-hours construction permits near 350 5 Ave, Manhattan 10118 on December 8, 2026 at 2 AM?');
    await reply.locator('.after-hours-count').waitFor();
    assert.equal(await list.getByRole('link', { name: 'DOB record M2088210' }).count(), 0);
    await reset();
    await ask('Were there after-hours construction permits near 79-50 Bell Blvd, Queens 11364 on November 28, 2026?');
    await reply.getByText('No matching issued permit windows in this snapshot', { exact: true }).waitFor();
    await reset();
    await ask('Were there after-hours construction permits near 360 Adams St, Brooklyn 11201 on October 31, 2026?');
    await reply.getByText('Date outside the DOB snapshot', { exact: true }).waitFor();
    assert.equal(requests.length, beforeOffline);

    const permitFiles = requests.filter(({ url }) => url.pathname.startsWith('/after-hours/'));
    assert.ok(permitFiles.every(({ url }) => assetPath.test(url.pathname)));
    assert.equal(new Set(permitFiles.map(({ url }) => url.pathname)).size, 2);
    for (const { url, headers, method, body } of requests) {
      assert.equal(url.origin, origin);
      assert.match(url.pathname, assetPath);
      assert.equal(url.search, '');
      assert.equal(url.hash, '');
      assert.equal(method, 'GET');
      assert.equal(body, null);
      assert.doesNotMatch(`${decodeURIComponent(url.href)} ${JSON.stringify(headers)}`, sensitive);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ origin, width, samples: samples.map(([, borough, , count]) => [borough, count]),
      queensNovember28: queensAddresses.map(({ neighborhood }) => [neighborhood, 0]),
      oaklandNovember20: { sites: 1, permit: 'Q8777469', start: '18:00', end: '23:59' }, verifiedPermit: 'B5770017', start: '07:00', end: '17:00',
      sourceStatus: { B5770017: 200, Q8777469: 200 }, offlineRequests: 0, publicAssetRequests: requests.length, confirmation: 'shared exact address opt-in' }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4199', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', text => { if (text.toString().includes(origin)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  console.log(`Chromium ${browser.version()}`);
  for (const width of [1440, 390]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
