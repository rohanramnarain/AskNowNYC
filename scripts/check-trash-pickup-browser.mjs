import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4283';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const notice = 'https://www.nyc.gov/site/dsny/news/26-054/no-trash-composting-recycling-collection-christmas-day-friday-december-25-2026';
const official = 'https://www.nyc.gov/assets/dsny/forms/collection-schedule';
const holidaySchedule = 'https://www.nyc.gov/site/dsny/collection/residents/holiday-schedule.page';
const dataset = 'https://data.cityofnewyork.us/d/rv63-53db';
const catalog = 'https://data.cityofnewyork.us/City-Government/DSNY-Frequencies/rv63-53db';
const manifest = origin + '/trash-pickup/PROVENANCE.json';
const samples = [
  ['360 Adams St', 'Brooklyn', '11201', '3021B', 'Tuesday, Thursday, and Saturday', 'Saturday'],
  ['122 Hillside Ave', 'Manhattan', '10040', '1123B', 'Tuesday, Thursday, and Saturday', 'Tuesday'],
  ['129 Hillside Ave', 'Manhattan', '10040', '1123B', 'Tuesday, Thursday, and Saturday', 'Tuesday'],
  ['3191 E Tremont Ave', 'Bronx', '10461', '2103E', 'Wednesday and Saturday', 'Wednesday'],
  ['3201 E Tremont Ave', 'Bronx', '10461', '2103D', 'Tuesday and Friday', 'Friday'],
  ['262 Jamaica Ave', 'Brooklyn', '11207', '3051D', 'Tuesday and Friday', 'Tuesday'],
  ['265 Jamaica Ave', 'Brooklyn', '11207', '3051C', 'Monday and Thursday', 'Monday'],
  ['86-15 Jamaica Ave', 'Queens', '11421', '4092D', 'Tuesday and Friday', 'Friday'],
  ['87-01 Jamaica Ave', 'Queens', '11421', '4092E', 'Wednesday and Saturday', 'Saturday'],
  ['89-27 118 St', 'Queens', '11418', '4094D', 'Tuesday and Friday', 'Tuesday', '8927 118 St'],
  ['219-55 67 Ave', 'Queens', '11364', '4115D', 'Tuesday and Friday', 'Tuesday', '21955 67 Ave'],
  ['111 Victory Blvd', 'Staten Island', '10301', '5012C', 'Monday and Thursday', 'Thursday'],
  ['112 Victory Blvd', 'Staten Island', '10301', '5012C', 'Monday and Thursday', 'Thursday'],
];
const unresolved = ['3554 Webster Ave', 'Bronx', '10467'];
const friday = ['8122 3 Ave', 'Brooklyn', '11209', '3102D', 'Tuesday and Friday', 'Friday'];
const fixed = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|trash-pickup\/(?:PROVENANCE\.json|(?:areas|routes|schedules)-[a-f\d]{16}\.json\.gz)$)/;
const privateInput = /(?:adams|hillside|tremont|jamaica|118[ +]st|67[ +]ave|webster|victory|8122|\b(?:11201|10040|10461|11207|11421|11418|11364|10467|10301|11209)\b|(?:40|73|74)\.\d{4,}|what happens on christmas)/i;
const sources = [notice, official, holidaySchedule, dataset, catalog, manifest];

async function check(browser, mobile) {
  const press = mobile ? 'tap' : 'click';
  const context = await browser.newContext({
    viewport: { width: mobile ? 390 : 1440, height: mobile ? 844 : 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
  });
  let opening;
  const requests = [];
  const checkedSources = [];
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
      Object.defineProperty(navigator, 'share', { value: async ({ url }) => window.pickupShare = url });
      Object.defineProperty(navigator, 'canShare', { value: () => true });
    });
    const inspectAppRequest = async route => {
      const request = route.request();
      const url = new URL(request.url());
      const activeSource = opening;
      if (activeSource && url.origin !== origin && !request.isNavigationRequest() && request.frame().page() !== page) {
        return route.abort();
      }
      const headers = await request.allHeaders();
      const audit = [request.method(), url.href, request.postData(), headers];
      if (activeSource && request.isNavigationRequest() && sources.includes(url.href)) {
        if (request.method() !== 'GET' || request.postData() || privateInput.test(decodeURIComponent(url.href) + JSON.stringify(headers))) {
          requests.push(audit);
          return route.abort();
        }
        return route.continue();
      }
      requests.push(audit);
      return url.origin === origin && fixed.test(url.pathname) && !url.search ? route.continue() : route.abort();
    };
    await context.route('**/*', inspectAppRequest);

    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    assert.equal((await page.goto(origin))?.status(), 200);
    const question = page.getByRole('textbox', { name: 'Your question' });
    const tool = page.getByRole('group', { name: 'Around your block tools' })
      .getByRole('button', { name: 'Trash and recycling pickup', exact: true });
    await tool[press]();
    const submit = page.getByRole('button', { name: 'Check pickup', exact: true });
    const reply = page.getByRole('region', { name: 'Trash and recycling pickup', exact: true });
    const map = reply.getByRole('img', { name: 'DSNY collection route map' });

    async function openSource(label, expected, checkDestination) {
      const link = reply.getByRole('link', { name: label, exact: true });
      assert.equal(new URL(await link.getAttribute('href'), origin).href, expected);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      opening = expected;
      // The City's address form needs its own third-party scripts to render.
      // Observe its navigation normally and restore the app's request checks on return.
      const duringHandoff = [];
      const recordAppRequest = request => duringHandoff.push(request.allHeaders().then(headers => {
        requests.push([request.method(), request.url(), request.postData(), headers]);
      }));
      if (expected === official) {
        page.on('request', recordAppRequest);
        await context.unroute('**/*', inspectAppRequest);
      }
      let popup;
      try {
        let request;
        [popup, request] = await Promise.all([
          page.waitForEvent('popup'),
          context.waitForEvent('request', { predicate: event => event.isNavigationRequest() && event.url() === expected }),
          link[press](),
        ]);
        assert.equal(await request.headerValue('referer'), null);
        assert.equal(request.method(), 'GET');
        assert.equal(request.postData(), null);
        assert.doesNotMatch(request.url() + JSON.stringify(await request.allHeaders()), privateInput);
        let final = request;
        let response = await final.response();
        while (response && response.status() >= 300 && response.status() < 400 && final.redirectedTo()) {
          final = final.redirectedTo();
          response = await final.response();
        }
        assert.equal(response?.status(), 200, expected);
        assert.ok([expected, ...(expected === dataset ? [catalog] : [])].includes(final.url()), final.url());
        assert.equal(await final.headerValue('referer'), null);
        await checkDestination?.(popup, response);
        checkedSources.push(expected);
      } finally {
        await popup?.close();
        opening = undefined;
        if (expected === official) {
          await context.route('**/*', inspectAppRequest);
          page.off('request', recordAppRequest);
          await Promise.all(duringHandoff);
        }
      }
    }

    async function ask([address, borough, zip, route, trash, recycling, typed = address], date) {
      if (await reply.isVisible()) await reply.getByRole('button', { name: 'New question' })[press]();
      const prefix = `When is trash and recycling pickup at ${typed}`;
      await question.fill(prefix + (date ? ` on ${date}?` : '?'));
      await question.evaluate((node, caret) => node.setSelectionRange(caret, caret), prefix.length);
      await question.press('ArrowLeft');
      await question.press('ArrowRight');
      const suggestion = page.getByRole('listbox', { name: 'Matching NYC addresses' })
        .getByRole('option', { name: new RegExp(`${address}.*${borough} ${zip}`, 'i') });
      await suggestion.waitFor();
      if (mobile) await suggestion.tap();
      else {
        const index = await suggestion.evaluate(node => [...node.parentElement.children].indexOf(node));
        for (let i = 0; i <= index; i++) await question.press('ArrowDown');
        await question.press('Enter');
      }
      assert.match(await question.inputValue(), new RegExp(`${address}, ${borough} ${zip}`, 'i'));
      await submit[press]();
      if (!route) {
        await reply.getByRole('heading', { name: 'Pickup schedule unverified' }).waitFor();
        assert.equal(await map.count(), 0);
        assert.equal(await reply.locator('dd').count(), 0);
        return;
      }
      await reply.getByText(route, { exact: true }).waitFor();
      assert.deepEqual(await reply.locator('dd').allTextContents(), [trash, recycling]);
      await map.waitFor();
      assert.ok((await map.locator('.local-map-region').getAttribute('d')).length > 20);
      assert.equal(await reply.locator('.district-map-pin').count(), 1);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    for (const sample of samples) await ask(sample);
    await openSource('DSNY schedule data', dataset);
    await openSource('Snapshot coverage and sources', manifest, async (_, response) => {
      assert.equal((await response.json()).counts.areas, 610);
    });
    await ask(unresolved);
    await openSource('Check your address with DSNY', official, async popup => {
      const field = popup.locator('#collection-scedule-search');
      await field.waitFor({ timeout: 15000 });
      assert.equal(await field.inputValue(), '');
      assert.equal(await popup.evaluate(() => document.referrer), '');
    });

    const christmas = 'December 25, 2026';
    await ask(samples[0], christmas);
    await reply.getByText('Your regular trash and recycling schedule has no Friday pickup to move.').waitFor();
    await ask(samples[5], christmas);
    await reply.getByText('Your regular Friday trash pickup is affected.').waitFor();
    await ask(friday, christmas);
    await reply.getByRole('heading', { name: 'No pickup on Christmas Day' }).waitFor();
    await reply.getByText('Your regular Friday trash and recycling pickup is affected.').waitFor();
    await reply.getByText(/Saturday, December 26, 2026/).waitFor();
    await openSource('DSNY Christmas Day notice', notice, async popup => {
      const content = await popup.locator('body').innerText();
      assert.match(content, /Christmas Day, Friday, December 25, 2026/i);
      assert.match(content, /Friday evening for collection beginning Saturday, December 26/i);
    });

    await reply.getByRole('button', { name: 'Share', exact: true })[press]();
    await reply.getByRole('button', { name: 'Share link', exact: true })[press]();
    await page.waitForFunction(() => window.pickupShare);
    const publicUrl = await page.evaluate(() => window.pickupShare);
    assert.doesNotMatch(decodeURIComponent(publicUrl), privateInput);
    assert.match(decodeURIComponent(publicUrl), /2026-12-25/);
    await reply.getByRole('checkbox', { name: 'Include the exact address or location' })[press]();
    await reply.getByRole('button', { name: 'Share link', exact: true })[press]();
    await page.waitForFunction(previous => window.pickupShare !== previous, publicUrl);
    const exactUrl = await page.evaluate(() => window.pickupShare);
    assert.match(decodeURIComponent(exactUrl), /8122 3 Ave/);
    await page.goto(exactUrl);
    await reply.getByText('3102D', { exact: true }).waitFor();
    await reply.getByRole('heading', { name: 'No pickup on Christmas Day' }).waitFor();
    await map.waitFor();

    await reply.getByRole('button', { name: 'New question' })[press]();
    await question.fill('My regular pickup is Friday. What happens on Christmas Day 2026?');
    await submit[press]();
    await reply.getByRole('heading', { name: 'No pickup on Christmas Day' }).waitFor();
    assert.equal(await reply.getByRole('heading', { name: 'Regular weekly pickup' }).count(), 0);
    assert.equal(await map.count(), 0);
    await ask(samples[0], 'December 24, 2026');
    await reply.getByText(/couldn’t verify a dated service notice/).waitFor();
    await openSource('DSNY holiday schedule', holidaySchedule);

    assert.deepEqual(errors, []);
    assert.ok(requests.some(([, url]) => url.includes('/trash-pickup/areas-')));
    const unexpected = requests.filter(([method, url, body, headers]) => {
      const u = new URL(url);
      return method !== 'GET' || u.origin !== origin || !fixed.test(u.pathname) || u.search || body
        || privateInput.test(decodeURIComponent(url) + JSON.stringify(headers));
    });
    assert.deepEqual(unexpected.map(entry => entry.slice(0, 3)), []);

    const count = requests.length;
    await context.setOffline(true);
    for (const sample of [samples[0], samples[2], samples[4], samples[9], samples[11]]) await ask(sample);
    assert.equal(requests.length, count);
    console.log(JSON.stringify({
      viewport: mobile ? '390x844 touch' : '1440x960 keyboard', chromium: browser.version(),
      addresses: samples.length + 2, sources: checkedSources.length, requests: count, offlineAdditional: requests.length - count,
    }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4283', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, reject) => {
      const timer = setTimeout(() => reject(new Error('Preview startup timed out')), 8000);
      server.stdout.on('data', output => { if (output.toString().includes(origin)) { clearTimeout(timer); ready(); } });
      server.once('exit', code => { clearTimeout(timer); reject(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined,
    headless: process.env.ASKNOWNYC_HEADED !== '1',
    args: ['--disable-background-networking'] });
  for (const mobile of [false, true]) await check(browser, mobile);
} finally {
  await browser?.close();
  server?.kill();
}
