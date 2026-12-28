import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { noBand, stormwaterAddresses } from './stormwater-examples.mjs';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4211';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const cityMap = 'https://experience.arcgis.com/experience/6f5482ced986448a8ba86a0e9bb8ad88/';
const cityDataset = 'https://data.cityofnewyork.us/d/9i7c-xyvv';
const cityDatasetPage = 'https://data.cityofnewyork.us/Environment/NYC-Stormwater-Flood-Maps/9i7c-xyvv';
const notifyNyc = 'https://a858-nycnotify.nyc.gov/notifynyc/Home';
const draft = 'Does the City’s stormwater map show flooding around [NYC address]?';
const fixedAssets = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|stormwater\/(?:PROVENANCE\.json|flood-[a-f\d]{16}\.(?:json|bin)\.gz)$)/;
const depthAsset = /^\/stormwater\/flood-[a-f\d]{16}\.(?:json|bin)\.gz$/;
const privateFields = /(?:360[ +]adams|89-?27[ +]118|219-?55[ +]67|59-56[ +]55|76[ +]dinsmore|350[ +]5|234[ +]e[ +]149|10[ +]richmond|153[ +]sherman|120[ +]w[ +]83|88[ +]market|\b(?:11201|11418|11364|11378|11208|10118|10451|10301|10034|10024|07102)\b|does[ +]the[ +]stormwater|[-+]?\b(?:73|74|40)\.\d{4,})/i;

// Depth bands at these AddressPoint pins agree with the City viewer's vector tiles.
const nearEdge = 'This pin is near a mapped depth boundary';
const nearBoundary = [
  ['153 Sherman Ave', 'Manhattan', '10034', nearEdge, 2],
  ['120 W 83 St', 'Manhattan', '10024', nearEdge, 0],
];
const deep = ['76 Dinsmore Pl', 'Brooklyn', '11208', 'Modeled ponding of 1 foot or more at this pin', 2];
const samples = [
  ...stormwaterAddresses,
  ['59-56 55 Dr', 'Queens', '11378', 'Modeled ponding of 4 inches to under 1 foot at this pin', 1],
  ['350 5 Ave', 'Manhattan', '10118', noBand, 0],
  ['234 E 149 St', 'Bronx', '10451', noBand, 0], // The viewer shows its separate analysis mask at this pin.
  ['10 Richmond Ter', 'Staten Island', '10301', noBand, 0],
  ...nearBoundary,
  deep,
];

async function check(browser, width) {
  const mobile = width < 600;
  const action = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile,
    hasTouch: mobile, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  const requests = [];
  const errors = [];
  let openingSource = false;
  let interruptSnapshot = true;
  try {
    await context.addInitScript(mobile => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: mobile ? async data => {
        window.sharedStormwater = data.url;
      } : undefined });
      if (mobile) Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    }, mobile);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (openingSource && url.origin !== origin) {
        if (origin !== local) return route.continue();
        if (url.href === cityDataset) return route.fulfill({ status: 302, headers: { location: cityDatasetPage } });
        return route.fulfill({ contentType: 'text/html', body: '<title>Source destination</title>' });
      }
      const headers = await request.allHeaders();
      const body = request.postData();
      const method = request.method();
      requests.push({ url, headers, body, method });
      if (url.origin !== origin || !fixedAssets.test(url.pathname) || url.search || url.hash ||
          method !== 'GET' || body !== null || headers.range ||
          privateFields.test(decodeURIComponent(url.href + JSON.stringify(headers)).replaceAll('+', ' '))) return route.abort();
      if (interruptSnapshot && url.origin === origin && depthAsset.test(url.pathname)) {
        interruptSnapshot = false;
        return route.abort();
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(20000);
    assert.ok((await page.goto(origin))?.ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: 'Stormwater flooding', exact: true });
    const submit = page.getByRole('button', { name: 'Check stormwater map', exact: true });
    const pick = async option => {
      if (mobile) return option.tap();
      const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
      for (let indexInMenu = 0; indexInMenu <= index; indexInMenu++) await input.press('ArrowDown');
      await input.press('Enter');
    };
    await page.getByRole('button', { name: 'Around your block', exact: true })[action]();
    await page.getByRole('group', { name: 'Around your block tools' })
      .getByRole('button', { name: 'Stormwater flooding', exact: true })[action]();
    await input.fill('stormwater');
    await pick(page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option', { name: draft }));
    assert.equal(await input.inputValue(), draft);
    assert.equal(await input.evaluate(node => node.value.slice(node.selectionStart, node.selectionEnd)), '[NYC address]');
    await page.getByRole('button', { name: 'NYC laws', exact: true })[action]();

    async function ask([address, borough, zip], select) {
      const prefix = `Does the stormwater map show flooding around ${address}`;
      if (select) {
        await input.fill(prefix + ' during heavy rain?');
        await input.evaluate((node, position) => node.setSelectionRange(position, position), prefix.length);
        await input.press('ArrowLeft');
        await input.press('ArrowRight');
        const suggestion = page.getByRole('listbox', { name: 'Matching NYC addresses' })
          .getByRole('option', { name: new RegExp(`${address}.*${borough} ${zip}`, 'i') });
        await pick(suggestion);
        assert.equal(await input.inputValue(), `${prefix}, ${borough} ${zip} during heavy rain?`);
      } else {
        await input.fill(`${prefix}, ${borough} ${zip}?`);
      }
      await submit[action]();
    }

    async function verify(target, [address, borough, , answer, band]) {
      const result = target.getByRole('region', { name: 'Stormwater flooding', exact: true });
      await result.getByText(answer, { exact: true }).waitFor();
      await result.getByText('Modeled rainfall of 2.13 inches per hour at current sea levels.', { exact: true }).waitFor();
      if (answer === nearEdge) await result.getByText(/The exact band may depend on where the address pin falls/).waitFor();
      const map = result.getByRole('img', { name: new RegExp(`Stormwater depth map near ${address}, ${borough}`, 'i') });
      await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await map.locator('.district-map-pin').count(), 1);
      if (band) await map.locator(`.stormwater-band-${band}[d^="M"]`).waitFor({ state: 'attached' });
      assert.equal(await result.getByRole('list', { name: 'Modeled depth bands' }).getByRole('listitem').count(), 2);
      assert.ok(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    async function openSource(name, href, finalUrl = href) {
      const source = reply.getByRole('link', { name, exact: true });
      assert.equal(new URL(await source.getAttribute('href'), origin).href, href);
      assert.equal(await source.getAttribute('rel'), 'noreferrer');
      openingSource = true;
      try {
        const [popup, navigation, response] = await Promise.all([context.waitForEvent('page'),
          context.waitForEvent('request', { predicate: request => request.url() === href && request.isNavigationRequest() }),
          context.waitForEvent('response', { predicate: incoming => incoming.url() === finalUrl && incoming.request().isNavigationRequest() }),
          source[action]()]);
        try {
          assert.equal(response.status(), 200);
          const headers = await navigation.allHeaders();
          assert.equal(headers.referer, undefined);
          assert.doesNotMatch(navigation.url() + JSON.stringify(headers), privateFields);
        } finally { await popup.close(); }
      } finally { openingSource = false; }
    }

    for (const sample of samples) {
      await ask(sample, true);
      if (sample === samples[0]) {
        await reply.getByText('The City’s stormwater snapshot couldn’t load.', { exact: true }).waitFor();
        assert.equal(await reply.locator('.local-results-map').count(), 0);
        await reply.getByRole('button', { name: 'Retry stormwater lookup' })[action]();
      }
      await verify(page, sample);
      if (sample === samples[0]) {
        await openSource('Open the NYC stormwater map', cityMap);
        await openSource('NYC Open Data', cityDataset, cityDatasetPage);
        await openSource('Snapshot provenance', `${origin}/stormwater/PROVENANCE.json`);
      }
      if (sample === samples.at(-1)) {
        // Retain the warmed workers before resetting. Request interception disables Chromium's worker script cache.
        await context.setOffline(true);
        await page.waitForFunction(() => !navigator.onLine);
      }
      await reply.getByRole('button', { name: 'New question' })[action]();
    }

    const beforeOffline = requests.length;
    for (const sample of samples) {
      await ask(sample, false);
      await verify(page, sample);
    }
    assert.equal(requests.length, beforeOffline);
    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine);
    const share = reply.getByRole('button', { name: 'Share', exact: true });
    for (const includeAddress of [false, true]) {
      if (mobile) await page.evaluate(() => { window.sharedStormwater = undefined; });
      if (await share.getAttribute('aria-expanded') === 'true') await share[action]();
      await share[action]();
      const consent = reply.getByRole('checkbox', { name: 'Include the exact address or location' });
      assert.equal(await consent.isChecked(), false);
      if (includeAddress) await consent[action]();
      const beforeShare = requests.length;
      await reply.getByRole('button', { name: 'Share link' })[action]();
      let url;
      if (mobile) {
        await page.waitForFunction(() => Boolean(window.sharedStormwater));
        url = await page.evaluate(() => window.sharedStormwater);
      } else {
        await reply.getByText('Link copied.', { exact: true }).waitFor();
        url = await page.evaluate(() => navigator.clipboard.readText());
      }
      assert.equal(requests.length, beforeShare);
      const payload = JSON.parse(decodeURIComponent(new URL(url).hash.slice('#question-v1='.length)));
      if (includeAddress) {
        assert.match(payload.place.label, /^76 Dinsmore Pl, Brooklyn/);
      } else {
        assert.deepEqual(payload, { area: 'stormwater', question: draft, edit: true });
      }
      const recipient = await context.newPage();
      try {
        assert.ok((await recipient.goto(url)).ok());
        if (includeAddress) await verify(recipient, deep);
        else {
          await recipient.getByText(/The shared link omitted the exact location/).waitFor();
          assert.equal(await recipient.getByRole('textbox', { name: 'Your question' }).inputValue(), draft);
        }
      } finally { await recipient.close(); }
    }
    const specialQuestions = [
      ['Is it flooding right now at 360 Adams St, Brooklyn 11201?', /For current flooding and weather alerts/],
      ['Show the stormwater map', /Which NYC street address should I check/],
      ['Flood risk near 88 Market St, Newark NJ 07102?', /covers street addresses in New York City/],
      ['Would the stormwater map show flooding at 360 Adams St in a 100-year storm?', /covers the City’s 2.13-inches-per-hour rainfall scenario/],
      ['Show flood depth near 360 Adams St with 4 inches per hour', /covers the City’s 2.13-inches-per-hour rainfall scenario/],
      ['Did it flood yesterday near 360 Adams St?', /covers the City’s 2.13-inches-per-hour rainfall scenario/],
    ];
    for (const [question, expected] of specialQuestions) {
      await page.getByRole('button', { name: 'Around your block', exact: true })[action]();
      await page.getByRole('group', { name: 'Around your block tools' })
        .getByRole('button', { name: 'Stormwater flooding', exact: true })[action]();
      await input.fill(question);
      await page.locator('form.query button[type="submit"]')[action]();
      await reply.getByText(expected).waitFor().catch(async error => {
        throw new Error(`Stormwater scope check failed for "${question}": ${await reply.allTextContents()}`, { cause: error });
      });
      assert.equal(await reply.locator('.local-results-map').count(), 0);
      if (question === specialQuestions[0][0]) await openSource('Notify NYC alerts', notifyNyc);
    }

    assert.ok(requests.some(({ url }) => /\/addresses\/nyc-oti-[\w.-]+\.tsv\.gz$/.test(url.pathname)));
    const downloads = requests.filter(({ url }) => depthAsset.test(url.pathname));
    assert.equal(downloads.length, 2, 'Expected the interrupted attempt and one successful download');
    assert.equal(downloads[0].url.pathname, downloads[1].url.pathname);
    for (const { url, method, body, headers } of requests) {
      assert.equal(url.origin, origin);
      assert.ok(fixedAssets.test(url.pathname), url.href);
      assert.equal(url.search, '');
      assert.equal(url.hash, '');
      assert.equal(method, 'GET');
      assert.equal(body, null);
      assert.equal(headers.range, undefined);
      assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers), privateFields);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ origin, width, results: samples.map(([address, borough, , answer, band]) =>
      [address, borough, answer === nearEdge ? 'edge' : band]), fixedAssetRequests: requests.length,
      offlineRequests: 0, sourceStatuses: [200, 200, 200, 200], exactAddressShare: 'opt-in', interruptedDownload: 'recovered',
      specialQuestions: specialQuestions.length }));
  } finally { await context.close(); }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4211', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10000);
      server.stdout.on('data', text => { if (text.toString().includes(origin)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  console.log(`Chromium ${browser.version()}`);
  for (const width of [1440, 390]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
