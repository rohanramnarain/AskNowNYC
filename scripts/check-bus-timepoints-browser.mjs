import { examples } from './bus-timepoint-examples.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const origin = process.argv[2] ? new URL(process.argv[2]).origin : 'http://127.0.0.1:4296';
const manifest = JSON.parse(readFileSync('src/bus-performance/timepoints-manifest.json', 'utf8'));
const dataPath = `/bus-performance/${manifest.asset.file}`;
const allowed = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|boundaries\/districts\.json$|bus-performance\/monthly-v1\.json\.gz$)/;
const canary = /segment-private-check|360(?:%20|\+| )Adams/i;
async function verify(browser, mobile) {
  const activate = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
  const requests = [];
  const violations = [];
  const errors = [];
  try {
    await context.addInitScript(mobile => {
      if (mobile) {
        Object.defineProperty(navigator, 'share', { value: async ({ url }) => { window.sharedTimepoints = url; } });
        Object.defineProperty(navigator, 'canShare', { value: () => true });
      } else {
        Object.defineProperty(navigator, 'share', { value: undefined });
        Object.defineProperty(navigator, 'clipboard', { value: {
          writeText: async url => { window.sharedTimepoints = url; },
        } });
      }
    }, mobile);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      try {
        assert.equal(url.origin, origin);
        assert.deepEqual([request.method(), request.postData(), url.search], ['GET', null, '']);
        const headers = await request.allHeaders();
        assert.doesNotMatch(url.href + JSON.stringify(headers), canary);
        assert.equal(headers.range, undefined, 'Route selection must never send byte ranges');
        assert.ok(url.pathname === dataPath || allowed.test(url.pathname), `Unexpected request ${url.pathname}`);
      } catch (error) {
        violations.push(error.message);
        return route.abort();
      }
      requests.push(url.pathname);
      return route.continue();
    });
    const openPage = async url => {
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      page.on('pageerror', error => errors.push(error.message));
      page.on('websocket', socket => violations.push(`Unexpected WebSocket ${socket.url()}`));
      assert.equal((await page.goto(url))?.status(), 200);
      return page;
    };
    const page = await openPage(origin);
    const field = page.getByRole('textbox', { name: 'Your question' });
    const submit = page.locator('form.query button[type="submit"]');
    const bus = page.getByRole('region', { name: 'Bus performance', exact: true });
    const ask = async text => {
      await field.fill(text);
      await submit[activate]();
    };
    const startOver = () => bus.getByRole('button', { name: 'New question', exact: true })[activate]();
    const downloads = () => requests.filter(path => path === dataPath).length;
    async function replayShare(stopIds, answers) {
      await page.evaluate(() => { delete window.sharedTimepoints; });
      await bus.getByRole('button', { name: 'Share', exact: true })[activate]();
      await page.waitForFunction(() => typeof window.sharedTimepoints === 'string');
      const shared = new URL(await page.evaluate(() => window.sharedTimepoints));
      assert.equal(shared.origin, origin);
      assert.equal(shared.pathname, '/');
      assert.equal(shared.search, '');
      assert.match(shared.hash, /^#question-v1=/);
      const payload = JSON.parse(decodeURIComponent(shared.hash.slice('#question-v1='.length)));
      assert.deepEqual(Object.keys(payload).sort(), ['area', 'question']);
      assert.equal(payload.area, 'bus-performance');
      assert.ok(payload.question.includes(stopIds));
      assert.doesNotMatch(decodeURIComponent(shared.href), canary);
      const recipient = await openPage(shared.href);
      try {
        const reused = recipient.getByRole('region', { name: 'Bus performance', exact: true });
        const load = reused.getByRole('button', { name: 'Load timepoint data', exact: true });
        await load.waitFor();
        const beforeConsent = downloads();
        await load[activate]();
        for (const answer of answers) await reused.getByText(answer, { exact: true }).waitFor();
        assert.equal(downloads(), beforeConsent, 'A recipient should reuse the cached public pack after consent');
      } finally {
        await recipient.close();
      }
    }
    await ask('Compare M15 SBS weekday bus speeds in November 2025 and November 2026.');
    await bus.getByText(/M15 averaged 7\.66 mph/).waitFor();
    assert.equal(downloads(), 0);
    await startOver();

    for (const [index, [route, from, to, averages, trips]] of examples.entries()) {
      const prompt = `Compare ${route} timepoints from ${from} to ${to}.`;
      await ask(index === 0 ? `${prompt.slice(0, -1)}, segment-private-check near 360 Adams St.` : prompt);
      if (index === 0) {
        const load = bus.getByRole('button', { name: 'Load timepoint data', exact: true });
        await load.waitFor();
        assert.ok((await bus.innerText()).includes((manifest.asset.bytes / 1_000_000).toFixed(2) + ' MB'));
        assert.equal(downloads(), 0);
        await load[activate]();
      }
      for (const average of averages) await bus.getByText(`${average} min`, { exact: true }).waitFor();
      for (const count of trips) await bus.getByText(new RegExp(`^${count} reported trips`)).waitFor();
      await bus.getByRole('img', { name: /MTA timepoint map/ }).waitFor();
      assert.equal(await bus.getByRole('link', { name: 'MTA Bus Route Segment Speeds' }).getAttribute('href'),
        'https://data.ny.gov/Transportation/MTA-Bus-Route-Segment-Speeds-Beginning-2025/kufs-yh3x');
      if (index === 0) {
        await bus.getByText(/conflicting day\/hour groups? (was|were) excluded/).waitFor();
        const marker = bus.getByRole('button', { name: /^1\. FLATBUSH AV\/CHURCH AV$/ });
        if (mobile) await marker.tap();
        else await marker.press('Enter');
        await bus.getByText('Starting timepoint · stop 308348', { exact: true }).waitFor();
        await bus.getByRole('button', { name: 'Close map details' })[activate]();
        await replayShare('from stop 308348 to stop 306325', ['6.27 min', '6.14 min']);
      }
      await startOver();
    }
    assert.equal(downloads(), 1);

    await ask('Compare B41 timepoints on weekday mornings from Flatbush Av to Flatbush Av.');
    await bus.getByText(/More than one published segment matches/).waitFor();
    const select = bus.getByLabel('Measured timepoint pair');
    const options = await select.locator('option').allTextContents();
    assert.ok(options.some(option => option.includes('Northbound') && option.includes('Local')));
    assert.ok(options.some(option => option.includes('Southbound') && option.includes('Limited')));
    assert.equal(await bus.locator('.bus-chart').count(), 0);
    const target = options.findIndex(option => option.startsWith('FLATBUSH AV/ATLANTIC AV → FLATBUSH AV/OCEAN AV · Southbound · Limited'));
    assert.ok(target > 0, 'expected a southbound B41 timepoint pair');
    await select.selectOption({ index: target });
    await bus.getByRole('button', { name: 'Check timepoints', exact: true })[activate]();
    await bus.getByText('11.53 min', { exact: true }).waitFor();
    await bus.getByText('11.05 min', { exact: true }).waitFor();
    await startOver();

    await ask('Compare B41 Limited southbound weekday morning timepoints from Flatbush Av/Ocean Av to Flatbush Av/Church Av.');
    const orderPicker = bus.getByLabel('Measured timepoint pair');
    await orderPicker.waitFor();
    const orderOptions = await orderPicker.locator('option:not([value=""])').allTextContents();
    assert.equal(orderOptions.length, 2);
    assert.ok(orderOptions.some(label => label.includes('November 2025') && label.includes('Order 15')));
    assert.ok(orderOptions.some(label => label.includes('November 2026') && label.includes('Order 14')));
    assert.equal(await bus.locator('.bus-chart').count(), 0);
    await startOver();

    await ask('Compare northbound T403 local timepoints on weekdays from Lafayette Av/Nostrand Av to Jackson Av/45 Av.');
    await bus.getByText('No published row', { exact: true }).waitFor();
    await bus.getByText('34.18 min', { exact: true }).waitFor();
    assert.match(await bus.locator('.bus-headline').innerText(), /^Published timepoint travel times$/);
    await replayShare('from stop 901697 to stop 904981', ['No published row', '34.18 min']);
    // Playwright routing disables the browser's HTTP cache for worker scripts.
    // Check a warm worker here. The loopback B36 --cache-check also tests
    // offline startup *after* termination with the real script cache.
    const beforeOffline = downloads();
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    await startOver();

    await ask('Compare T403 timepoints in December 2026.');
    await bus.getByText(/The timepoint snapshot covers November 2025 and November 2026/).waitFor();
    await startOver();

    await ask('Did the B41 get faster after the Flatbush bus lanes opened?');
    assert.equal(await bus.getByRole('link', { name: 'Open the B41 Busway Explorer' }).getAttribute('href'),
      'https://chromatika.net/experiments/B41/');

    await startOver();
    await ask('Compare SIM1 express northbound weekday morning timepoints from Greenwich St/Battery Pl to Church St/Worth St.');
    await bus.getByText('9.98 min', { exact: true }).waitFor();
    assert.equal(downloads(), beforeOffline);
    assert.equal(downloads(), 1);
    assert.deepEqual(await page.evaluate(async () => [location.search, location.hash, Object.keys(localStorage),
      Object.keys(sessionStorage), await indexedDB.databases(), await caches.keys()]), ['', '', [], [], [], ['asknownyc-snapshots-v1']]);
    const cached = await page.evaluate(async () => (await (await caches.open('asknownyc-snapshots-v1')).keys()).map(key => key.url));
    assert.deepEqual(cached, [origin + dataPath]);
    assert.deepEqual(await context.cookies(), []);
    assert.deepEqual(violations, []);
    assert.deepEqual(errors, []);
    console.log(`${mobile ? 'Mobile' : 'Desktop'}: five verified comparisons, both B41 directions, ambiguous stops, conflicting bins, missing periods, endpoint pins, two share replays, opt-in, privacy, and offline passed. ${downloads()} public pack download across three tabs, ${requests.length} fixed requests.`);
  } finally {
    await context.close();
  }
}

const server = process.argv[2] ? undefined : spawn(process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4296', '--strictPort'],
  { stdio: 'inherit' });
let browser;
try {
  for (let attempt = 0; server; attempt++) {
    try { if ((await fetch(origin)).ok) break; } catch {}
    if (attempt === 50 || server.exitCode !== null) throw new Error('The preview server did not start.');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ headless: true, ...(process.env.ASKNOWNYC_CHROME ? { executablePath: process.env.ASKNOWNYC_CHROME } : {}) });
  console.log(`Headless Chrome ${browser.version()}`);
  await verify(browser, false);
  await verify(browser, true);
} finally {
  await browser?.close();
  server?.kill();
}
