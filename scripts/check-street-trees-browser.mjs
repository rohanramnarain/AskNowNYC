import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4195';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const screenshotDir = process.env.ASKNOWNYC_TREE_SCREENSHOTS;
const cases = [
  { short: '360 Adams St', mailing: '360 Adams St, Brooklyn', label: /360 Adams St.*Brooklyn 11201/i, confirmed: 78, newer: 7, closest: 3638886 },
  { short: '11814 Hillside Ave', mailing: '11814 Hillside Ave, Richmond Hill, NY 11418', label: /118-14 Hillside Ave.*Queens 11418/i, confirmed: 86, newer: 0, closest: 6418016 },
  { short: '7950 Bell Blvd', mailing: '7950 Bell Blvd, Queens 11364', label: /79-50 Bell Blvd.*Queens 11364/i, confirmed: 71, newer: 0, closest: 4676784 },
];
const assets = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|street-trees\/(?:PROVENANCE\.json|trees-[a-f0-9]{16}\.bin\.gz)$)/;
const sensitive = /360(?:%20|\s|\+)Adams|118-?14(?:%20|\s|\+)Hillside|79-?50(?:%20|\s|\+)Bell|(?:73\.9892|40\.6939|73\.8317|40\.7008|73\.7555|40\.7345)|what street trees|Richmond Hill/i;

async function check(browser, width) {
  const mobile = width < 600;
  const action = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 },
    hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
  try {
    const requests = [];
    context.on('request', request => requests.push(request));
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      return url.origin === origin && !url.search && request.method() === 'GET' && assets.test(url.pathname)
        ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(20_000);
    assert.ok((await page.goto(origin)).ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    const category = page.getByRole('group', { name: 'What to search' }).getByRole('button', { name: 'Street trees', exact: true });
    const submit = page.getByRole('button', { name: 'Map street trees' });
    const reply = page.getByRole('region', { name: 'Street trees near you' });
    const reset = () => reply.getByRole('button', { name: 'New question' })[action]();
    const map = reply.getByRole('img', { name: /Street tree map near/ });
    let sources;
    const lookupDurations = [];

    async function lookup(sample, autocomplete) {
      const draft = autocomplete ? sample.short : sample.mailing;
      await input.fill(`What street trees are near ${draft}?`);
      if (autocomplete) {
        await input.press('ArrowLeft');
        const option = page.getByRole('option', { name: sample.label });
        await option.waitFor();
        if (mobile) await option.tap();
        else {
          await input.press('ArrowDown');
          await input.press('Enter');
        }
        assert.match(await input.inputValue(), sample.label);
      }
      assert.equal(await category.getAttribute('aria-pressed'), 'true');
      const started = performance.now();
      await submit[action]();
      await reply.getByText(`${sample.confirmed} confirmed street trees`, { exact: true }).waitFor().catch(async error => {
        throw new Error(`Street-tree reply at ${width}px: ${await reply.allTextContents()}. Browser errors: ${errors.join(', ')}`, { cause: error });
      });
      await reply.getByText(`${sample.newer} newer plantings`, { exact: true }).waitFor();
      await map.locator('.street-tree-roads[d^="M"]').waitFor({ state: 'attached' });
      return Math.round(performance.now() - started);
    }

    for (const sample of cases) {
      lookupDurations.push(await lookup(sample, true));
      if (screenshotDir) {
        await mkdir(screenshotDir, { recursive: true });
        await reply.screenshot({ path: resolve(screenshotDir, `street-trees-${sample.closest}-${width}.png`), animations: 'disabled' });
      }
      assert.equal(await map.locator('.district-map-pin').count(), 1);
      assert.match(await reply.locator('.street-tree-scope').innerText(), sample.label);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (sample.newer) {
        await reply.getByText(/older planting-space file still lists those sites as empty/).waitFor();
        await reply.getByText(/Tree Points updated December 10, 2026\. Planting Spaces updated October 22, 2026/).waitFor();
      }
      await reply.getByText('Explore tree records', { exact: true })[action]();
      const confirmed = reply.getByRole('region', { name: 'Confirmed trees', exact: true });
      const newer = reply.getByRole('region', { name: 'Newer plantings', exact: true });
      const mappedTotal = async status => await map.locator(`.street-tree-marker[data-status="${status}"]`)
        .evaluateAll(markers => markers.reduce((count, mark) => count + Number(mark.dataset.count), 0));
      assert.equal(await mappedTotal('confirmed'), sample.confirmed);
      assert.equal(await mappedTotal('newer'), sample.newer);
      assert.equal(await confirmed.getByRole('button').count(), sample.confirmed);
      assert.equal(await newer.getByRole('button').count(), sample.newer);
      const first = confirmed.getByRole('button').first();
      if (mobile) await first.tap();
      else await first.press('Enter');
      assert.equal(await first.getAttribute('aria-pressed'), 'true');
      await reply.getByRole('status').filter({ hasText: `NYC Parks ID ${sample.closest}` }).waitFor();
      await map.locator('.street-tree-marker[data-selected="true"]').waitFor({ state: 'attached' });
      sources = await reply.getByRole('list', { name: 'Street tree sources' }).getByRole('link').evaluateAll(links =>
        links.map(({ href, rel }) => [href, rel]));
      await reset();
      assert.equal(await input.inputValue(), '');
    }
    assert.deepEqual(sources, [
      ['https://data.cityofnewyork.us/d/hn5i-inap', 'noreferrer'],
      ['https://data.cityofnewyork.us/d/82zj-84is', 'noreferrer'],
      ['https://treemap.lincolnrestler.nyc/', 'noreferrer'],
      [`${origin}/street-trees/PROVENANCE.json`, 'noreferrer'],
    ]);

    const before = requests.length;
    await context.setOffline(true);
    for (const sample of cases) {
      await lookup(sample, false);
      await reset();
    }
    assert.equal(requests.length, before, 'A warmed address and map lookup must make zero requests');
    await context.setOffline(false);

    const fetched = [];
    for (const request of requests) {
      const url = new URL(request.url());
      assert.equal(url.origin, origin);
      assert.equal(url.search, '');
      assert.equal(request.method(), 'GET');
      assert.equal(request.postData(), null);
      assert.match(url.pathname, assets);
      assert.doesNotMatch(request.url(), sensitive);
      assert.doesNotMatch(JSON.stringify(await request.allHeaders()), sensitive);
      if (url.pathname.startsWith('/street-trees/')) fetched.push(url.pathname);
    }
    assert.equal(fetched.length, 2);
    assert.equal(page.url(), `${origin}/`);
    assert.deepEqual(errors, []);

    await lookup(cases[0], false);
    const sourcePopups = [];
    if (origin !== local) await context.unroute('**/*');
    for (const [url] of sources) {
      if (origin === local) {
        await context.route(url, route => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Source destination</title>' }));
      }
      const href = url.startsWith(origin) ? new URL(url).pathname : url;
      const link = reply.getByRole('list', { name: 'Street tree sources' }).locator(`a[href="${href}"]`);
      const [source, initial] = await Promise.all([
        context.waitForEvent('page'),
        context.waitForEvent('request', { predicate: request => request.isNavigationRequest() && request.url() === url }),
        link[action](),
      ]);
      assert.equal(await initial.headerValue('referer'), null);
      await source.waitForURL(target => target.href !== 'about:blank' && target.protocol !== 'chrome-error:', { waitUntil: 'domcontentloaded' });
      let final = initial;
      while (final.redirectedTo()) final = final.redirectedTo();
      const response = await final.response();
      assert.equal(response?.status(), 200, `Source response for ${url}`);
      assert.equal(source.url(), final.url());
      assert.equal(await source.evaluate(() => document.referrer), '');
      if (origin !== local && url.startsWith(origin)) assert.equal((await response.json()).schema, 2);
      sourcePopups.push(response.status());
      await source.close();
    }
    console.log(JSON.stringify({ width, counts: cases.map(({ confirmed, newer }) => [confirmed, newer]),
      lookupDurations, offlineRequests: 0, requests: before, assets: fetched, sourcePopups }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4195', '--strictPort'], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', text => { if (text.toString().includes(local)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  console.log(`Chrome ${browser.version()}`);
  for (const width of [1440, 390]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
