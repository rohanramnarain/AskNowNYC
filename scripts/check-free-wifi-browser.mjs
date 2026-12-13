import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4212';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const source = 'https://link.nyc/find-a-link.html';
const dataset = 'https://data.cityofnewyork.us/d/n6c5-95xh';
const datasetPage = 'https://data.cityofnewyork.us/City-Government/LinkNYC-Kiosk-Status/n6c5-95xh';
const draft = 'Where can I get free Wi-Fi near [NYC address]?';
const fixedAssets = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|free-wifi\/(?:PROVENANCE\.json|kiosks-[a-f\d]{16}\.json\.gz)$)/;
const privateText = /360[ +]adams|350[ +]5|234[ +]e[ +]149|120-55[ +]queens|10[ +]richmond|927[ +]broadway|100[ +]luten|\b(?:11201|10118|10451|11415|10301|11206|10312)\b|where[ +]can[ +]i[ +]get[ +]free|\b(?:73|74|40)\.\d{4,}/i;

// Public NYC AddressPoint fixtures cross-checked against the City CSV and LinkNYC locator.
const samples = [
  { address: '360 Adams St', borough: 'Brooklyn', zip: '11201', closest: '280 Cadman Plaza West',
    distance: 297, count: 5, excluded: '65 Court Street' },
  { address: '350 5 Ave', borough: 'Manhattan', zip: '10118', closest: '1 East 33 Street', count: 5, ambiguous: true },
  { address: '234 E 149 St', borough: 'Bronx', zip: '10451', closest: '522 Morris Avenue', count: 5 },
  { address: '120-55 Queens Blvd', borough: 'Queens', zip: '11415', closest: '123-32 82 Avenue', count: 5 },
  { address: '10 Richmond Ter', borough: 'Staten Island', zip: '10301', closest: '45 Hyatt Street', count: 3 },
  { address: '927 Broadway', borough: 'Brooklyn', zip: '11206', closest: '87 Melrose Street', count: 5, excluded: '927 Broadway' },
  { address: '100 Luten Ave', borough: 'Staten Island', zip: '10312', count: 0 },
];

async function check(browser, width) {
  const mobile = width < 600;
  const action = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  const requests = [];
  const errors = [];
  let openingSource = false;
  try {
    await context.addInitScript(mobile => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: mobile
        ? async ({ url }) => { window.sharedWifiUrl = url; } : undefined });
      if (mobile) Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    }, mobile);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (openingSource && url.origin !== origin) return route.continue();
      requests.push({ url, headers: await request.allHeaders(), body: request.postData(), method: request.method() });
      return url.origin === origin && fixedAssets.test(url.pathname) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    assert.ok((await page.goto(origin)).ok());
    const field = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: 'Find free Wi-Fi', exact: true });
    const submit = page.getByRole('button', { name: 'Find Wi-Fi', exact: true });
    if (mobile) {
      await page.getByRole('button', { name: 'Around your block', exact: true }).tap();
      await page.getByRole('group', { name: 'Around your block tools' })
        .getByRole('button', { name: 'Find free Wi-Fi', exact: true }).tap();
    } else {
      await field.fill('where can i get free wifi');
      const suggestion = page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option', { name: draft });
      await suggestion.waitFor();
      await field.press('ArrowDown');
      await field.press('Enter');
      assert.equal(await field.inputValue(), draft);
      assert.equal(await field.evaluate(node => node.value.slice(node.selectionStart, node.selectionEnd)), '[NYC address]');
      await page.getByRole('button', { name: 'NYC laws', exact: true }).click();
    }
    assert.equal(requests.filter(({ url }) => url.pathname.startsWith('/free-wifi/')).length, 0);

    async function verify(target, sample) {
      const result = target.getByRole('region', { name: 'Find free Wi-Fi', exact: true });
      if (sample.closest) {
        await result.getByText(`Closest listed kiosk is ${sample.closest}`, { exact: true }).waitFor();
        await result.getByText(new RegExp(`from ${sample.address}, ${sample.borough} ${sample.zip}`)).waitFor();
        if (sample.distance) await result.getByText(new RegExp(`${sample.distance} m from`)).waitFor();
      } else {
        await result.getByText('No Wi-Fi match in this snapshot', { exact: true }).waitFor();
        await result.getByText('The City snapshot lists no LinkNYC kiosks within half a mile of this address.').waitFor();
      }
      await result.getByText(/City data from Nov 30, 2026/).waitFor();
      const map = result.locator('.local-results-map');
      await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await map.locator('.district-map-pin').count(), 1);
      const items = result.getByRole('region', { name: 'Nearby LinkNYC kiosks' }).getByRole('listitem');
      const displayed = (await items.getByRole('button').allTextContents()).map((name, i) => name.slice(String(i + 1).length));
      assert.equal(displayed.length, sample.count);
      assert.equal(displayed[0], sample.closest);
      if (sample.excluded) assert.ok(!displayed.includes(sample.excluded));
      if (sample.closest) assert.equal(await items.first().getByText(/Wi-Fi last reported up Nov 30, 2026/).count(), 1);
      assert.equal(await map.locator('.local-marker').count(), displayed.length);
      for (const [i, name] of displayed.entries()) {
        assert.equal(await map.locator('.local-marker').nth(i).getAttribute('aria-label'), `${i + 1}. ${name}`);
      }
      assert.ok(await target.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      return { map, items, displayed };
    }

    async function ask(sample, autocomplete) {
      const question = `Where can I get free Wi-Fi near ${sample.address}`;
      if (autocomplete) {
        await field.fill(question + ' in NYC?');
        await field.evaluate((node, end) => node.setSelectionRange(end, end), question.length);
        await field.press('ArrowLeft');
        await field.press('ArrowRight');
        const suggestions = page.getByRole('listbox', { name: 'Matching NYC addresses' });
        const option = suggestions.getByRole('option', { name: new RegExp(`${sample.address}.*${sample.borough} ${sample.zip}`, 'i') });
        await option.waitFor();
        if (sample.ambiguous) {
          await suggestions.getByRole('option', { name: /350 5 Ave.*Brooklyn 11215/i }).waitFor();
          assert.equal(await reply.count(), 0);
        }
        if (mobile) await option.tap();
        else {
          const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
          for (let i = 0; i <= index; i++) await field.press('ArrowDown');
          await field.press('Enter');
        }
        assert.equal(await field.inputValue(), `${question}, ${sample.borough} ${sample.zip} in NYC?`);
      } else await field.fill(`${question}, ${sample.borough} ${sample.zip}?`);
      await submit[action]();
    }

    const [brooklyn] = samples;
    await ask(brooklyn, true);
    const { map, items } = await verify(page, brooklyn);
    const marker = map.getByRole('button', { name: '1. 280 Cadman Plaza West', exact: true });
    if (!mobile) {
      await marker.hover();
      await map.getByRole('tooltip').getByText('280 Cadman Plaza West', { exact: true }).waitFor();
      assert.equal(await items.first().getAttribute('data-active'), 'true');
    }
    await marker[action]();
    await map.locator('.local-map-details').getByRole('heading', { name: '280 Cadman Plaza West' }).waitFor();
    async function openSource(link, url, destination = url) {
      assert.equal(new URL(await link.getAttribute('href'), origin).href, url);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      openingSource = true;
      try {
        const [popup, navigation, response] = await Promise.all([context.waitForEvent('page'),
          context.waitForEvent('request', { predicate: r => r.url() === url && r.isNavigationRequest() }),
          context.waitForEvent('response', { predicate: r => r.url() === destination && r.request().isNavigationRequest() }), link[action]()]);
        try {
          assert.equal(response.status(), 200);
          const headers = await response.request().allHeaders();
          assert.equal(headers.referer, undefined);
          assert.doesNotMatch(navigation.url() + response.url() + JSON.stringify(headers), privateText);
        } finally { await popup.close(); }
      } finally { openingSource = false; }
    }
    await openSource(reply.locator('.wifi-answer').getByRole('link', { name: 'Open the LinkNYC locator', exact: true }), source);
    await openSource(reply.getByRole('link', { name: 'NYC Open Data', exact: true }), dataset, datasetPage);
    await openSource(reply.getByRole('link', { name: 'Snapshot provenance', exact: true }), `${origin}/free-wifi/PROVENANCE.json`);

    for (const sample of samples.slice(1)) {
      await reply.getByRole('button', { name: 'New question' })[action]();
      await ask(sample, true);
      await verify(page, sample);
    }

    await reply.getByRole('button', { name: 'New question' })[action]();
    const beforeOffline = requests.length;
    await context.setOffline(true);
    for (const sample of [...samples.slice(1), brooklyn]) {
      await ask(sample, false);
      await verify(page, sample);
    }
    assert.equal(requests.length, beforeOffline);
    await context.setOffline(false);

    const share = reply.getByRole('button', { name: 'Share', exact: true });
    for (const includeAddress of [false, true]) {
      if (mobile) await page.evaluate(() => { window.sharedWifiUrl = undefined; });
      if (await share.getAttribute('aria-expanded') === 'true') await share[action]();
      await share[action]();
      const consent = reply.getByRole('checkbox', { name: 'Include the exact address or location' });
      assert.equal(await consent.isChecked(), false);
      if (includeAddress) await consent[action]();
      await reply.getByRole('button', { name: 'Share link' })[action]();
      let url;
      if (mobile) url = await page.waitForFunction(() => window.sharedWifiUrl).then(handle => handle.jsonValue());
      else {
        const manual = reply.getByRole('textbox', { name: 'Copy this link' });
        await reply.getByText('Link copied.', { exact: true }).or(manual).waitFor();
        url = await manual.isVisible() ? await manual.inputValue() : await page.evaluate(() => navigator.clipboard.readText());
      }
      const payload = JSON.parse(decodeURIComponent(new URL(url).hash.slice('#question-v1='.length)));
      if (includeAddress) {
        assert.equal(payload.place.label, '360 Adams St, Brooklyn 11201');
        const recipient = await context.newPage();
        try {
          assert.ok((await recipient.goto(url)).ok());
          await verify(recipient, brooklyn);
        } finally { await recipient.close(); }
      } else assert.deepEqual(payload, { area: 'free-wifi', question: draft, edit: true });
    }

    for (const { url, method, body, headers } of requests) {
      assert.equal(url.origin, origin);
      assert.ok(fixedAssets.test(url.pathname), url.href);
      assert.equal(url.search, '');
      assert.equal(url.hash, '');
      assert.equal(method, 'GET');
      assert.equal(body, null);
      assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers), privateText);
    }
    assert.ok(requests.some(({ url }) => /^\/free-wifi\/kiosks-[a-f\d]{16}\.json\.gz$/.test(url.pathname)));
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ origin, width, cases: samples.map(({ address, borough, closest, count }) => [address, borough, closest ?? null, count]),
      repairKiosk: 'omitted', staleKiosk: 'omitted', ambiguousAddress: 'resolved', fixedAssetRequests: requests.length,
      offlineRequests: 0, sourceStatuses: [200, 200, 200], exactAddressShare: 'opt-in' }));
  } finally { await context.close(); }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4212', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10000);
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
