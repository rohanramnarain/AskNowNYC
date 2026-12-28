import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4249';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const depRecord = id => `https://data.cityofnewyork.us/resource/df32-vzax.json?asset_id=${id}`;
const depMap = 'https://experience.arcgis.com/experience/647b00aadb7440dfa4fa561cd02b0db2';
const boroughHall = { address: '360 Adams St', borough: 'Brooklyn', zip: '11201', id: '142227',
  project: 'P.S. 261 K', name: 'P.S. 261', status: 'Constructed', count: 1, pins: 1 };
const samples = [
  boroughHall,
  { address: '1695 Seward Ave', borough: 'Bronx', zip: '10473', id: '185989',
    project: 'P.S. 107 X', name: 'P.S. 107', status: 'Constructed', count: 5, pins: 5 },
  { address: '440 W 53 St', borough: 'Manhattan', zip: '10019', id: '142247',
    project: 'P.S. 111 M', name: 'P.S. 111', status: 'Constructed', count: 1, pins: 1 },
  { address: '120-55 Queens Blvd', borough: 'Queens', zip: '11415', id: '124756',
    project: 'DPR BB-006 Phase 2', name: 'DPR BB-006 Phase 2', status: 'Constructed (Full Maintenance)', count: 23, pins: 12 },
  { address: '567 Tompkins Ave', borough: 'Staten Island', zip: '10305', id: '188326',
    project: 'DeMatti Playground', name: 'DeMatti Playground', status: 'Constructed', count: 4, pins: 4 },
];
const fixedPath = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|rain-gardens\/(?:PROVENANCE\.json|gardens-[a-f\d]{16}\.json\.gz)$|stormwater\/(?:PROVENANCE\.json|flood-[a-f\d]{16}\.(?:json|bin)\.gz)$)/;
const privateText = /(?:360[ +]Adams|1695[ +]Seward|440[ +]W[ +]53|120-55[ +]Queens|567[ +]Tompkins|314[ +]Pacific|65-30[ +]Kissena|350[ +]5[ +]Ave|\b(?:11201|10473|10019|11415|10305|11367|10118)\b|[-+]?\b(?:73|74|40)\.\d{4,}|(?:find|are there any) rain gardens)/i;

async function check(browser, width) {
  const mobile = width < 600;
  const activate = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile,
    hasTouch: mobile, serviceWorkers: 'block' });
  try {
    const appRequests = [];
    let recordRequest;
    let expectedRecord;
    await context.addInitScript(() => {
      window.addressLookups = 0;
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function(message, ...rest) {
        if (typeof message?.text === 'string' && typeof message.exact === 'boolean') window.addressLookups++;
        return send.call(this, message, ...rest);
      };
    });
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const logged = { url, method: request.method(), headers: await request.allHeaders(), body: request.postData() };
      if (expectedRecord && request.isNavigationRequest() && url.href === expectedRecord) {
        recordRequest = logged;
        return route.continue();
      }
      // Check the external map navigation without loading its third-party widgets into the app request audit.
      if (expectedRecord === depMap && url.origin !== origin) return route.abort();
      appRequests.push(logged);
      return url.origin === origin && fixedPath.test(url.pathname) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(18_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    assert.equal((await page.goto(origin)).status(), 200);
    const input = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: 'Rain gardens near you', exact: true });
    const flood = page.getByRole('region', { name: 'Stormwater flooding', exact: true });
    const submit = page.getByRole('button', { name: 'Find rain gardens', exact: true });
    const toolButtons = page.getByRole('group', { name: 'Around your block tools' });
    await toolButtons.getByRole('button', { name: 'Rain gardens near you', exact: true })[activate]();
    await page.getByRole('group', { name: 'Suggested rain garden question' }).getByRole('button').waitFor();
    await input.fill('rain gar');
    await page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option', { name: 'Find rain gardens near [NYC address].' }).waitFor();

    const results = [];
    const citations = [];
    const countLabel = count => `${count} matching ${count === 1 ? 'installation' : 'installations'}`;
    const reset = region => region.getByRole('button', { name: 'New question' })[activate]();
    async function askSample(sample) {
      const { address, borough, zip, name, count, pins } = sample;
      const prefix = `Are there any rain gardens near ${address}`;
      await input.fill(prefix + ' within half a mile?');
      await input.evaluate((node, caret) => node.setSelectionRange(caret, caret), prefix.length);
      await input.press('ArrowLeft');
      await input.press('ArrowRight');
      const choices = page.getByRole('listbox', { name: 'Matching NYC addresses' });
      const option = choices.getByRole('option', { name: `${address} ${borough} ${zip}`, exact: true });
      await option.waitFor();
      if (mobile) await option.tap();
      else {
        const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
        for (let i = 0; i <= index; i++) await input.press('ArrowDown');
        await input.press('Enter');
      }
      assert.equal(await input.inputValue(), `${prefix}, ${borough} ${zip} within half a mile?`);
      await submit[activate]();
      await reply.getByText(`Closest match · ${name}`, { exact: true }).waitFor();
      await reply.getByText(countLabel(count), { exact: true }).waitFor();
      const map = reply.getByRole('img', { name: 'Rain gardens map' });
      await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      await map.locator('.district-map-pin').waitFor({ state: 'attached' });
      assert.equal(await reply.locator('.local-marker').count(), pins);
      const list = reply.getByRole('region', { name: 'Nearby rain garden installations' });
      assert.equal(await list.getByRole('button').first().textContent(), `1${name}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    async function handoff({ address, borough, zip }, useCategory = false) {
      const before = await page.evaluate(() => window.addressLookups);
      const control = useCategory ? toolButtons.getByRole('button', { name: 'Stormwater flooding', exact: true })
        : reply.getByRole('button', { name: 'Check stormwater flooding at this address' });
      await control[activate]();
      const label = `${address}, ${borough} ${zip}`;
      const headline = flood.locator('.stormwater-headline');
      await headline.waitFor();
      const map = flood.getByRole('img', { name: `Stormwater depth map near ${label}`, exact: true });
      await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      await map.locator('.district-map-pin').waitFor({ state: 'attached' });
      assert.equal(await input.inputValue(), `Does the City’s stormwater map show flooding around ${label}?`);
      assert.equal(await page.evaluate(() => window.addressLookups), before, 'Pass the selected point without another address lookup');
      assert.equal(await reply.count(), 0);
      return headline.innerText();
    }

    async function openSource(link, href, verifyPage) {
      assert.equal(await link.getAttribute('href'), href);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      expectedRecord = href;
      const [popup, response] = await Promise.all([
        page.waitForEvent('popup'),
        context.waitForEvent('response', res => res.url() === href && res.request().isNavigationRequest()),
        link[activate](),
      ]);
      assert.equal(response.status(), 200);
      try {
        await verifyPage?.(response);
        assert.equal(await popup.evaluate(() => document.referrer), '');
      } finally {
        await popup.close();
        expectedRecord = undefined;
      }
      assert.equal(recordRequest.method, 'GET');
      assert.equal(recordRequest.headers.referer, undefined);
      assert.equal(recordRequest.body, null);
      assert.doesNotMatch(recordRequest.url.href + JSON.stringify(recordRequest.headers), privateText);
    }

    async function openRecord(container, { id, project, status }) {
      const link = container.getByRole('link', { name: `DEP asset ${id}`, exact: true });
      await openSource(link, depRecord(id), async response => {
        const [record] = await response.json();
        assert.equal(record.asset_id, id);
        assert.equal(record.project_na, project);
        assert.equal(record.status, status);
      });
      citations.push(id);
    }

    for (const sample of samples) {
      await askSample(sample);
      const marker = reply.getByRole('button', { name: `1. ${sample.name}`, exact: true });
      if (sample === boroughHall && !mobile) {
        await marker.hover();
        await reply.getByRole('tooltip').getByText(/School-site installation.*0\.45 mi away/).waitFor();
        await marker.press('Enter');
      } else if (sample.pins < 12) {
        await marker[activate]();
      } else {
        // Select the first result from the list when the map has many closely spaced points.
        await reply.getByRole('region', { name: 'Nearby rain garden installations' })
          .getByRole('button').first()[activate]();
      }
      const details = reply.getByRole('region', { name: sample.name, exact: true });
      if (sample === boroughHall) await details.getByText(/Rain garden · Constructed · School-site installation · 0\.45 mi away/).waitFor();
      if (sample.count > sample.pins) await reply.getByText('Showing the 12 closest of 23 mapped locations.').waitFor();
      await openRecord(details, sample);
      const depth = await handoff(sample);
      if (sample === boroughHall) assert.equal(depth, 'No published depth band at this pin in this scenario');
      results.push({ borough: sample.borough, installations: sample.count, pins: sample.pins, first: sample.id, depth });
      await reset(flood);
    }

    async function ask(question) {
      await input.fill(question);
      await submit[activate]();
      await reply.waitFor();
    }
    await ask('Find rain gardens near 314 Pacific St, Brooklyn 11201');
    await reply.getByText(countLabel(11), { exact: true }).waitFor();
    await reply.getByLabel('Project status').selectOption('construction');
    await reply.getByText('Closest match · Boerum Park', { exact: true }).waitFor();
    await reply.getByText(countLabel(1), { exact: true }).waitFor();
    await openRecord(reply.locator('.rain-garden-answer'), {
      id: '106046', project: 'Boerum Park', status: 'In Construction',
    });
    await reply.getByLabel('Project status').selectOption('all');
    await reply.getByText(countLabel(12), { exact: true }).waitFor();
    await reply.getByLabel('Project status').selectOption('design');
    await reply.getByText('No matching rain gardens in this snapshot').waitFor();
    await reply.getByText(/Within half a mile/).waitFor();
    assert.equal(await reply.locator('time').getAttribute('datetime'), '2026-12-02');
    assert.equal(await reply.locator('.local-marker').count(), 0);
    await reset(reply);

    await ask('Find planned rain gardens near 65-30 Kissena Blvd, Queens 11367');
    assert.equal(await reply.getByLabel('Project status').inputValue(), 'design');
    await reply.getByText('Closest match · Queens College Dining Hall', { exact: true }).waitFor();
    await reply.getByText(countLabel(1), { exact: true }).waitFor();
    await openRecord(reply.locator('.rain-garden-answer'), {
      id: '171120', project: 'Queens College Dining Hall', status: '100% Design Accepted',
    });
    await reply.getByLabel('Project status').selectOption('upcoming');
    await reply.getByText('Closest match · Queens College Dining Hall', { exact: true }).waitFor();
    await reset(reply);

    await ask('Find rain gardens near 350 5 Ave, Manhattan 10118');
    await reply.getByText('No matching rain gardens in this snapshot').waitFor();
    await reply.getByText(/Within half a mile/).waitFor();
    assert.equal(await reply.locator('.local-marker').count(), 0);
    const programMap = reply.getByRole('link', { name: 'DEP Green Infrastructure Program Map' });
    await openSource(programMap, depMap);
    await reset(reply);

    const initial = appRequests.length;
    await context.setOffline(true);
    for (const [index, sample] of samples.entries()) {
      await askSample(sample);
      assert.equal(await handoff(sample, true), results[index].depth);
      await reset(flood);
    }
    assert.equal(appRequests.length, initial);
    assert.equal(page.url(), origin + '/');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const { url, method, headers, body } of appRequests) {
      assert.equal(url.origin, origin);
      assert.match(url.pathname, fixedPath);
      assert.equal(url.search, '');
      assert.equal(method, 'GET');
      assert.equal(body, null);
      assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers), privateText);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ origin, width, results, citations, sourceStatus: 200, programMapStatus: 200,
      fixedAssetGets: initial, warmedOfflineGets: 0, handoffWithoutAddressLookup: true }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4249', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', data => { if (data.toString().includes(local)) { clearTimeout(timeout); ready(); } });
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
