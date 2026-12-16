import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4246';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const asset = /^\/(?:$|favicon\.ico|assets\/[\w.-]+|data\/[\w.-]+|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)|boundaries\/districts\.json|bikestat\/(?:PROVENANCE\.json|map-[a-f0-9]{16}\.json\.gz)|traffic-crashes\/(?:PROVENANCE\.json|crashes-[a-f0-9]{16}\.json\.gz))$/;
const privateText = /360[ +]Adams|2185[ +]Bathgate|331[ +]E(?:ast)?[ +]10|35-51[ +]81|309[ +]New[ +]Dorp|298[ +]Satterlee|350[ +]5[ +]Ave|\b(?:11201|10457|10009|11372|10306|10307)\b|(?:73|74|40)\.\d{4,}|where were (?:cyclists|pedestrians) injured/i;
const publisher = 'https://data.cityofnewyork.us/resource/h9gi-nx95.json';
const samples = [
  { borough: 'Brooklyn', street: '360 Adams St', zip: '11201', crashes: 32, injuries: 34, pins: 26, shared: 3,
    first: 'ADAMS ST & JOHNSON ST', id: '57514c70672ad2aaa99ef5b3289e48eb' },
  { borough: 'Bronx', street: '2185 Bathgate Ave', zip: '10457', crashes: 26, injuries: 26, pins: 25, shared: 1,
    first: '4419 3 AVE', id: '13319322eaa6c0559415575074025f61' },
  { borough: 'Manhattan', street: '331 E 10 St', zip: '10009', crashes: 70, injuries: 71, pins: 61, shared: 6,
    first: 'AVENUE B & E 10 ST', id: 'e69101f984f8a77afd7dfbaa3d18d06d' },
  { borough: 'Queens', street: '35-51 81 St', zip: '11372', crashes: 33, injuries: 33, pins: 31, shared: 2,
    first: '37 AVE & 81 ST', id: '58bdbd13cac4f16ead327dd7915f384f' },
  { borough: 'Staten Island', street: '309 New Dorp Ln', zip: '10306', crashes: 3, injuries: 3, pins: 3, shared: 0,
    first: 'EDISON ST & NEW DORP LN', id: '7d31f9fb61ba81d6008169b7e2513918' },
];
const pedestrian = { ...samples[4], filter: 'pedestrian', crashes: 21, injuries: 22, pins: 15, shared: 4,
  first: 'EDISON ST & JACQUES AVE', id: '5efb7ccf1514ee4cc61898953441c65e' };
const empty = { borough: 'Staten Island', street: '298 Satterlee St', zip: '10307', crashes: 0, injuries: 0, pins: 0 };
const edgeIds = ['e9054686f0b50677e7a882dbc3d9372c', 'd3ab753290a9941ee8875436910ecf0c'];
const recordUrl = id => `${publisher}?collision_id=${id}`;
const permittedSources = new Set([...samples, pedestrian].map(sample => recordUrl(sample.id)).concat(edgeIds.map(recordUrl)));
const prefix = ({ filter = 'cyclist' }) => `Where were ${filter}s injured in reported crashes within half a mile of `;
const suffix = ' in 2025?';

async function check(browser, mobile) {
  const width = mobile ? 390 : 1440;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, timezoneId: 'America/New_York',
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  const requests = [];
  const errors = [];
  const act = mobile ? 'tap' : 'click';
  try {
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const source = permittedSources.has(url.href) && request.isNavigationRequest();
      const allowed = request.method() === 'GET' && (source || url.origin === origin && !url.search && asset.test(url.pathname));
      requests.push({ url, allowed, source, headers: await request.allHeaders(), data: request.postData() });
      return allowed ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', error => errors.push(error.message));
    assert.equal((await page.goto(origin))?.status(), 200);
    const input = page.getByRole('textbox', { name: 'Your question' });
    const submit = page.locator('form.query button.search-button');
    const title = 'Traffic crashes near you';
    const reply = page.getByRole('region', { name: title, exact: true });
    const map = reply.locator('.local-results-map');
    const list = reply.locator('.crash-list');
    const reset = reply.getByRole('button', { name: 'New question', exact: true });
    const autocomplete = page.getByRole('listbox', { name: 'Matching NYC addresses' });
    await page.getByRole('group', { name: 'Around your block tools' })
      .getByRole('button', { name: title, exact: true }).waitFor();
    const question = sample => prefix(sample) + `${sample.street}, ${sample.borough} ${sample.zip}` + suffix;

    async function typeToAddress(text, caret) {
      await input.fill(text);
      await input.evaluate((element, cursor) => element.setSelectionRange(cursor, cursor), caret);
      await input.press('ArrowLeft');
      await input.press('ArrowRight');
    }

    async function run(sample, useAutocomplete) {
      if (await reset.isVisible()) await reset[act]();
      if (useAutocomplete) {
        const typed = prefix(sample) + sample.street + (sample.borough === 'Brooklyn' ? '' : ', ' + sample.borough);
        await typeToAddress(typed + suffix, typed.length);
        const expected = autocomplete.getByRole('option', { name: `${sample.street} ${sample.borough} ${sample.zip}`, exact: true });
        await expected.waitFor();
        if (mobile) await expected.tap();
        else {
          await input.press('ArrowDown');
          await input.press('Enter');
        }
        assert.equal(await input.inputValue(), question(sample));
      } else await input.fill(question(sample));
      assert.equal((await submit.innerText()).trim(), 'Find traffic crashes');
      await submit[act]();
    }

    async function expectResult(sample) {
      const filter = sample.filter ?? 'cyclist';
      await reply.getByText(`${sample.crashes} reported crashes with ${filter} injuries`, { exact: true }).waitFor();
      await reply.getByText(`${sample.injuries} ${filter}s injured`, { exact: true }).waitFor();
      await reply.locator('.crash-totals').getByText(`${sample.pins} map points`, { exact: true }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (!sample.pins) {
        assert.equal(await map.count(), 0);
        return;
      }
      await map.getByRole('img', { name: 'Reported traffic crashes map' }).waitFor();
      await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await map.locator('.local-marker').count(), sample.pins);
      await map.getByRole('button', { name: `1. ${sample.first}`, exact: true }).waitFor();
    }

    async function openSource(link, id, filter) {
      const url = recordUrl(id);
      assert.equal(await link.getAttribute('href'), url);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      const [popup, navigation] = await Promise.all([
        page.waitForEvent('popup'),
        context.waitForEvent('request', { predicate: request => request.url() === url && request.isNavigationRequest() }),
        link[act](),
      ]);
      try {
        const response = await navigation.response();
        assert.equal(response?.status(), 200);
        const [record] = await response.json();
        assert.equal(record.collision_id, id);
        assert.match(record.crash_date, /^2025-/);
        assert.ok(Number(record[filter === 'pedestrian' ? 'number_of_pedestrians_injured' : 'number_of_cyclist_injured']) > 0);
        assert.equal(await navigation.headerValue('referer'), null);
        assert.equal(navigation.postData(), null);
        assert.doesNotMatch(JSON.stringify(await navigation.allHeaders()), privateText);
      } finally { await popup.close(); }
    }

    const pinCollisions = {};
    for (const sample of [...samples, pedestrian]) {
      await run(sample, samples.includes(sample));
      await expectResult(sample);
      await list.locator('summary')[act]();
      const rows = list.locator('ol > li');
      assert.equal(await rows.count(), sample.pins);
      const perPin = await rows.evaluateAll(elements => elements.map(row => row.querySelectorAll('a').length));
      assert.equal(perPin.reduce((a, b) => a + b, 0), sample.crashes);
      assert.equal(perPin.filter(num => num > 1).length, sample.shared);
      const link = rows.first().locator(`a[href="${recordUrl(sample.id)}"]`);
      await openSource(link, sample.id, sample.filter);

      if (sample.borough === 'Brooklyn') {
        const pin = map.getByRole('button', { name: '26. BERGEN ST & SMITH ST', exact: true });
        if (mobile) await pin.tap();
        else {
          await pin.hover();
          await map.getByRole('tooltip').getByText(/2 reported crashes/).waitFor();
          await page.keyboard.press('Escape');
          await pin.press('Enter');
        }
        const detail = map.getByRole('region', { name: 'BERGEN ST & SMITH ST', exact: true });
        assert.match(await detail.innerText(), /Feb 27, 2025/);
        assert.match(await detail.innerText(), /Aug 4, 2025/);
        const edgeLinks = detail.getByRole('link');
        assert.deepEqual(await edgeLinks.evaluateAll(links => links.map(link => new URL(link.href).searchParams.get('collision_id'))), edgeIds);
        await openSource(edgeLinks.first(), edgeIds[0], 'cyclist');
      }
      if (!sample.filter) {
        await map.scrollIntoViewIfNeeded();
        if (mobile && sample.pins > 20) {
          const viewport = map.getByRole('region', { name: 'Scrollable reported traffic crashes map' });
          await viewport.waitFor();
          assert.equal(await viewport.getAttribute('tabindex'), '0');
          const scrolled = await viewport.evaluate(element => {
            element.scrollLeft = element.scrollWidth;
            return element.scrollLeft;
          });
          assert.ok(scrolled > 0);
        }
        pinCollisions[sample.borough] = await map.locator('.local-marker').evaluateAll(markers => {
          const boxes = markers.map(marker => marker.getBoundingClientRect());
          return boxes.filter((box, i) => boxes.slice(0, i).some(other => Math.abs(other.x - box.x) < 18 && Math.abs(other.y - box.y) < 18)).length;
        });
        assert.equal(pinCollisions[sample.borough], 0, sample.borough);
      }
    }

    await run(empty, false);
    await expectResult(empty);
    for (const unsupported of [
      { text: question(samples[0]).replace('2025', '2024'), message: /covers the 2025 calendar year/ },
      { text: question(samples[0]).replace('half a mile', '1.5 miles'), message: /uses a half-mile straight-line radius/ },
    ]) {
      await reset[act]();
      await input.fill(unsupported.text);
      await submit[act]();
      await reply.getByText(unsupported.message).waitFor();
      assert.equal(await map.count(), 0);
    }

    await reset[act]();
    const ambiguous = prefix(samples[0]) + '350 5 Ave';
    await typeToAddress(ambiguous + suffix, ambiguous.length);
    await autocomplete.getByRole('option', { name: /350 5 Ave Manhattan 10118/ }).waitFor();
    await autocomplete.getByRole('option', { name: /350 5 Ave Brooklyn 11215/ }).waitFor();
    assert.equal(await reply.count(), 0);

    assert.equal(requests.filter(({ url }) => url.pathname === '/traffic-crashes/PROVENANCE.json').length, 1);
    assert.equal(requests.filter(({ url }) => /\/traffic-crashes\/crashes-[a-f0-9]+\.json\.gz$/.test(url.pathname)).length, 1);
    for (const request of requests) {
      assert.ok(request.allowed, request.url.href);
      assert.equal(request.data, null);
      assert.doesNotMatch(decodeURIComponent(request.url.href) + JSON.stringify(request.headers), privateText);
    }

    const onlineRequests = requests.length;
    await context.setOffline(true);
    for (const sample of samples) {
      await run(sample, false);
      await expectResult(sample);
    }
    assert.equal(requests.length, onlineRequests);
    assert.deepEqual(errors, []);

    console.log(JSON.stringify({ width, boroughs: samples.map(({ borough, crashes, injuries, pins, shared }) =>
      ({ borough, crashes, injuries, pins, shared })), pedestrian: { crashes: 21, injured: 22, pins: 15 },
      addressAutocomplete: true, zeroAndOutOfScope: true, pinCollisions, officialRecordsOpened: requests.filter(r => r.source).length,
      fixedAssetRequests: requests.filter(r => !r.source).length, warmedOfflineRequests: 0 }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4246', '--strictPort'],
      { stdio: ['ignore', 'ignore', 'inherit'] });
    for (let tries = 0; ; tries++) {
      if ((await fetch(origin).catch(() => null))?.ok) break;
      if (tries >= 70 || server.exitCode !== null) throw new Error('Vite preview did not start.');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME || undefined });
  console.log(`Chromium ${browser.version()} on ${origin}`);
  for (const mobile of [false, true]) await check(browser, mobile);
} finally {
  await browser?.close();
  server?.kill();
}
