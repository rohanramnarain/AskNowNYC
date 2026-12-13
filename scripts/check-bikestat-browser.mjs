import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const manifest = JSON.parse(await readFile(new URL('../dist/bikestat/PROVENANCE.json', import.meta.url), 'utf8'));
const home = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
const script = home.match(/<script\b[^>]*\bsrc="([^"]*\/home-[^"]+\.js)"/)?.[1];
assert.ok(script, 'Build the site before running the browser check');

// Counts come from independently joining NYC Open Data records to Planning's 26c districts.
// The marker counts use BikeStat's published display coordinates for those same record IDs.
const expected = [
  ['Manhattan', 5, 363, 45],
  ['Bronx', 2, 35, 17],
  ['Brooklyn', 4, 53, 27],
  ['Queens', 9, 91, 33],
  ['Staten Island', 1, 45, 29],
];
const sourceLinks = [
  'https://bikestat.beta.nyc/',
  'https://data.cityofnewyork.us/d/bme5-7ty4',
  'https://data.cityofnewyork.us/d/57p3-pdcj',
];
const bikeFiles = ['/bikestat/PROVENANCE.json', ...Object.values(manifest.assets).map(({ file }) => '/bikestat/' + file)].sort();

let preview;
let browser;

async function startPreview() {
  const origin = 'http://127.0.0.1:4193';
  preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4193', '--strictPort'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((ready, fail) => {
    const timer = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
    preview.stdout.on('data', output => {
      if (output.toString().includes(origin)) {
        clearTimeout(timer);
        ready();
      }
    });
    preview.once('exit', code => {
      clearTimeout(timer);
      fail(new Error(`Preview exited with code ${code}`));
    });
  });
  return origin;
}

function assertLocal(requests, origin) {
  for (const request of requests) {
    const url = new URL(request.url());
    assert.equal(url.origin, origin, 'Unexpected request origin');
    assert.equal(url.search, '', 'A lookup put data in a request URL');
    assert.equal(request.method(), 'GET');
    assert.equal(request.postData(), null);
    assert.match(url.pathname, /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|data\/[\w.-]+$|boundaries\/districts\.json$|bikestat\/[\w.-]+$)/);
    assert.doesNotMatch(JSON.stringify(request.headers()), /Oakland Gardens|219-?55 67|350 5 Ave/i);
  }
}

async function checkBrowser(origin, mobile) {
  const width = mobile ? 390 : 1440;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile, hasTouch: mobile,
    deviceScaleFactor: mobile ? 3 : 1, serviceWorkers: 'block',
  });
  try {
    const requests = [];
    context.on('request', request => requests.push(request));
    await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'connection', { get: () => ({ saveData: true }) }));
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(16_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    assert.equal((await page.goto(origin)).status(), 200);
    assert.equal(await page.locator('script[type=module][src]').getAttribute('src'), script);
    const prompt = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: 'BikeStat summonses' });
    const form = page.getByRole('form', { name: 'Search BikeStat summonses' });
    const search = form.getByRole('button', { name: 'Check BikeStat', exact: true });
    const action = mobile ? 'tap' : 'click';
    const category = page.getByRole('group', { name: 'What to search' }).getByRole('button', { name: 'BikeStat', exact: true });
    async function reset() {
      await reply.getByRole('button', { name: 'New question' })[action]();
      assert.equal(await prompt.inputValue(), '');
    }
    async function ask(question) {
      await prompt.fill(question);
      await search[action]();
      await reply.waitFor();
    }
    if (mobile) await category.tap();
    else await category.press('Enter');
    assert.equal(await category.getAttribute('aria-pressed'), 'true');
    assert.equal(await search.isDisabled(), true);
    await page.getByRole('group', { name: 'Suggested BikeStat question' }).getByRole('button').waitFor();
    assert.ok(!requests.some(request => new URL(request.url()).pathname.startsWith('/bikestat/')));
    await prompt.fill('How');
    assert.equal(await category.getAttribute('aria-pressed'), 'true');
    assert.equal(await search.isEnabled(), true);
    const timing = {};
    for (const [borough, district, count, markers] of expected) {
      const start = performance.now();
      await ask(`How many e-bike summonses were reported in ${borough} CD ${district} in 2025?`);
      await reply.getByText(`${count} e-bike summonses reported`, { exact: true }).waitFor();
      await reply.getByText(`${borough} Community District ${district} · 2025`, { exact: true }).waitFor();
      const figure = reply.locator('figure');
      await figure.locator('.bikestat-map-streets[d^="M"]').waitFor({ state: 'attached' });
      await figure.locator('.bikestat-map-routes[d^="M"]').waitFor({ state: 'attached' });
      if (borough === 'Manhattan') {
        timing.firstMapMs = Math.round(performance.now() - start);
        timing.files = await page.evaluate(() => performance.getEntriesByType('resource').filter(entry => {
          const url = new URL(entry.name);
          return /^(?:\/bikestat\/|\/boundaries\/districts\.json$)/.test(url.pathname);
        }).map(entry => ({ file: new URL(entry.name).pathname, ms: Math.round(entry.duration), transfer: entry.transferSize })));
      }
      const bubbles = figure.locator('.bikestat-marker');
      assert.equal(await bubbles.count(), markers);
      const locationList = reply.locator('.bikestat-locations');
      const summary = locationList.locator('summary');
      if (mobile) await summary.tap();
      else await summary.press('Enter');
      assert.equal(await locationList.locator('li').count(), markers);
      const rows = await locationList.locator('li button span:last-child').allTextContents();
      assert.equal(rows.reduce((total, row) => total + parseInt(row.replaceAll(',', ''), 10), 0), count);
      const first = locationList.getByRole('button').first();
      if (mobile) await first.tap();
      else await first.press('Enter');
      assert.equal(await first.getAttribute('aria-pressed'), 'true');
      await figure.locator('.bikestat-marker-focus').waitFor({ state: 'attached' });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Horizontal overflow at ${width}px`);
      if (borough === 'Brooklyn') {
        const links = await reply.getByRole('list', { name: 'BikeStat sources' }).getByRole('link').evaluateAll(elements =>
          elements.map(link => ({ url: link.href, rel: link.rel })));
        assert.deepEqual(links.map(link => link.url), [...sourceLinks, origin + '/bikestat/PROVENANCE.json']);
        assert.ok(links.every(link => link.rel.split(' ').includes('noreferrer')));
        const before = requests.length;
        await reply.getByLabel('Vehicle type').selectOption('all');
        await reply.getByText(/^\d[\d,]* summonses reported$/).waitFor();
        assert.equal(requests.length, before, 'Changing vehicle type should use the loaded count file');
      }
      await reset();
    }
    await ask('Brooklyn Community District 4 in 2025');
    await reply.getByText(/^\d[\d,]* summonses reported$/).waitFor();
    await reset();

    await ask('Show me e-bike summonses in CD 4');
    await reply.getByRole('textbox', { name: 'Address, neighborhood, or district' }).fill('Brooklyn CD 4');
    await reply.getByRole('button', { name: 'Check BikeStat', exact: true })[action]();
    await reply.getByRole('textbox', { name: 'Month or year' }).fill('April 2025');
    await reply.getByRole('button', { name: 'Check BikeStat', exact: true })[action]();
    await reply.getByText('0 e-bike summonses reported', { exact: true }).waitFor();
    assert.equal(await reply.locator('.bikestat-marker').count(), 0);
    await reset();

    for (const [date, answer] of [
      ['2026', /Partial period.*January 2026 through September 2026/],
      ['October 2026', 'No data for this period'],
      ['2020', 'No data for this period'],
    ]) {
      await ask(`Map e-bike tickets in Brooklyn CD 4 in ${date}`);
      await reply.getByText(answer).waitFor();
      await reset();
    }
    await ask('Map e-bike summonses in Brooklyn CD 4 and Queens CD 9 in 2025');
    await reply.getByText(/one NYC community district and one calendar month or year/).waitFor();
    assert.equal(await reply.locator('figure').count(), 0);
    await reset();

    // Choose an address while the cursor is in an unfinished question and then finish the sentence.
    await prompt.fill('How many e-bike summonses were reported near 350 5 Ave');
    const option = page.getByRole('option').filter({ hasText: /^350 5 Ave\s*,?\s*Manhattan 10118$/i });
    await option.waitFor();
    await option[action]();
    await prompt.press('End');
    await prompt.pressSequentially(' in 2025?');
    await search[action]();
    await reply.getByText('363 e-bike summonses reported', { exact: true }).waitFor();
    await reply.getByText('Manhattan Community District 5 · 2025', { exact: true }).waitFor();
    await reply.getByText('These figures cover the whole community district.', { exact: true }).waitFor();
    await reply.getByText('Searched address', { exact: true }).waitFor();
    await reset();
    await ask('Map e-bike summonses in the community district at the same address in 2025');
    await reply.getByText('363 e-bike summonses reported', { exact: true }).waitFor();
    await reset();

    async function supplyYear() {
      await reply.getByRole('textbox', { name: 'Month or year' }).fill('2025');
      await reply.getByRole('button', { name: 'Check BikeStat', exact: true })[action]();
      await reply.getByText('Queens Community District 11 · 2025', { exact: true }).waitFor();
      await reply.getByText('40 e-bike summonses reported', { exact: true }).waitFor();
    }
    await ask('how many e-bike summons were there in oakland gardens');
    await reply.getByText(/Oakland Gardens is listed in Queens Community District 11. Which calendar month/).waitFor();
    await supplyYear();
    await reset();

    await ask('How many e-bike tickets were there near 21955 67th Ave, Oakland Gardens, NY 11364?');
    await reply.getByText(/That address is in Queens Community District 11. Which calendar month/).waitFor();
    await supplyYear();
    await reply.getByText('Searched address', { exact: true }).waitFor();
    await reset();

    await ask('How many e-bike tickets were there in 2025?');
    await reply.getByRole('textbox', { name: 'Address, neighborhood, or district' }).fill('21955 67th Ave, Oakland Gardens, NY 11364');
    await reply.getByRole('button', { name: 'Check BikeStat', exact: true })[action]();
    await reply.getByText('40 e-bike summonses reported', { exact: true }).waitFor();
    await reply.getByText('Searched address', { exact: true }).waitFor();
    await reset();

    await ask('How many e-bike tickets were there in Richmond Hill, Queens in 2025?');
    const choices = reply.getByRole('group', { name: 'Matching community districts' });
    await choices.getByRole('button', { name: 'Queens Community District 10', exact: true }).waitFor();
    await choices.getByRole('button', { name: 'Queens Community District 9', exact: true })[action]();
    await reply.getByText('91 e-bike summonses reported', { exact: true }).waitFor();
    await reset();

    await context.setOffline(true);
    await ask('Map e-bike tickets in Brooklyn CD 4 in March 2025');
    await reply.getByText('24 e-bike summonses reported', { exact: true }).waitFor();
    await reply.locator('.bikestat-map-streets[d^="M"]').waitFor({ state: 'attached' });
    await context.setOffline(false);
    assert.equal(page.url(), origin + '/');
    assert.deepEqual(errors, []);
    assertLocal(requests, origin);
    assert.deepEqual(requests.map(request => new URL(request.url()).pathname).filter(path => path.startsWith('/bikestat/')).sort(), bikeFiles);
    return { profile: mobile ? 'emulated mobile Chrome' : 'desktop Chrome', width, timing, requests: requests.length };
  } finally {
    await context.close();
  }
}

async function checkCancellation(origin, mobile) {
  const context = await browser.newContext({ viewport: { width: mobile ? 390 : 1440, height: 850 }, isMobile: mobile, hasTouch: mobile });
  const action = mobile ? 'tap' : 'click';
  let release;
  let hit;
  const hold = new Promise(resolve => { release = resolve; });
  const intercepted = new Promise(resolve => { hit = resolve; });
  try {
    await context.route('**/boundaries/districts.json', async route => {
      hit();
      await hold;
      await route.continue();
    });
    const page = await context.newPage();
    await page.goto(origin);
    const prompt = page.getByRole('textbox', { name: 'Your question' });
    const question = 'Map e-bike tickets in Brooklyn CD 4 in 2025';
    await prompt.fill(question);
    await page.getByRole('button', { name: 'Check BikeStat', exact: true })[action]();
    await Promise.race([intercepted, page.getByText('53 e-bike summonses reported').waitFor().then(() => assert.fail('Expected an intercepted boundary request'))]);
    const [response] = await Promise.all([
      page.waitForResponse('**/boundaries/districts.json'),
      (async () => {
        await page.getByRole('button', { name: 'District maps', exact: true })[action]();
        release();
      })(),
    ]);
    assert.equal(await response.finished(), null);
    assert.equal(await page.getByRole('region', { name: 'BikeStat summonses' }).count(), 0);
    await prompt.fill(question);
    await page.getByRole('button', { name: 'Check BikeStat', exact: true })[action]();
    await page.getByText('53 e-bike summonses reported', { exact: true }).waitFor();
  } finally {
    release();
    await context.close();
  }
}

try {
  const origin = process.argv[2] ? new URL(process.argv[2]).origin : await startPreview();
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  const results = [];
  for (const mobile of [false, true]) {
    results.push(await checkBrowser(origin, mobile));
    await checkCancellation(origin, mobile);
  }
  console.log(JSON.stringify({ origin, script, version: manifest.version, expected, results }, null, 2));
} finally {
  await browser?.close();
  preview?.kill();
}
