import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkMapPreview } from './check-map-preview.mjs';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4194';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const cityChecks = [['Bronx', 9, 4], ['Brooklyn', 17, 10], ['Manhattan', 10, 3], ['Queens', 3, 3], ['Staten Island', 1, 4]];
let server;
let browser;

async function check(width) {
  const mobile = width < 600;
  const action = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, hasTouch: mobile,
    isMobile: mobile, serviceWorkers: 'block' });
  try {
    const requests = [];
    context.on('request', request => requests.push(request));
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    assert.ok((await page.goto(origin)).ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: 'Food help near you' });
    const category = page.getByRole('group', { name: 'What to search' }).getByRole('button', { name: 'Find food', exact: true });
    const submit = page.getByRole('button', { name: 'Find food sites', exact: true });
    const fixedFoodHelp = 'https://finder.nyc.gov/foodhelp/?mView=map';
    async function reset() {
      await reply.getByRole('button', { name: 'New question' })[action]();
      assert.equal(await input.inputValue(), '');
    }
    async function search(question) {
      await input.fill(question);
      await submit[action]();
      await reply.waitFor();
    }

    // Exercise inferred routing from the default NYC laws mode and type an address mid-sentence.
    const prefix = 'Which food pantries near 360 Adams St';
    await input.fill(prefix + ' serve on Saturdays?');
    await input.evaluate((textarea, offset) => textarea.setSelectionRange(offset, offset), prefix.length);
    await input.press('ArrowLeft');
    await input.press('ArrowRight');
    const option = page.getByRole('option').filter({ hasText: /^360 Adams St\s*,?\s*Brooklyn 11201$/i });
    await option.waitFor();
    if (mobile) await option.tap();
    else {
      await input.press('ArrowDown');
      await input.press('Enter');
    }
    assert.match(await input.inputValue(), /360 Adams St, Brooklyn 11201 serve on Saturdays\?/);
    assert.equal(await category.getAttribute('aria-pressed'), 'true');
    await submit[action]();
    await reply.getByText('3 sites match the published schedule', { exact: true }).waitFor();
    await reply.getByText(/Closest match.*NEXT STEP COMMUNITY CHURCH/).waitFor();
    await reply.locator('.food-lead').getByText(/Saturday · 9 AM–10:30 AM · 2nd, 3rd, and 4th of each month/).waitFor();
    const map = reply.getByRole('img', { name: /Food help map for 360 Adams St/ });
    const figure = reply.locator('.local-results-map');
    await map.waitFor();
    await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    assert.equal(await figure.locator('.local-marker').count(), 3);
    const list = reply.getByRole('region', { name: 'Food help locations' });
    const names = list.locator('.food-location-name');
    assert.equal(await names.count(), 3);
    await checkMapPreview({ page, context, map: figure, list, name: 'NEXT STEP COMMUNITY CHURCH',
      summary: [/Saturday · 9 AM–10:30 AM · 2nd, 3rd, and 4th of each month/], source: fixedFoodHelp, mobile, requests });
    if (mobile) await names.first().tap();
    else await names.first().press('Enter');
    assert.equal(await names.first().getAttribute('aria-pressed'), 'true');
    await figure.locator('.local-marker[data-selected="true"]').waitFor({ state: 'attached' });
    assert.equal(await list.locator('a[href="tel:+17188751858"]').count(), 1);
    assert.equal(await reply.getByRole('link', { name: 'Check Food Help NYC' }).getAttribute('href'), fixedFoodHelp);
    const sources = await reply.getByRole('list', { name: 'Food help sources' }).getByRole('link').evaluateAll(links =>
      links.map(link => [link.href, link.rel]));
    assert.equal(sources.length, 4);
    assert.ok(sources.every(([,rel]) => rel.split(' ').includes('noreferrer')));
    assert.ok(sources.some(([url]) => url === fixedFoodHelp));
    assert.ok(sources.some(([url]) => url === origin + '/foodscape/PROVENANCE.json'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await reset();

    await page.getByRole('button', { name: 'NYC laws', exact: true })[action]();
    if (mobile) await category.tap();
    else await category.press('Enter');
    assert.equal(await category.getAttribute('aria-pressed'), 'true');
    await page.getByRole('group', { name: 'Suggested food help question' }).getByRole('button').waitFor();
    for (const [borough, district, total] of cityChecks) {
      await search(`Which food pantries serve on Saturdays in ${borough} CD ${district}?`);
      await reply.getByText(`${total} sites match the published schedule`, { exact: true }).waitFor();
      assert.equal(await reply.locator('.local-marker').count(), total);
      await reset();
    }
    await search('Which food pantries in Brooklyn CD 16 serve Saturdays?');
    await reply.getByText(/hours that couldn’t be verified/).waitFor();
    await reply.getByText(/Hours unavailable for this request/).waitFor();
    const unknownMarker = reply.locator('.local-marker[data-unknown="true"]');
    assert.equal(await unknownMarker.count(), 1);
    await unknownMarker[action]();
    await figure.getByRole('region').getByText(/Hours unavailable for this request/).waitFor();
    await reset();
    await search('Which food pantries serve on Saturday in CD 4?');
    await reply.getByText(/Include the borough and district number/).waitFor();
    assert.equal(await reply.locator('figure').count(), 0);
    await reset();
    await input.fill('Find a pantry near 100 Broadway');
    const matches = page.getByRole('listbox', { name: 'Matching NYC addresses' });
    await matches.waitFor();
    assert.ok(await matches.getByRole('option').count() > 1);
    await submit[action]();
    assert.equal(await reply.count(), 0, 'Wait for the reader to select among multiple addresses');
    await matches.waitFor();
    await page.getByRole('button', { name: 'District maps', exact: true })[action]();
    await category[action]();

    const pathsBefore = requests.length;
    await context.setOffline(true);
    await search('Which food pantries serve on Saturdays in Manhattan CD 10?');
    await reply.getByText('3 sites match the published schedule', { exact: true }).waitFor();
    await reply.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    assert.equal(requests.length, pathsBefore);
    await context.setOffline(false);

    const snapshotFiles = [];
    for (const request of requests) {
      const url = new URL(request.url());
      assert.equal(url.origin, origin);
      assert.equal(url.search, '');
      assert.equal(request.method(), 'GET');
      assert.equal(request.postData(), null);
      assert.doesNotMatch(JSON.stringify(await request.allHeaders()), /360 Adams St|40\.6939|73\.9892|which food pantries/i);
      assert.match(url.pathname, /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|foodscape\/(?:PROVENANCE\.json|sites-[\da-f]{16}\.json)$|bikestat\/(?:PROVENANCE\.json|map-[\da-f]{16}\.json\.gz)$)/);
      if (url.pathname.startsWith('/foodscape/')) snapshotFiles.push(url.pathname);
    }
    assert.equal(new Set(snapshotFiles).size, 2);
    assert.equal(snapshotFiles.length, 2);
    assert.equal(page.url(), origin + '/');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ width, nearby: 3, districts: cityChecks, offlineRequests: 0, mapPreview: true, snapshotFiles, requests: requests.length }));
  } finally {
    await context.close();
  }
}

async function checkCancellation() {
  const context = await browser.newContext();
  let unblock;
  let intercepted;
  const wait = new Promise(ready => { unblock = ready; });
  const hit = new Promise(ready => { intercepted = ready; });
  try {
    await context.route('**/foodscape/PROVENANCE.json', async route => {
      intercepted();
      await wait;
      await route.continue();
    });
    const page = await context.newPage();
    await page.goto(origin);
    const question = 'Which food pantries serve on Saturdays in Manhattan CD 10?';
    await page.getByRole('textbox', { name: 'Your question' }).fill(question);
    await page.getByRole('button', { name: 'Find food sites', exact: true }).click();
    await Promise.race([hit, page.getByText('3 sites match the published schedule').waitFor().then(() => assert.fail('Expected a delayed download'))]);
    const asset = page.waitForResponse(/\/foodscape\/sites-[\da-f]{16}\.json$/);
    await page.getByRole('button', { name: 'District maps', exact: true }).click();
    unblock();
    await (await asset).finished();
    assert.equal(await page.getByRole('region', { name: 'Food help near you' }).count(), 0);
  } finally {
    unblock();
    await context.close();
  }
}

try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4194', '--strictPort'], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', text => { if (text.toString().includes(local)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  for (const width of [1440, 390]) await check(width);
  await checkCancellation();
} finally {
  await browser?.close();
  server?.kill();
}
