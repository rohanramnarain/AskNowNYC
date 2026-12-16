import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4247';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const assets = /^\/(?:$|favicon\.ico|assets\/[\w.-]+|data\/[\w.-]+|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)|boundaries\/districts\.json|bikestat\/(?:PROVENANCE\.json|map-[a-f0-9]{16}\.json\.gz)|restrooms\/(?:PROVENANCE\.json|restrooms-[a-f0-9]{16}\.json\.gz))$/;
const privateText = /234[ +]e[ +]149|360[ +]adams|350[ +]5[ +]ave|120-55[ +]queens|10[ +]richmond|525[ +]e[ +]86|81[ +]devoe|1150[ +]clove|3270[ +]hylan|\b(?:10451|11201|10118|11415|10301|10028|11211|10306)\b|(?:40|73|74)\.\d{4,}|(?:find|nearest).*public restrooms?/i;
const locator = 'https://portal.311.nyc.gov/article/?kanumber=KA-03748';
const library = 'https://www.nypl.org/locations/st-george-library-center';
const brooklynLibrary = 'https://www.bklynlibrary.org/locations/brooklyn-heights';
const recordUrl = id => `https://data.cityofnewyork.us/resource/i7jb-7jku.json?${new URLSearchParams({ $where: `:id = '${id}'`, $select: '*, :id as row_id' })}`;
// Expected matches from WGS84 distance checks against the audited NYC Open Data export.
const samples = [
  { street: '360 Adams St', borough: 'Brooklyn', zip: '11201', first: 'Columbus Park Modular', id: 'row-at6b-zkvm.k5hr',
    sourceHours: '7am-10pm', displayHours: '7 a.m. to 10 p.m. daily', all: 6, wheelchair: 4, changing: 6, combined: 4,
    excluded: 'Golconda Playground' },
  { street: '234 E 149 St', borough: 'Bronx', zip: '10451', first: 'Evelina Antonetty Playground', id: 'row-nht2.w75b~t328',
    sourceHours: '8am-4pm, Open later seasonally', displayHours: '8am-4pm, Open later seasonally', all: 6, wheelchair: 6, changing: 4, combined: 4 },
  { street: '350 5 Ave', borough: 'Manhattan', zip: '10118', first: 'Greeley Square Park', id: 'row-p6wg_cuct_njdy',
    sourceHours: '8am-9pm', displayHours: '8 a.m. to 9 p.m.', all: 10, wheelchair: 7, changing: 7, combined: 6,
    excluded: '515 Seventh Avenue POPS', ambiguous: true },
  { street: '120-55 Queens Blvd', borough: 'Queens', zip: '11415', first: 'Sobelsohn Park', id: 'row-cfxe_rk46.igwn',
    sourceHours: '8am-4pm, Open later seasonally', displayHours: '8am-4pm, Open later seasonally', all: 3, wheelchair: 2, changing: 3, combined: 2 },
  { street: '10 Richmond Ter', borough: 'Staten Island', zip: '10301', first: 'St. George Library Center, NYPL', id: 'row-7ddb.4d3x~4dun',
    sourceHours: /Wednesday: 10:00 am - 7:00 pm/, displayHours: /Wednesday: 10:00 am - 7:00 pm/, all: 1, wheelchair: 1, changing: 1, combined: 1 },
];
const permittedSources = new Set([locator, library, brooklynLibrary, ...samples.map(({ id }) => recordUrl(id))]);
const question = 'Where’s the nearest wheelchair-accessible public restroom to 360 Adams St, Brooklyn 11201?';
const queryFor = ({ street, borough, zip }, suffix = '.') => `Find public restrooms near ${street}, ${borough} ${zip}${suffix}`;

async function check(browser, mobile) {
  const act = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width: mobile ? 390 : 1440, height: mobile ? 844 : 960 },
    isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const requests = [];
  const errors = [];
  let openingSource = false;
  let libraryChallenge = false;
  try {
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = await request.allHeaders();
      const source = request.isNavigationRequest() && permittedSources.has(url.href);
      if (openingSource && !source && !request.isNavigationRequest() && url.origin !== origin) {
        const frameUrl = request.frame().url();
        if (permittedSources.has(frameUrl)) return route.abort();
      }
      const allowed = source || (url.origin === origin && !url.search && assets.test(url.pathname));
      requests.push({ url, source, allowed, headers, method: request.method(), data: request.postData() });
      return allowed ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15_000);
    await page.clock.setFixedTime(new Date('2026-12-16T18:33:00Z'));
    assert.ok((await page.goto(origin)).ok());
    const field = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: 'Find public restrooms' });
    const submit = page.getByRole('button', { name: 'Find restrooms', exact: true });
    const map = reply.locator('.local-results-map');
    const first = map.getByRole('button', { name: '1. Columbus Park Modular', exact: true });
    const list = reply.getByRole('region', { name: 'Nearby public restrooms' });
    const items = list.getByRole('listitem');
    const wheelchair = reply.getByRole('checkbox', { name: 'Wheelchair-accessible' });
    const changing = reply.getByRole('checkbox', { name: 'Changing table' });
    const reset = reply.getByRole('button', { name: 'New question' });

    if (mobile) {
      await page.getByRole('group', { name: 'Around your block tools' }).getByRole('button', { name: 'Find public restrooms', exact: true }).tap();
    } else {
      await field.fill('find public bathroom');
      await page.getByRole('listbox', { name: 'Suggested questions' })
        .getByRole('option', { name: 'Find public restrooms near [NYC address].', exact: true }).waitFor();
    }
    assert.equal(requests.filter(({ url }) => url.pathname.startsWith('/restrooms/')).length, 0);

    const partial = 'Where’s the nearest wheelchair-accessible public restroom to 360 Adams St';
    await field.fill(`${partial}?`);
    await field.evaluate((node, end) => node.setSelectionRange(end, end), partial.length);
    await field.press('ArrowLeft');
    await field.press('ArrowRight');
    const options = page.getByRole('listbox', { name: 'Matching NYC addresses' });
    const boroughHall = options.getByRole('option', { name: '360 Adams St Brooklyn 11201', exact: true });
    await boroughHall.waitFor();
    if (mobile) await boroughHall.tap();
    else {
      await field.press('ArrowDown');
      await field.press('Enter');
    }
    assert.equal(await field.inputValue(), question);
    await submit[act]();
    await reply.getByText('Closest listed restroom is Columbus Park Modular', { exact: true }).waitFor();
    await reply.locator('.answer-card').getByText('7 a.m. to 10 p.m. daily', { exact: true }).waitFor();
    assert.ok(await wheelchair.isChecked());
    await list.getByRole('heading', { name: '4 public restrooms', exact: true }).waitFor();
    assert.deepEqual(await items.getByRole('button').allTextContents(), ['1Columbus Park Modular', '2Brooklyn Heights Library, BPL',
      '3Center for Brooklyn History, BPL', '4Cadman Plaza Park']);
    await map.getByRole('img', { name: 'Public restrooms map' }).waitFor();
    await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    assert.equal(await map.locator('.local-marker').count(), 4);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    if (!mobile) {
      await first.hover();
      await map.getByRole('tooltip').getByText(/7 a\.m\. to 10 p\.m\./).waitFor();
      assert.equal(await items.first().getAttribute('data-active'), 'true');
      await page.keyboard.press('Escape');
      await first.press('Enter');
    } else await first.tap();
    const pin = map.getByRole('region', { name: 'Columbus Park Modular', exact: true });
    await pin.getByText(/7 a\.m\. to 10 p\.m\./).waitFor();
    assert.equal(await items.first().getAttribute('data-active'), 'true');

    async function openSource(link, url, sample) {
      assert.equal(await link.getAttribute('href'), url);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      openingSource = true;
      const [popup, navigation] = await Promise.all([
        page.waitForEvent('popup'),
        context.waitForEvent('request', { predicate: request => request.url() === url && request.isNavigationRequest() }),
        link[act](),
      ]);
      try {
        const response = await navigation.response();
        assert.equal(response?.status(), 200);
        assert.equal(await navigation.headerValue('referer'), null);
        if (sample) {
          const [row] = await response.json();
          assert.equal(row.row_id, sample.id);
          assert.equal(row.facility_name, sample.first);
          assert.equal(row.status, 'Operational');
          if (typeof sample.sourceHours === 'string') assert.equal(row.hours_of_operation, sample.sourceHours);
          else assert.match(row.hours_of_operation, sample.sourceHours);
        } else {
          const html = await response.text();
          if (url === library && html.includes('/_Incapsula_Resource?')) libraryChallenge = true;
          else assert.match(html, url === locator ? /Columbus Park/i : url === brooklynLibrary ? /Brooklyn Heights Library/i : /St\. George Library Center/i);
        }
        assert.equal(navigation.postData(), null);
        assert.doesNotMatch(decodeURIComponent(navigation.url()) + JSON.stringify(await navigation.allHeaders()), privateText);
      } finally {
        await popup.close();
        openingSource = false;
      }
    }

    await openSource(pin.getByRole('link', { name: 'NYC Open Data record', exact: true }), recordUrl(samples[0].id), samples[0]);
    await openSource(reply.getByRole('link', { name: 'NYC311 entry instructions' }), locator);
    await openSource(items.nth(1).getByRole('link', { name: 'Operator information' }), brooklynLibrary);
    await wheelchair[act]();
    await list.getByRole('heading', { name: '6 public restrooms', exact: true }).waitFor();
    await items.getByRole('button', { name: 'McLaughlin Park' }).waitFor();
    assert.equal(await items.getByRole('button', { name: 'Golconda Playground' }).count(), 0);
    await changing[act]();
    assert.ok(await changing.isChecked());
    await wheelchair[act]();
    await list.getByRole('heading', { name: '4 public restrooms', exact: true }).waitFor();

    const count = n => list.getByRole('heading', { name: `${n} public restroom${n === 1 ? '' : 's'}`, exact: true }).waitFor();

    async function ask(text) {
      if (await reset.isVisible()) await reset[act]();
      await field.fill(text);
      await submit[act]();
    }

    async function chooseAddress(sample) {
      await reset[act]();
      const prefix = 'Find public restrooms near ' + sample.street;
      await field.fill(prefix + '.');
      await field.evaluate((node, end) => node.setSelectionRange(end, end), prefix.length);
      await field.press('ArrowLeft');
      await field.press('ArrowRight');
      const option = options.getByRole('option', { name: `${sample.street} ${sample.borough} ${sample.zip}`, exact: true });
      await option.waitFor();
      if (sample.ambiguous) await options.getByRole('option', { name: '350 5 Ave Brooklyn 11215', exact: true }).waitFor();
      if (mobile) await option.tap();
      else {
        const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
        for (let i = 0; i <= index; i++) await field.press('ArrowDown');
        await field.press('Enter');
      }
      assert.equal(await field.inputValue(), queryFor(sample));
      await submit[act]();
    }

    async function expectFirst(sample) {
      await reply.getByText(`Closest listed restroom is ${sample.first}`, { exact: true }).waitFor();
      await reply.locator('.answer-card').getByText(sample.displayHours, { exact: typeof sample.displayHours === 'string' }).waitFor();
      await map.getByRole('button', { name: `1. ${sample.first}`, exact: true }).waitFor();
    }

    for (const sample of samples.slice(1)) {
      await chooseAddress(sample);
      await expectFirst(sample);
      await count(sample.all);
      assert.equal(await map.locator('.local-marker').count(), sample.all);
      if (sample.excluded) assert.equal(await items.getByRole('button', { name: sample.excluded }).count(), 0);
      await wheelchair[act]();
      await count(sample.wheelchair);
      await changing[act]();
      await count(sample.combined);
      await wheelchair[act]();
      await count(sample.changing);
      const marker = map.getByRole('button', { name: `1. ${sample.first}`, exact: true });
      await marker[act]();
      const detail = map.getByRole('region', { name: sample.first, exact: true });
      await openSource(detail.getByRole('link', { name: 'NYC Open Data record', exact: true }), recordUrl(sample.id), sample);
      if (sample.borough === 'Staten Island') {
        await openSource(detail.getByRole('link', { name: 'Operator information' }), library);
        await list.getByText('Yes, in single-stall all gender restroom only', { exact: true }).waitFor();
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    await ask('Find public restrooms near 525 E 86 St, Manhattan 10028.');
    await count(5);
    assert.equal(await map.locator('.local-marker').count(), 4);
    const shared = map.getByRole('button', { name: '2. Carl Schurz Main Lawn · Catbird Playground', exact: true });
    await shared[act]();
    const sharedPin = map.getByRole('region', { name: 'Carl Schurz Main Lawn · Catbird Playground', exact: true });
    assert.equal(await sharedPin.getByRole('link', { name: 'NYC Open Data record', exact: true }).count(), 2);

    await ask('Find public restrooms near 81 Devoe St, Brooklyn 11211.');
    await reply.getByText('Closest listed restroom is Leonard Library, BPL', { exact: true }).waitFor();
    await reply.locator('.answer-card').getByText('Hours unknown', { exact: true }).waitFor();
    await ask('Find public restrooms near 1150 Clove Rd, Staten Island 10301.');
    await reply.getByText('Closest listed restroom is Clove Lakes Park Zone 1', { exact: true }).waitFor();
    await list.getByText(/Open later seasonally · Seasonal/).first().waitFor();
    await ask('Find public restrooms near 1150 Clove Rd, Staten Island 10301 open now.');
    await reply.getByText('Closest scheduled match is Silver Lake Golf Course', { exact: true }).waitFor();
    assert.equal(await items.getByRole('button', { name: 'Clove Lakes Park Zone 1' }).count(), 0);
    await ask('Find public restrooms near 3270 Hylan Blvd, Staten Island 10306.');
    await reply.getByText('The City snapshot has no restroom records within half a mile of this address.', { exact: true }).waitFor();
    assert.equal(await map.count(), 0);

    await ask(queryFor(samples[0], ' open now.'));
    await reply.getByText('Closest scheduled match is Columbus Park Modular', { exact: true }).waitFor();
    await first.waitFor();
    await page.clock.setFixedTime(new Date('2026-12-17T03:01:00Z'));
    await ask(queryFor(samples[0], ' open now.'));
    await reply.getByText('No matching public restrooms in this snapshot', { exact: true }).waitFor();
    assert.equal(await map.count(), 0);
    const lookups = requests.filter(request => !request.source);
    assert.equal(lookups.filter(({ url }) => url.pathname === '/restrooms/PROVENANCE.json').length, 1);
    assert.equal(lookups.filter(({ url }) => /\/restrooms\/restrooms-[a-f0-9]{16}\.json\.gz$/.test(url.pathname)).length, 1);
    for (const request of lookups) {
      assert.ok(request.allowed, request.url.href);
      assert.equal(request.method, 'GET');
      assert.equal(request.data, null);
      assert.doesNotMatch(decodeURIComponent(request.url.href) + JSON.stringify(request.headers), privateText);
    }

    await context.setOffline(true);
    const before = requests.length;
    for (const sample of samples) {
      await ask(queryFor(sample));
      await expectFirst(sample);
      await count(sample.all);
    }
    assert.equal(requests.length, before);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ viewport: mobile ? 390 : 1440,
      boroughs: samples.map(({ borough, first, all, wheelchair, changing, combined }) => ({ borough, first, all, wheelchair, changing, combined })),
      unknownHours: true, seasonal: true, closed: true, sharedPin: true, emptyArea: true,
      fixedAssetGets: lookups.length, sourceLinksVerified: requests.filter(({ source }) => source).length - Number(libraryChallenge),
      libraryChallenge, offlineRequests: 0 }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4247', '--strictPort'],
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
