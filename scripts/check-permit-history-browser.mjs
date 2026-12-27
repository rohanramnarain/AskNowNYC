import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { permitFixtures } from './permit-fixtures.mjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const live = process.argv.includes('--live');
const watchlist = process.argv.includes('--watchlist');
const watchChanges = process.argv.includes('--watch-changes');
const watchBoroughs = process.argv.includes('--watch-boroughs');
const contractTimeline = process.argv.includes('--contract-timeline');
const hpdAssets = /^\/building-records\/(?:PROVENANCE\.json|buildings-[a-f\d]{16}\.json\.gz)$/;
const origin = live ? 'https://asknownyc.web.app' : 'http://127.0.0.1:4280';
const screenshotDir = live ? '.cache/b33.3/live' : '.cache/b33.3/local';
const fixedAssets = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|permit-history\/(?:PROVENANCE\.json|permits-[a-f\d]{16}\.tsv\.gz)$)/;
const privateFields = /(?:375[ +]pearl|data[ +]cent|1001389|1001137501|M01415|M01463904|470007496|180333269|768065907|3997431|4000484|#question-|scaffold|sprinkler|[-+]?\d{2}\.\d{4,})/i;

const manifest = JSON.parse(readFileSync('dist/permit-history/PROVENANCE.json', 'utf8'));
const permitPath = '/permit-history/' + manifest.file;
const permit = 'M01415768-I1-GC';
// This is the exact share link already issued for the December 20 release.
const exactHash = '#question-permit-v1=rbx6-tga4/' + permit + '/1/470007496/' + manifest.version + '/' + manifest.date;
if (manifest.date === '2026-12-20') assert.equal(manifest.version, '37c970391b356208');

async function session(browser, width, simulation, sensitive = privateFields) {
  if (live && simulation) throw new Error('Live runs require unmodified Hosting assets');
  const mobile = width < 600;
  const press = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  const requests = [];
  const errors = [];
  const permitDownloads = [];
  // Capture the OS handoff without sending a URL to any person or changing the real clipboard.
  await context.addInitScript(isMobile => {
    window.links = [];
    Object.defineProperty(navigator, 'share', { value: isMobile ? async payload => window.links.push(payload) : undefined });
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async url => window.links.push({ url }) } });
  }, mobile);
  const page = await context.newPage();
  page.setDefaultTimeout(live ? 40000 : 14000);
  page.on('pageerror', error => errors.push(error.message));
  if (live) context.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (!response.ok()) errors.push('HTTP ' + response.status() + ' on ' + path);
    if (path.startsWith('/permit-history/')) {
      const headers = response.headers();
      if (path === permitPath) {
        if (!headers['content-type']?.startsWith('application/gzip') || !headers['cache-control']?.includes('immutable')) {
          errors.push('Unexpected permit file headers');
        }
        if (response.status() !== 200 || headers['content-encoding'] || Number(headers['content-length']) !== manifest.bytes) {
          errors.push('Unexpected permit download size or encoding');
        }
        permitDownloads.push(Number(headers['content-length']));
      } else if (!path.endsWith('/PROVENANCE.json') || !headers['cache-control']?.includes('must-revalidate')) {
        errors.push('Unexpected permit catalog or cache policy');
      }
    }
  });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = await request.allHeaders();
    requests.push(url.pathname);
    if (url.origin !== origin || !(fixedAssets.test(url.pathname) || (watchlist || watchChanges) && hpdAssets.test(url.pathname)) || url.search || url.hash
      || request.method() !== 'GET' || request.postDataBuffer() !== null || headers.range
      || sensitive.test(decodeURIComponent(url.href + JSON.stringify(headers)).replaceAll('+', ' '))) {
      errors.push('Unexpected request ' + url.pathname);
      return route.abort();
    }
    if (simulation && url.pathname === '/permit-history/PROVENANCE.json') return route.fulfill({ json: simulation.catalog });
    if (simulation && url.pathname === '/permit-history/' + simulation.catalog.file) {
      return route.fulfill({ body: simulation.compressed, contentType: 'application/gzip' });
    }
    const fixture = simulation?.assets?.get(url.pathname);
    if (fixture) return route.fulfill(fixture);
    // Exercise the Firebase file response as well as Vite's Content-Encoding behavior.
    if (!live && mobile && url.pathname.startsWith('/permit-history/') && url.pathname.endsWith('.tsv.gz')) {
      return route.fulfill({ path: resolve('dist' + url.pathname), contentType: 'application/gzip' });
    }
    return route.continue();
  });
  return { context, requests, errors, page, mobile, press, permitDownloads };
}

async function verifyCachedPermitFile(page) {
  const file = await page.evaluate(async path => {
    const response = await caches.match(path);
    if (!response) throw new Error('Missing cached permit file');
    const bytes = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return { bytes: bytes.byteLength, sha256: Array.from(digest, n => n.toString(16).padStart(2, '0')).join('') };
  }, permitPath);
  assert.deepEqual(file, { bytes: manifest.bytes, sha256: manifest.sha256 });
}

async function check(browser, width) {
  const { context, requests, errors, page, mobile, press, permitDownloads } = await session(browser, width);
  try {
    assert.ok((await page.goto(origin))?.ok());
    assert.equal(requests.some(path => path.startsWith('/permit-history/')), false);
    const input = page.getByRole('textbox', { name: 'Your question' });
    const submit = page.getByRole('button', { name: 'Check permit history', exact: true });
    const reply = page.getByRole('region', { name: 'Permit history', exact: true });
    const options = page.getByRole('listbox', { name: 'Matching NYC addresses' });
    const card = reply.locator('.permit-card');
    const first = reply.locator('.permit-job button').first();
    const pick = async option => {
      if (mobile) return option.tap();
      const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
      for (let i = 0; i <= index; i++) await input.press('ArrowDown');
      await input.press('Enter');
    };
    const question = 'What happened to the data center work at ';
    await input.fill(question + '375 Pearl St');
    await pick(options.getByRole('option', { name: /375 Pearl St.*Manhattan 10038/i }));
    assert.match(await input.inputValue(), /^What happened to the data center work at 375 Pearl St, Manhattan/i);
    await submit[press]();
    await card.waitFor();
    assert.match(await card.innerText(), /Data center work/i);
    assert.match(await card.innerText(), /Signed-off/i);
    assert.match(await card.innerText(), /Jun 24, 2026/);
    assert.match(await card.innerText(), /Sep 21, 2026/);
    await card.locator('summary')[press]();
    assert.match(await card.innerText(), /MODIFY EXISTING DATA CENTER LAYOUT/i);
    await card.locator('summary')[press]();
    assert.match(await first.innerText(), /M01415768-I1-GC/);
    assert.equal(await first.getAttribute('aria-pressed'), 'true');
    assert.equal(await reply.locator('.permit-job button').count(), 6);
    await reply.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    assert.equal(await reply.locator('.district-map-pin').count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const citation = card.getByRole('link');
    const url = new URL(await citation.getAttribute('href'));
    assert.equal(url.pathname, '/resource/rbx6-tga4.json');
    assert.equal(url.searchParams.get('work_permit'), 'M01415768-I1-GC');
    assert.equal(url.searchParams.get('tracking_number'), '470007496');
    assert.equal(url.searchParams.get('sequence_number'), '1');
    assert.equal(await citation.getAttribute('rel'), 'noreferrer');
    assert.doesNotMatch(decodeURIComponent(url.href), /pearl|1001389|1001137501/i);
    if (process.env.PERMIT_SCREENSHOTS) await reply.screenshot({ path: screenshotDir + '/result-' + width + '.png' });
    const share = reply.getByRole('button', { name: 'Share', exact: true });
    const optIn = reply.getByRole('checkbox', { name: 'Share this exact permit' });
    const send = reply.getByRole('button', { name: 'Share link', exact: true });
    await share[press]();
    assert.equal(await optIn.isChecked(), false);
    await send[press]();
    const draft = await page.evaluate(() => window.links[0].url);
    const redacted = {
      area: 'building-records', edit: true, question: 'Which construction permits were issued for [NYC address]?',
    };
    assert.equal(draft, origin + '/#question-v1=' + encodeURIComponent(JSON.stringify(redacted)));
    if (mobile) await optIn.tap();
    else await optIn.press('Space');
    assert.match(await reply.locator('.share-options').innerText(), /identify the building.*M01415768-I1-GC/);
    assert.equal(await page.evaluate(() => window.links.length), 1);
    await send[press]();
    const exact = origin + '/' + exactHash;
    assert.deepEqual(await page.evaluate(() => window.links[1]), mobile ? { title: 'AskNowNYC result', url: exact } : { url: exact });
    await share[press]();
    await share[press]();
    assert.equal(await optIn.isChecked(), false);
    await optIn[press]();
    await reply.locator('.permit-job button').filter({ hasText: 'M01415559-I1-EW-SP' })[press]();
    assert.match(await card.innerText(), /Sprinklers/);
    await share[press]();
    assert.equal(await optIn.isChecked(), false);
    await optIn[press]();
    await send[press]();
    const sprinkler = await page.evaluate(() => window.links[2].url);
    assert.match(sprinkler, /M01415559-I1-EW-SP\/1\/180333269/);
    const warmed = requests.length;
    assert.equal(requests.filter(url => url.startsWith('/permit-history/')).length, 2);
    await context.setOffline(true);
    await reply.getByRole('button', { name: 'New question' })[press]();
    await page.getByRole('group', { name: 'Around your block tools' }).getByRole('button', { name: 'Building records', exact: true })[press]();
    await input.fill('permit history');
    await pick(page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option', { name: /Which construction permits were issued/ }));
    assert.equal(await input.evaluate(node => node.value.slice(node.selectionStart, node.selectionEnd)), '[NYC address]');
    for (const [q, id] of [
      ['Show the permit history for 375 Pearl St, Manhattan', 'M01463904-I1-SC'],
      ['What happened to the data center work at 375 Pearl St, Manhattan?', 'M01415768-I1-GC'],
      ['Show sprinkler permits at 375 Pearl St, Manhattan', 'M01415559-I1-EW-SP'],
      ['Show the permit history for 375 Pearl St, Brooklyn', '4000484'],
    ]) {
      await input.fill(q);
      await submit[press]();
      await card.getByRole('link').filter({ hasText: id }).waitFor();
      assert.match(await first.innerText(), new RegExp(id));
      await reply.getByRole('button', { name: 'New question' })[press]();
    }
    assert.equal(requests.length, warmed);
    if (live) {
      assert.deepEqual(permitDownloads, [manifest.bytes]);
      await verifyCachedPermitFile(page);
    }
    assert.deepEqual(errors, []);
    console.log({ width, requests: warmed, offlineRequests: requests.length - warmed, first: 'M01415768-I1-GC',
      ...(live ? { permitDownloads, cachedChecksum: 'matched' } : {}), result: 'passed' });
    return { exact, draft, sprinkler };
  } catch (error) {
    console.error(width, errors, (await page.locator('main').innerText()).slice(0, 1050));
    throw error;
  } finally {
    await context.close();
  }
}

// Synthetic later releases exist only in the intercepted test browser.
function simulate(revision) {
  const fixtures = permitFixtures(readFileSync('dist/permit-history/' + manifest.file), manifest.schema, new Set(['1001389']));
  const { header, rows } = fixtures.get('1001389');
  const entries = rows.reverse();
  const entry = entries.find(row => row[2] === permit);
  if (revision === 'changed') {
    entry[5] = 'Permit Issued';
    entry[7] = '2027-03-18';
  } else if (revision === 'renewal') {
    entry[3] = '2';
    entry[4] = '470007497';
  }
  const bytes = Buffer.from(JSON.stringify(header) + '\t' + JSON.stringify(entries) + '\n');
  const compressed = gzipSync(bytes);
  const sha = data => createHash('sha256').update(data).digest('hex');
  const version = sha(compressed).slice(0, 16);
  const { archives, ...original } = manifest;
  return { compressed, catalog: { ...original, schema: 1, version, file: 'permits-' + version + '.tsv.gz', date: '2026-12-21',
    bytes: compressed.length, decodedBytes: bytes.length, sha256: sha(compressed), decodedSha256: sha(bytes),
    counts: { buildings: 1 }, archives: revision === 'expired' ? [] : [original] } };
}

async function receive(browser, width, links, scenario) {
  const synthetic = ['changed', 'unchanged', 'renewal', 'expired'].includes(scenario);
  const { page, context, requests, press, errors, permitDownloads } = await session(browser, width, synthetic ? simulate(scenario) : undefined);
  try {
    const url = scenario === 'draft' ? links.draft : links.exact;
    assert.ok((await page.goto(url))?.ok());
    const card = page.locator('.permit-card');
    const comparison = page.locator('.permit-comparison');
    const input = page.getByRole('textbox', { name: 'Your question' });
    const releaseFiles = () => requests.filter(path => path.startsWith('/permit-history/'));
    if (scenario === 'draft') {
      await page.getByText(/shared link omitted the exact location/i).waitFor();
      assert.equal(await input.inputValue(), 'Which construction permits were issued for [NYC address]?');
      assert.equal(await card.count(), 0);
      assert.deepEqual(releaseFiles(), []);
      assert.equal(requests.some(path => path.startsWith('/addresses/')), false);
    } else if (scenario === 'expired') {
      await comparison.getByText(/couldn’t verify the shared permit/).waitFor();
      assert.equal(await card.count(), 0);
      assert.equal(await page.locator('.district-map-pin').count(), 0);
      assert.deepEqual(releaseFiles(), ['/permit-history/PROVENANCE.json']);
    } else {
      await card.waitFor();
      assert.match(await card.innerText(), /Data center work/);
      assert.match(await card.innerText(), /M01415768-I1-GC/);
      assert.doesNotMatch(await page.locator('main').innerText(), /M01415559|M01463904/);
      assert.match(await page.locator('.permit-identity').innerText(), /375 Pearl St, Manhattan 10038/i);
      assert.doesNotMatch(await input.inputValue(), /375|Data center|Pearl|M01415768/i);
      await page.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await page.locator('.district-map-pin').count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const old = comparison.getByRole('region', { name: 'When shared' });
      const current = comparison.getByRole('region', { name: 'Latest available' });
      assert.match(await old.innerText(), /Signed-off/);
      assert.match(await old.innerText(), /Sep 21, 2026/);
      assert.equal(await old.getByRole('link').getAttribute('href'), '/permit-history/' + manifest.file);
      assert.equal(await old.locator('time').getAttribute('datetime'), manifest.date);
      const city = new URL(await card.getByRole('link').getAttribute('href'));
      assert.equal(city.searchParams.get('work_permit'), permit);
      assert.equal(city.searchParams.get('tracking_number'), '470007496');
      assert.equal(city.searchParams.get('sequence_number'), '1');
      assert.equal(await card.getByRole('link').getAttribute('rel'), 'noreferrer');
      assert.equal(releaseFiles().length, synthetic ? 3 : 2);
      if (process.env.PERMIT_SCREENSHOTS && ['actual', 'changed'].includes(scenario)) {
        await page.getByRole('region', { name: 'Permit history', exact: true }).screenshot({
          path: screenshotDir + '/' + scenario + '-' + width + '.png',
        });
      }
      if (scenario === 'changed' || scenario === 'unchanged') {
        assert.equal(await current.locator('time').getAttribute('datetime'), '2026-12-21');
        assert.notEqual(await current.getByRole('link').getAttribute('href'), '/permit-history/' + manifest.file);
        if (scenario === 'changed') {
          assert.match(await comparison.innerText(), /Status and listed expiration changed/);
          assert.match(await current.innerText(), /Permit Issued/);
          assert.match(await current.innerText(), /Mar 18, 2027/);
          assert.match(await card.innerText(), /Mar 18, 2027/);
        } else {
          assert.match(await comparison.innerText(), /No changes in the five compared fields/);
          assert.match(await current.innerText(), /Signed-off/);
        }
      } else if (scenario === 'renewal') {
        assert.match(await current.innerText(), /exact issuance is missing/);
        assert.match(await card.innerText(), /Signed-off/);
      } else {
        assert.match(await comparison.innerText(), /No newer snapshot/);
        assert.match(await card.innerText(), /Signed-off/);
        await page.getByRole('button', { name: 'Share', exact: true })[press]();
        assert.equal(await page.getByRole('checkbox', { name: 'Share this exact permit' }).isChecked(), false);
        await Promise.all([
          page.waitForResponse(response => response.url() === origin + '/permit-history/PROVENANCE.json'),
          page.getByRole('button', { name: 'Check for changes', exact: true })[press](),
        ]);
        await card.getByText(/M01415768-I1-GC/).waitFor();
        assert.equal(releaseFiles().length, 3);
        assert.equal(releaseFiles().filter(path => path.endsWith('.gz')).length, 1);
        assert.equal(await page.getByRole('checkbox', { name: 'Share this exact permit' }).count(), 0);
        const warmed = requests.length;
        await context.setOffline(true);
        await page.goto(links.sprinkler);
        await card.getByText(/M01415559-I1-EW-SP/).waitFor();
        await page.goto(origin + '/#question-permit-v1=ipu4-2q9a/3997431/' + manifest.version + '/' + manifest.date);
        await card.getByText(/BIS record · 3997431/).waitFor();
        assert.match(await card.innerText(), /Sequence 07/);
        assert.equal(new URL(await card.getByRole('link').getAttribute('href')).searchParams.get('permit_si_no'), '3997431');
        await page.goto(links.exact);
        await card.getByText(/M01415768-I1-GC/).waitFor();
        assert.match(await comparison.innerText(), /Using saved snapshots/);
        assert.equal(requests.length, warmed);
        await context.setOffline(false);
        await page.goto(links.exact.replace(manifest.version, 'aaaaaaaaaaaaaaaa'));
        await comparison.getByText(/couldn’t verify the shared permit/).waitFor();
        assert.equal(await card.count(), 0);
        await page.getByRole('button', { name: 'Share', exact: true })[press]();
        assert.equal(await page.getByRole('checkbox', { name: 'Share this exact permit' }).count(), 0);
        assert.equal(releaseFiles().filter(path => path.endsWith('.gz')).length, 1);
        await page.goto(links.exact + '/Signed-off');
        await page.getByText(/result link is invalid/).waitFor();
        assert.equal(await comparison.count(), 0);
        assert.equal(await card.count(), 0);
      }
    }
    if (live && scenario === 'actual') {
      assert.deepEqual(permitDownloads, [manifest.bytes]);
      const requestCount = requests.length;
      const secondTab = await context.newPage();
      secondTab.setDefaultTimeout(40000);
      try {
        await secondTab.goto(links.exact);
        await secondTab.locator('.permit-card').getByText(/M01415768-I1-GC/).waitFor();
        assert.ok(requests.slice(requestCount).includes('/permit-history/PROVENANCE.json'));
        assert.ok(!requests.slice(requestCount).includes(permitPath));
        await verifyCachedPermitFile(secondTab);
      } finally {
        await secondTab.close();
      }
    }
    assert.deepEqual(errors, []);
    console.log({ width, scenario, synthetic, result: 'passed', requests: requests.length,
      ...(live ? { permitDownloads, ...(scenario === 'actual' ? { secondTabPermitBytes: 0 } : {}) } : {}) });
  } catch (error) {
    console.error(width, scenario, errors, (await page.locator('main').innerText()).slice(0, 1450));
    throw error;
  } finally {
    await context.close();
  }
}

const server = live ? undefined : await preview({ preview: { host: '127.0.0.1', port: 4280, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, headless: true,
    args: ['--disable-background-networking'] });
  console.log('Headless Chromium ' + browser.version(), origin, manifest.version);
  for (const width of [1440, 390]) {
    if (contractTimeline) {
      const { checkContractTimeline } = await import('./check-contract-timeline-browser.mjs');
      await checkContractTimeline(browser, width, { session, origin, live });
      continue;
    }
    if (watchBoroughs) {
      const { checkWatchBoroughs } = await import('./check-watch-boroughs-browser.mjs');
      await checkWatchBoroughs(browser, width, { session, origin, manifest, live, privateFields });
      continue;
    }
    if (watchChanges) {
      const { checkWatchChanges } = await import('./check-watch-changes-browser.mjs');
      await checkWatchChanges(browser, width, { session, origin, manifest, exactHash, privateFields });
      continue;
    }
    if (watchlist) {
      const { checkWatchlist } = await import('./check-building-watchlist.mjs');
      await checkWatchlist(browser, width, { session, origin, manifest, exactHash, privateFields });
      continue;
    }
    if (process.argv.includes('--boroughs') || process.argv.includes('--pearl')) {
      const { checkBoroughs } = await import('./check-permit-boroughs.mjs');
      const pearlOnly = process.argv.includes('--pearl');
      await checkBoroughs(browser, width, { session, origin, manifest, live, pearlOnly });
      if (!pearlOnly) continue;
    }
    const links = await check(browser, width);
    for (const scenario of live ? ['draft', 'actual'] : ['draft', 'actual', 'changed', 'unchanged', 'renewal', 'expired']) {
      await receive(browser, width, links, scenario);
    }
  }
} finally {
  await browser?.close();
  server?.httpServer.close();
}
