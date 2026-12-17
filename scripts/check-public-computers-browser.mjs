import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4250';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const assetPath = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|public-computers\/(?:PROVENANCE\.json|computers-[a-f\d]{16}\.json\.gz)$)/;
const privateText = /\b(?:1695[ +]Seward|360[ +]Adams|440[ +]W\.?[ +]53|120-55[ +]Queens|10[ +]Richmond|203[ +]Arlington|5902[ +]23|1044[ +]Eastern|10473|11201|10019|11415|10301|11207|11204|11213)\b|[-+]?\b(?:73|74|40)\.\d{4,}|where can i use a public computer/i;
const bplRes = 'https://www.bklynlibrary.org/use-the-library/computer-reservations';
const bplBranch = 'https://www.bklynlibrary.org/locations/brooklyn-heights';
const bplReopening = 'https://www.bklynlibrary.org/media/press/brooklyn-public-library-179';
const catalogRecord = id => `https://data.cityofnewyork.us/resource/sejx-2gn3.json?oid=${id}&calendar_year=2026`;

const samples = [
  { borough: 'Brooklyn', address: '360 Adams St', zip: '11201', first: 'Brooklyn Heights Library', id: 'BPL007',
    hours: '10 a.m. to 5 p.m.', distance: '0.16', count: 8, pins: 5, accessible: true },
  { borough: 'Bronx', address: '1695 Seward Ave', zip: '10473', first: 'Soundview Cornerstone Community Center', id: 'DYCDPCCPH330',
    hours: '10 a.m. to 5 p.m.', distance: '0.05', count: 3, pins: 3, accessible: false },
  { borough: 'Manhattan', address: '440 W 53 St', zip: '10019', first: 'Encore Lifelong Learning Center Older Adult Center (OAC)', id: 'DFTAPCCENC756',
    hours: '8:30 a.m. to 4:30 p.m.', distance: '0.09', count: 9, pins: 5, accessible: true },
  { borough: 'Queens', address: '120-55 Queens Blvd', zip: '11415', first: 'Briarwood Library', id: 'QPL008',
    hours: '10 a.m. to 5 p.m.', distance: '0.52', count: 3, pins: 3, accessible: false },
  { borough: 'Staten Island', address: '10 Richmond Ter', zip: '10301', first: 'St. George Library Center', id: 'NYPL072',
    hours: '10 a.m. to 5 p.m.', distance: '0.06', count: 1, pins: 1, accessible: true },
];

async function check(browser, width) {
  const mobile = width < 600;
  const activate = mobile ? 'tap' : 'click';
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
  });
  const requests = [];
  const violations = [];
  const sourceStatuses = {};
  const errors = [];
  let expectedUrl;
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.sharedResult = data.url; } });
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    });
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = await request.allHeaders();
      if (expectedUrl && url.origin !== origin && (!request.isNavigationRequest() || url.href !== expectedUrl)) return route.abort();
      try {
        assert.equal(request.method(), 'GET');
        assert.equal(request.postData(), null);
        assert.doesNotMatch(decodeURIComponent(url.href).replaceAll('+', ' ') + JSON.stringify(headers), privateText);
        if (url.href === expectedUrl) {
          assert.equal(headers.referer, undefined);
        } else {
          requests.push(url.pathname);
          assert.equal(url.origin, origin);
          assert.match(url.pathname, assetPath);
          assert.equal(url.search, '');
        }
      } catch (error) {
        violations.push(error.message);
        return route.abort();
      }
      return route.continue();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', error => errors.push(error.message));
    assert.equal((await page.goto(origin)).status(), 200);
    const input = page.getByRole('textbox', { name: 'Your question' });
    const tool = page.getByRole('group', { name: 'Around your block tools' })
      .getByRole('button', { name: 'Find a public computer', exact: true });
    const submit = page.getByRole('form', { name: 'Search public computer sites' }).locator('button[type="submit"]');
    const reply = page.getByRole('region', { name: 'Find a public computer', exact: true });
    const answer = reply.locator('.computer-answer');
    const map = reply.getByRole('img', { name: 'Public computer sites map' });
    const pins = reply.locator('.local-marker');
    const list = reply.getByRole('region', { name: 'Nearby public computer sites' });
    const wheelchair = reply.getByRole('checkbox', { name: 'Wheelchair-accessible only' });
    const reset = () => reply.getByRole('button', { name: 'New question', exact: true })[activate]();

    await input.fill('public comp');
    await page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option').first().waitFor();

    async function ask({ address, borough, zip }, day = 'Saturday') {
      const prefix = `Where can I use a public computer near ${address}`;
      const suffix = day ? ` on ${day}?` : '?';
      await input.fill(prefix + suffix);
      await input.evaluate((node, caret) => node.setSelectionRange(caret, caret), prefix.length);
      await input.press('ArrowLeft');
      await input.press('ArrowRight');
      const option = page.getByRole('listbox', { name: 'Matching NYC addresses' })
        .getByRole('option', { name: `${address} ${borough} ${zip}`, exact: true });
      await option.waitFor();
      if (mobile) await option.tap();
      else {
        const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
        for (let i = 0; i <= index; i++) await input.press('ArrowDown');
        await input.press('Enter');
      }
      assert.equal(await input.inputValue(), `${prefix}, ${borough} ${zip}${suffix}`);
      await submit[activate]();
      await answer.waitFor();
    }

    async function namedResult(name) {
      await answer.getByText(name, { exact: true }).waitFor();
      await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      await map.locator('.district-map-pin').waitFor({ state: 'attached' });
      assert.equal(await list.getByRole('button').first().textContent(), `1${name}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    async function baseResult(sample) {
      await ask(sample);
      await namedResult(sample.first);
      const text = await answer.innerText();
      assert.ok(text.includes(`Saturday hours · ${sample.hours}`), text);
      assert.ok(text.includes(`${sample.distance} mi away`), text);
      assert.ok(text.includes(sample.accessible ? 'Wheelchair access listed' : 'Wheelchair access unknown'), text);
      assert.equal(await pins.count(), sample.pins);
      assert.equal(await list.getByRole('heading').innerText(), sample.pins < sample.count
        ? `Closest ${sample.pins} of ${sample.count} sites` : `${sample.count} nearby ${sample.count === 1 ? 'site' : 'sites'}`);
    }

    async function openSource(link, url, evidence) {
      assert.equal(await link.getAttribute('href'), url);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      expectedUrl = url;
      const [popup, response] = await Promise.all([
        page.waitForEvent('popup'),
        context.waitForEvent('response', res => res.url() === url && res.request().isNavigationRequest()),
        link[activate](),
      ]);
      try {
        assert.equal(response.status(), 200, url);
        assert.equal(await popup.evaluate(() => document.referrer), '');
        if (typeof evidence === 'function') await evidence(response);
        else assert.match(await popup.locator('body').innerText(), evidence);
        sourceStatuses[url] = response.status();
      } finally {
        await popup.close();
        expectedUrl = undefined;
      }
    }

    const allResults = [];
    for (const sample of samples) {
      await baseResult(sample);
      const pin = pins.first();
      if (!mobile) {
        await pin.hover();
        await reply.locator('.local-map-result[data-active="true"]').first().waitFor();
      }
      await pin[activate]();
      const details = reply.locator('.local-map-details');
      await details.getByRole('heading', { name: sample.first, exact: true }).waitFor();
      await openSource(details.getByRole('link', { name: 'NYC Open Data record', exact: true }), catalogRecord(sample.id), async response => {
        const rows = await response.json();
        assert.equal(rows.length, 1);
        assert.equal(rows[0].oid, sample.id);
        assert.equal(rows[0].calendar_year, '2026');
        assert.equal(rows[0].location_name, sample.first);
      });
      if (sample.borough === 'Brooklyn') {
        await answer.getByText('$1 guest pass', { exact: true }).waitFor();
        await openSource(answer.getByRole('link', { name: 'Operator information', exact: true }), bplBranch, /Saturday\s+10 am\s*-\s*5 pm/i);
        await openSource(answer.getByRole('link', { name: 'BPL computer reservations', exact: true }), bplRes, /Guest Pass costs \$1\./i);
        const walt = list.locator('.computer-entry').filter({ hasText: 'Walt Whitman Library' });
        await walt.getByText(/confirmed reopening on Nov 18, 2026/).waitFor();
        await openSource(walt.getByRole('link', { name: 'BPL reopening notice', exact: true }), bplReopening, /celebrated the reopening/i);

        await reply.getByRole('button', { name: 'Share', exact: true })[activate]();
        const shareAddress = reply.getByRole('checkbox', { name: 'Include the exact address or location' });
        assert.equal(await shareAddress.isChecked(), false);
        await reply.getByRole('button', { name: 'Share link', exact: true })[activate]();
        await page.waitForFunction(() => Boolean(window.sharedResult));
        const decode = url => JSON.parse(decodeURIComponent(new URL(url).hash.slice('#question-v1='.length)));
        const without = decode(await page.evaluate(() => window.sharedResult));
        assert.equal(without.place, undefined);
        assert.equal(without.question, 'Where can I use a public computer near [NYC address] on Saturday?');
        await shareAddress[activate]();
        await reply.getByRole('button', { name: 'Share link', exact: true })[activate]();
        await page.waitForFunction(() => decodeURIComponent(window.sharedResult).includes('360 Adams St'));
        assert.equal(decode(await page.evaluate(() => window.sharedResult)).place.label, '360 Adams St, Brooklyn 11201');
      }
      if (sample.borough === 'Bronx') {
        await openSource(answer.getByRole('link', { name: 'Operator information', exact: true }),
          'https://www.phippsny.org/community-centers/', /Soundview Houses[\s\S]*1680 Seward Ave/i);
      }
      if (sample.borough === 'Manhattan') {
        const closest = list.locator('.computer-entry').first();
        await closest.getByText(/Serves older adults/).waitFor();
        await closest.getByText('Published weekly hours', { exact: true })[activate]();
        await closest.locator('dl > div').filter({ hasText: 'Sunday' }).getByText('Hours unknown', { exact: true }).waitFor();
      }
      if (sample.borough === 'Queens') {
        await openSource(answer.getByRole('link', { name: 'QPL published branch schedule', exact: true }),
          'https://connect.queenslibrary.org/17895', /Briarwood Library\s+85-12 Main Street/);
      }

      await wheelchair[activate]();
      assert.equal(await wheelchair.isChecked(), true);
      if (sample.borough === 'Queens') {
        await answer.getByText('No matching public computer sites in this snapshot', { exact: true }).waitFor();
        assert.equal(await pins.count(), 0);
      } else {
        await namedResult(sample.borough === 'Bronx' ? 'Soundview Library' : sample.first);
        await answer.getByText('Wheelchair access listed', { exact: true }).waitFor();
      }
      allResults.push({ borough: sample.borough, first: sample.first, count: sample.count, pins: sample.pins, hours: sample.hours });
      await reset();
    }

    await ask(samples[4], 'Sunday');
    await answer.getByText('No matching public computer sites in this snapshot', { exact: true }).waitFor();
    assert.equal(await pins.count(), 0);
    await reset();

    const arlington = { address: '203 Arlington Ave', borough: 'Brooklyn', zip: '11207' };
    await ask(arlington);
    await namedResult('Cypress Hills Library');
    assert.equal(await list.getByText('Arlington Library', { exact: true }).count(), 0);
    await reset();

    await ask({ address: '5902 23 Ave', borough: 'Brooklyn', zip: '11204' }, 'Sunday');
    await namedResult('Ryder Library');
    assert.ok((await answer.innerText()).includes('Sunday hours · 1 p.m. to 5 p.m.'));
    await reset();

    await ask({ address: '1044 Eastern Pkwy', borough: 'Brooklyn', zip: '11213' }, null);
    await namedResult("St. John's Recreation Center - Rm. 1 Media Lab");
    assert.match(await pins.first().getAttribute('aria-label'), /Rm\. 1 Media Lab.*Rm\. 2 Media Lab/);
    assert.equal(await list.getByText('Eastern Parkway Library', { exact: true }).count(), 0);
    assert.equal(await pins.count(), 5);
    assert.equal(await list.getByRole('button').count(), 6);
    await reset();

    const fixedAssetGets = requests.length;
    await context.setOffline(true);
    for (const sample of samples) {
      await baseResult(sample);
      await reset();
    }
    assert.equal(requests.length, fixedAssetGets);
    assert.equal(page.url(), origin + '/');
    assert.deepEqual(violations, []);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ origin, width, results: allResults, sourceStatuses, fixedAssetGets, warmedOfflineGets: 0,
      closures: 'Walt Whitman and Ryder reopened; Arlington and original Eastern Parkway excluded', sharedPin: true, shareOptIn: true }));
  } catch (error) {
    if (violations.length) console.error('Network assertions:', violations);
    throw error;
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4250', '--strictPort'],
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
