import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4288';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const assets = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|public-seating\/(?:PROVENANCE\.json|seats-[a-f\d]{16}\.json\.gz)$)/;
const privateText = /(?:360[ +]Adams|350[ +]5|764[ +]E[ +]Tremont|(?:89-?27)[ +]118|(?:219-?55)[ +]67|614[ +]Broadway|4500[ +]Arthur[ +]Kill|200[ +]Huguenot|\b(?:11201|10118|10460|11418|11364|10310|10309|10312)\b|\b(?:Brooklyn|Manhattan|Bronx|Queens|Staten[ +]Island)\b|(?:40|73|74)\.\d{4,}|where can i sit|closest bench with a back)/i;
const record = id => `https://data.cityofnewyork.us/resource/esmy-s8q5.json?siteid=${id}`;
const fixtures = [
  { borough: 'Manhattan', address: '350 5 Ave', zip: '10118', first: 'SEAT.2026.0765', label: 'Seat type unknown',
    backed: 'SEAT.2026.0955', subtype: 'BACKED 2.0', distance: '0.04' },
  { borough: 'Bronx', address: '764 E Tremont Ave', zip: '10460', first: 'SEAT.2023.0160', label: 'Leaning bar',
    backed: 'SEAT.2023.0162', subtype: 'BACKED 2.0', distance: '0.04' },
  { borough: 'Queens', address: '89-27 118 St', typed: '8927 118 St', zip: '11418', first: 'SEAT.2012.0056', label: 'Backless bench',
    backed: 'SEAT.2013.0522', subtype: 'BACKED 1.0', distance: '0.33' },
  { borough: 'Queens', address: '219-55 67 Ave', typed: '21955 67 Ave', zip: '11364', first: 'SEAT.2016.0110', label: 'Backed bench',
    backed: 'SEAT.2016.0110', subtype: 'BACKED 1.0', distance: '0.13' },
  { borough: 'Staten Island', address: '614 Broadway', zip: '10310', first: 'SEAT.2024.0657', label: 'Leaning bar',
    backed: 'SEAT.2024.0658', subtype: 'BACKED 2.0', distance: '0.27' },
];

async function verify(browser, mobile) {
  const activate = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width: mobile ? 390 : 1440, height: mobile ? 844 : 960 },
    hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
  const requests = [];
  const sourceRequests = [];
  const violations = [];
  const errors = [];
  let source;
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: async ({ url }) => { window.seatingShare = url; } });
      Object.defineProperty(navigator, 'canShare', { value: () => true });
    });
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = await request.allHeaders();
      try {
        assert.equal(request.method(), 'GET');
        assert.equal(request.postData(), null);
        assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers), privateText);
        if (source === url.href && request.isNavigationRequest()) {
          sourceRequests.push(url.href);
          assert.equal(headers.referer, undefined);
        } else {
          requests.push(url.pathname);
          assert.equal(url.origin, origin);
          assert.equal(url.search, '');
          assert.match(url.pathname, assets);
        }
      } catch (error) {
        violations.push(error.message);
        return route.abort();
      }
      return route.continue();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(16_000);
    page.on('pageerror', error => errors.push(error.message));
    assert.equal((await page.goto(origin))?.status(), 200);
    const question = page.getByRole('textbox', { name: 'Your question' });
    const submit = page.getByRole('button', { name: 'Find seating', exact: true });
    const reply = page.getByRole('region', { name: 'Find a place to sit', exact: true });
    const list = reply.getByRole('region', { name: 'Nearby seating' });
    const answer = reply.locator('.public-seating-answer');
    const map = reply.getByRole('img', { name: 'Public seating map' });
    const filter = reply.getByRole('checkbox', { name: 'With a back' });
    const addresses = page.getByRole('listbox', { name: 'Matching NYC addresses' });
    const reset = () => reply.getByRole('button', { name: 'New question', exact: true })[activate]();
    const backedId = 'SEAT.2026.0840';
    const unknownId = 'SEAT.2023.0524';

    async function enterAddress({ address, borough, zip, typed = address }, prefix = 'Where can I sit near ', keyboard = false) {
      await question.fill(prefix + typed);
      const option = addresses.getByRole('option', { name: `${address} ${borough} ${zip}`, exact: true });
      if (keyboard) {
        const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
        for (let i = 0; i <= index; i++) await question.press('ArrowDown');
        await question.press('Enter');
      } else {
        await option[activate]();
      }
      assert.equal(await question.inputValue(), `${prefix}${address}, ${borough} ${zip}`);
      await submit[activate]();
    }

    await question.fill('backed benches');
    const suggestion = page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option', { name: /bench with a back/ }).first();
    await suggestion.waitFor();
    await suggestion[activate]();
    assert.match(await question.inputValue(), /bench with a back.*\[NYC address\]/);
    await enterAddress({ address: '360 Adams St', borough: 'Brooklyn', zip: '11201' }, 'Where’s the closest bench with a back near ', !mobile);
    await answer.getByText('212 Montague Street', { exact: true }).waitFor();
    await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    assert.equal(await list.getByRole('button').first().getAttribute('aria-label'), 'Show 212 Montague Street on the map');
    assert.match(await answer.innerText(), /Backed bench · Installed in DOT inventory · 0\.09 mi away/);
    assert.equal(await filter.isChecked(), true);
    assert.equal(await list.getByRole('link', { name: `DOT record ${unknownId}` }).count(), 0);

    const firstPin = reply.getByRole('button', { name: '1. 212 Montague Street', exact: true });
    if (!mobile) {
      await firstPin.hover();
      await reply.getByRole('tooltip').getByText(/Backed bench/).waitFor();
    }
    await firstPin[activate]();
    const details = reply.locator('.local-map-details');
    await details.getByRole('heading', { name: '212 Montague Street', exact: true }).waitFor();
    assert.equal(await list.locator('.local-map-result[data-active="true"]').count(), 1);
    await details.getByRole('button', { name: 'Close map details' })[activate]();

    async function openRecord(link, id, expectedSubtype) {
      assert.equal(await link.getAttribute('href'), record(id));
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      source = record(id);
      const [popup, response] = await Promise.all([
        page.waitForEvent('popup'),
        context.waitForEvent('response', result => result.url() === source && result.request().isNavigationRequest()),
        link[activate](),
      ]);
      try {
        assert.equal(response.status(), 200);
        const [row] = await response.json();
        assert.equal(row.siteid, id);
        assert.equal(row.asset_subtype, expectedSubtype);
        assert.equal(await popup.evaluate(() => document.referrer), '');
      } finally {
        await popup.close();
        source = undefined;
      }
    }
    await openRecord(answer.getByRole('link', { name: `DOT record ${backedId}` }), backedId, 'BACKED 2.0');
    await reply.getByRole('button', { name: 'Share', exact: true })[activate]();
    assert.equal(await reply.getByRole('checkbox', { name: /Include the exact address/ }).isChecked(), false);
    await reply.getByRole('button', { name: 'Share link', exact: true })[activate]();
    await page.waitForFunction(() => window.seatingShare);
    const shared = new URL(await page.evaluate(() => window.seatingShare));
    assert.equal(shared.search, '');
    assert.match(decodeURIComponent(shared.hash), /bench with a back.*\[NYC address\]/);
    assert.doesNotMatch(decodeURIComponent(shared.hash), /Adams|11201|Brooklyn/);

    await filter[activate]();
    await answer.getByText('Adams Street', { exact: true }).waitFor();
    assert.match(await answer.innerText(), /Seat type unknown · Installation unverified · 0\.05 mi away/);
    assert.equal(await list.getByRole('button').first().getAttribute('aria-label'), 'Show Adams Street on the map');
    await openRecord(answer.getByRole('link', { name: `DOT record ${unknownId}` }), unknownId, undefined);

    const boroughResults = [['Brooklyn', unknownId, backedId]];
    for (const fixture of fixtures) {
      await reset();
      await enterAddress(fixture);
      await answer.getByRole('link', { name: `DOT record ${fixture.first}` }).waitFor();
      assert.match(await answer.innerText(), new RegExp(fixture.label, 'i'));
      await map.waitFor();
      assert.equal(await filter.isChecked(), false);
      await filter[activate]();
      const top = answer.getByRole('link', { name: `DOT record ${fixture.backed}` });
      await top.waitFor();
      assert.match(await answer.innerText(), /Backed bench/);
      assert.ok((await answer.innerText()).includes(`${fixture.distance} mi away`));
      assert.equal(await reply.locator('.public-seating-entry').filter({ hasNotText: 'Backed bench' }).count(), 0);
      await openRecord(top, fixture.backed, fixture.subtype);
      boroughResults.push([fixture.borough, fixture.first, fixture.backed]);
    }

    await reset();
    await enterAddress({ address: '200 Huguenot Ave', borough: 'Staten Island', zip: '10312' });
    await answer.getByRole('link', { name: 'DOT record SEAT.2026.0829' }).waitFor();
    await filter[activate]();
    await answer.getByText('No backed benches listed within half a mile').waitFor();
    assert.equal(await map.count(), 0);
    await filter[activate]();
    await map.waitFor();

    await reset();
    await enterAddress({ address: '4500 Arthur Kill Rd', borough: 'Staten Island', zip: '10309' });
    await answer.getByText('No public seating listed within half a mile').waitFor();
    assert.equal(await map.count(), 0);
    assert.equal(await list.count(), 0);
    const mapLink = reply.getByRole('link', { name: 'DOT seating map', exact: true });
    assert.equal(await mapLink.getAttribute('href'), 'https://nycdot.maps.arcgis.com/apps/webappviewer/index.html?id=5fab8a876655461f8cbbc6e62d63c003');
    assert.equal(await mapLink.getAttribute('rel'), 'noreferrer');

    await reset();
    assert.equal(requests.filter(path => /\/public-seating\/seats-/.test(path)).length, 1);
    const warmed = requests.length;
    await context.setOffline(true);
    await question.fill('Where can I sit near 360 Adams St, Brooklyn?');
    await submit[activate]();
    await answer.getByText('Adams Street', { exact: true }).waitFor();
    await map.waitFor();
    await filter[activate]();
    await answer.getByText('212 Montague Street', { exact: true }).waitFor();
    assert.equal(requests.length, warmed);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(violations, []);
    assert.deepEqual(errors, []);
    assert.deepEqual(sourceRequests, [backedId, unknownId, ...fixtures.map(fixture => fixture.backed)].map(record));
    console.log(JSON.stringify({ viewport: mobile ? '390 touch' : '1440 desktop', boroughResults,
      fixedRequests: requests.length, sourceChecks: sourceRequests.length, offlineRequests: 0 }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4288', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10000);
      server.stdout.on('data', output => {
        if (output.toString().includes(origin)) { clearTimeout(timeout); ready(); }
      });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  console.log(`Chromium ${browser.version()}`);
  for (const mobile of [false, true]) await verify(browser, mobile);
} finally {
  await browser?.close();
  server?.kill();
}
