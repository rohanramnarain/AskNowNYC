import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkMapPreview } from './check-map-preview.mjs';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4196';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const parks = 'https://www.nycgovparks.org/facilities/playgrounds';
const parksOpenData = 'https://data.cityofnewyork.us/resource/buk3-3qpr.json';
const assetPath = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[\w.-]+\.json\.gz)$|playgrounds\/(?:PROVENANCE\.json|sites-[a-f0-9]{16}\.json)$|urban-heat\/neighborhoods\.json$)/;

// Expected IDs and ordering come from the raw Parks feed and directory with a WGS84 distance check.
const boroughs = [
  { area: 'Brooklyn', short: '360 Adams St', zip: '11201', point: [-73.98921, 40.69390], closest: 'Van Voorhees Playground',
    ids: [23, 11, 85, 18, 19] },
  { area: 'Bronx', short: '234 E 149 St', zip: '10451', point: [-73.92410, 40.81754], closest: 'Clark Playground',
    ids: [962, 881, 984, 866, 419, 407, 976, 864, 958, 853, 950] },
  { area: 'Manhattan', short: '350 5 Ave', zip: '10118', point: [-73.98485, 40.74838], closest: 'Police Officer Moira Ann Smith Playground',
    ids: [341, 472, 369, 409, 379, 404] },
  { area: 'Queens', short: '79-50 Bell Blvd', zip: '11364', point: [-73.75557, 40.73453], closest: 'Telephone Playground',
    ids: [668, 673] },
  { area: 'Staten Island', short: '1150 Clove Rd', zip: '10301', point: [-74.10554, 40.61798], closest: 'Clove Lakes Park Playground',
    ids: [753, 788, 768, 783] },
];
const border = { area: 'Brooklyn', short: '203 Arlington Ave', zip: '11207', point: [-73.88723, 40.68064],
  closest: 'Lower Highland Playground', ids: [523, 524] };
const overlap = { area: 'Manhattan', short: '131 Amsterdam Ave', zip: '10023', point: [-73.98445, 40.77445],
  closest: 'Matthew P. Sapolin Playground', ids: [453, 350, 292, 320] };
const widen = { area: 'Staten Island', short: '10 Richmond Ter', zip: '10301', point: [-74.07572, 40.64227],
  closest: 'Rev. Dr. Maggie Howard Playground', ids: [780, 769] };
// Cross-checked the area polygons with Shapely and the radius and order with WGS84 distances.
const named = [
  { question: 'where are free playgrounds near oakland gardens, ny', label: 'Oakland Gardens, Queens',
    closest: 'Tall Oak Playground', ids: [641, 673, 497, 712, 668, 529, 527, 495, 496] },
  { question: 'Find playgrounds in Hamilton Heights, Manhattan', label: 'Hamilton Heights, Manhattan', inside: true,
    closest: 'Palisades Playground', ids: [368, 335, 367, 400, 318, 315, 314] },
  { question: 'Which playgrounds in Belmont, Bronx, have accessible restrooms?', label: 'Belmont, Bronx', inside: true,
    closest: 'Ciccarone Park Playground', ids: [880] },
  { question: 'Playgrounds in Bay Ridge Brooklyn', label: 'Bay Ridge, Brooklyn', inside: true,
    closest: 'Russell Pedersen Playground', ids: [116, 130, 51, 25, 38, 37, 50] },
  { question: 'What playgrounds are in Great Kills, Staten Island?', label: 'Great Kills, Staten Island', inside: true,
    closest: 'Great Kills Veterans Playground', ids: [789, 797, 813, 811] },
];

const escapeRegExp = value => value.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&');
const addressPattern = sample => new RegExp(escapeRegExp(sample.short) + '.*' + sample.area + ' ' + sample.zip, 'i');
const sensitive = new RegExp([
  'wheelchair.accessible playgrounds',
  'oakland gardens|hamilton heights|playgrounds in belmont|playgrounds in bay ridge|great kills',
  ...[...boroughs, border, overlap, widen].flatMap(({ short, point }) => [
    escapeRegExp(short.replace('-', '')).replaceAll(' ', '[\\s+]+').replace(/^79(?=50)/, '79-?'),
    ...point.map(value => escapeRegExp(Math.abs(value).toFixed(5).slice(0, -1))),
  ]),
].join('|'), 'i');

function inspectPrivacy(value) {
  assert.doesNotMatch(decodeURIComponent(value), sensitive);
}

async function check(browser, width) {
  const mobile = width < 600;
  const activation = mobile ? 'tap' : 'click';
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 960 }, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block',
  });
  try {
    const requests = [];
    const errors = [];
    let sourceTarget;
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      const approvedSource = sourceTarget && request.isNavigationRequest() && url.href === sourceTarget;
      const staticAsset = url.origin === origin && !url.search && assetPath.test(url.pathname);
      if (request.method() !== 'GET' || (!approvedSource && !staticAsset)) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    context.on('request', request => {
      // Keep lookup traffic distinct from subresources requested by the publisher's popup.
      try {
        if (request.frame().page() !== page) return;
      } catch {
        if (request.isNavigationRequest() && request.url() !== `${origin}/`) return;
      }
      requests.push(request);
    });
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(20_000);
    assert.ok((await page.goto(origin)).ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    const category = page.getByRole('button', { name: 'Playgrounds', exact: true });
    const button = page.getByRole('button', { name: 'Find playgrounds', exact: true });
    const reply = page.getByRole('region', { name: 'Playgrounds near you' });
    const list = reply.getByRole('region', { name: 'Matching playgrounds' });
    const map = reply.getByRole('img', { name: 'Playgrounds map near', exact: false });
    const figure = reply.locator('.local-results-map');
    const play = reply.getByRole('checkbox', { name: 'Wheelchair-accessible play', exact: true });
    const restroom = reply.getByRole('checkbox', { name: 'Wheelchair-accessible restroom', exact: true });
    const inclusive = reply.getByRole('checkbox', { name: 'Inclusive play elements', exact: true });
    const publicRestroom = reply.getByRole('checkbox', { name: 'Public restroom listed', exact: true });
    const count = reply.locator('.playground-count');
    const sources = new Map();

    async function reset() {
      await reply.getByRole('button', { name: 'New question' })[activation]();
      assert.equal(await input.inputValue(), '');
    }

    async function submit(sample, { autocomplete = true } = {}) {
      const question = autocomplete
        ? `Which wheelchair-accessible playgrounds near ${sample.short} have accessible restrooms?`
        : `Which wheelchair-accessible playgrounds with accessible restrooms are near ${sample.short}, ${sample.area} ${sample.zip}?`;
      await input.fill(question);
      if (autocomplete) {
        const caret = question.indexOf(' have');
        await input.evaluate((element, offset) => element.setSelectionRange(offset, offset), caret);
        await input.press('ArrowLeft');
        await input.press('ArrowRight');
        const options = page.getByRole('option');
        const option = page.getByRole('option', { name: addressPattern(sample) });
        await option.waitFor().catch(async error => {
          throw new Error(`Autocomplete at ${width}px for ${sample.short} offered ${JSON.stringify(await options.allTextContents())}`, { cause: error });
        });
        if (mobile) await option.tap();
        else {
          const position = await option.evaluate(element => Array.from(element.parentElement.children).indexOf(element));
          for (let index = 0; index <= position; index++) await input.press('ArrowDown');
          await input.press('Enter');
        }
        assert.match(await input.inputValue(), addressPattern(sample));
        assert.match(await input.inputValue(), /have accessible restrooms\?$/);
      }
      assert.equal(await category.getAttribute('aria-pressed'), 'true');
      await button[activation]();
      await count.waitFor();
      assert.match(await reply.locator('.playground-answer').innerText(), addressPattern(sample));
      assert.ok(await play.isChecked());
      assert.ok(await restroom.isChecked());
      assert.ok(!(await inclusive.isChecked()));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await map.locator('.district-map-pin').count(), 1);
      assert.equal(await map.locator('.local-map-radius').count(), 1);
    }

    async function expectMatches(total, closest) {
      const label = `${total} ${total === 1 ? 'match' : 'matches'}`;
      const prefix = closest ? `${label} · Closest is ${closest} (` : label;
      assert.ok((await count.textContent()).startsWith(prefix), await count.textContent());
    }

    async function verifySites(ids) {
      const links = list.getByRole('link');
      const primary = list.getByRole('link', { name: /^NYC Parks details/ });
      assert.deepEqual(await primary.evaluateAll(items => items.map(item => item.href)), ids.map(id => `${parks}/${id}`));
      const fallback = await list.getByRole('link', { name: /^NYC Open Data/ }).evaluateAll(items => items.map(item => item.href));
      const propertyIds = (await primary.allTextContents()).map(label => label.split(' · ')[1]);
      assert.deepEqual(fallback.map(href => {
        const url = new URL(href);
        assert.equal(url.origin + url.pathname, parksOpenData);
        return url.searchParams.get('prop_id');
      }), propertyIds);
      assert.ok(await links.evaluateAll(items => items.every(item => item.rel === 'noreferrer' && item.target === '_blank')));
      const markerTitles = await figure.locator('.local-marker').evaluateAll(markers => markers.map(marker => marker.getAttribute('aria-label')));
      assert.equal(markerTitles.length, await list.getByRole('listitem').count());
      for (const [index, text] of (await list.getByRole('button', { pressed: false }).allTextContents())
        .filter(text => text !== 'Show more playgrounds').entries()) {
        assert.equal(markerTitles[index]?.replace(/\.(?= )/, '').replaceAll(/\s+/g, ''), text.replaceAll(/\s+/g, ''));
      }
    }

    async function openSource(link, { propertyId, title } = {}) {
      const url = new URL(await link.getAttribute('href'), origin).href;
      sourceTarget = url;
      const [popup, initial] = await Promise.all([
        context.waitForEvent('page'),
        context.waitForEvent('request', { predicate: request => request.isNavigationRequest() && request.url() === url }),
        link[activation](),
      ]);
      try {
        assert.equal(await initial.headerValue('referer'), null);
        assert.equal(initial.postData(), null);
        inspectPrivacy(initial.url());
        inspectPrivacy(JSON.stringify(await initial.allHeaders()));
        await popup.waitForURL(url, { waitUntil: 'domcontentloaded' });
        const response = await initial.response();
        assert.equal(response?.status(), 200, `Source ${url}`);
        assert.equal(await popup.evaluate(() => document.referrer), '');
        const data = await response.json();
        if (propertyId) {
          assert.ok(data.some(site => site.prop_id === propertyId && (!title || site.site_name === title)), JSON.stringify(data));
        } else assert.equal(data.version, '6eb0903a04e7c823');
        sources.set(propertyId ?? 'provenance', response.status());
      } finally {
        await popup.close();
        sourceTarget = undefined;
      }
    }

    async function namedLookup(sample) {
      await input.fill(sample.question);
      await button[activation]();
      await count.waitFor();
      await expectMatches(sample.ids.length, sample.closest);
      await reply.getByRole('img', { name: `Playgrounds map ${sample.inside ? 'in' : 'near'} ${sample.label}`, exact: true }).waitFor();
      assert.match(await reply.locator('.playground-answer').innerText(), new RegExp(sample.inside
        ? `Inside the mapped area of ${sample.label}` : `the approximate center of ${sample.label}`));
      assert.equal(await figure.locator('.local-map-radius').count(), sample.inside ? 0 : 1);
      await verifySites(sample.ids);
      await reply.getByRole('link', { name: 'City neighborhood boundaries' }).waitFor();
    }

    for (const sample of named) {
      await namedLookup(sample);
      if (sample === named[0]) {
        await reply.getByText('These are NYC Parks listings. Fee information is unavailable in this snapshot.', { exact: true }).waitFor();
        await openSource(list.getByRole('link', { name: /^NYC Open Data/ }).first(), { propertyId: 'Q317' });
      }
      if (sample.label === 'Belmont, Bronx') assert.ok(await restroom.isChecked());
      await reset();
    }
    assert.ok(!requests.some(request => new URL(request.url()).pathname.startsWith('/addresses/')), 'A named neighborhood needs no address index');
    for (const [question, message] of [
      ['Playgrounds near Chelsea', /That neighborhood name can refer to more than one borough/],
      ['Playgrounds near Oakland Gardens, Manhattan', /I couldn’t match that neighborhood to the city’s map/],
      ['Playgrounds near Oakland Gardens, NJ', /Enter a neighborhood or street address in one of NYC’s five boroughs/],
    ]) {
      await input.fill(question);
      await button[activation]();
      await reply.getByText(message).waitFor();
      assert.equal(await figure.count(), 0);
      await reset();
    }

    for (const sample of boroughs) {
      await submit(sample);
      await expectMatches(sample.ids.length, sample.closest);
      if (sample.ids.length > 10) {
        await verifySites(sample.ids.slice(0, 10));
        await list.getByRole('button', { name: 'Show more playgrounds' })[activation]();
      }
      await verifySites(sample.ids);
      if (sample.area === 'Brooklyn') {
        await checkMapPreview({ page, context, map: figure, list, name: sample.closest, summary: [/0\.60 mi/, /Play\s+Wheelchair accessible/, /Restroom\s+Wheelchair accessible/],
          source: `${parks}/23`, mobile, requests });
      }
      const first = list.getByRole('button', { name: new RegExp(escapeRegExp(sample.closest)) });
      if (mobile) await first.tap();
      else await first.press('Space');
      assert.equal(await first.getAttribute('aria-pressed'), 'true');
      assert.equal(await figure.locator('.local-marker[data-selected="true"]').getAttribute('aria-label'), `1. ${sample.closest}`);
      const openDataLink = figure.locator('.local-map-details').getByRole('link', { name: /^NYC Open Data/ }).first();
      const propertyId = (await openDataLink.textContent()).split(' · ')[1];
      await openSource(openDataLink, { propertyId, title: sample.area === 'Brooklyn' ? 'Van Voorhees Playground' : undefined });

      if (sample.area === 'Brooklyn') {
        assert.match(await count.innerText(), /0\.60 mi/);
        const commodoreBarry = list.getByRole('link', { name: 'NYC Open Data · B021-01' });
        await openSource(commodoreBarry, { propertyId: 'B021-01' });
        await openSource(reply.getByRole('link', { name: 'Snapshot provenance' }));
        await restroom[activation]();
        await expectMatches(16, 'McLaughlin Park Playground');
        assert.equal(await figure.getByRole('button', { name: 'Close map details' }).count(), 0);
        const mcLaughlin = list.getByRole('listitem').filter({ hasText: 'McLaughlin Park Playground' });
        await mcLaughlin.getByText('Listed without wheelchair access', { exact: true }).waitFor();
        await play[activation]();
        await expectMatches(20, 'McLaughlin Park Playground');
        await list.getByRole('button', { name: 'Show more playgrounds' })[activation]();
        const golconda = list.getByRole('listitem').filter({ hasText: 'Golconda Playground' });
        await golconda.getByText('Limited wheelchair access', { exact: true }).waitFor();
        await golconda.getByText('Availability or access unknown', { exact: true }).waitFor();
        await publicRestroom[activation]();
        await expectMatches(9, 'McLaughlin Park Playground');
        assert.equal(await golconda.count(), 0);
      }

      if (sample.area === 'Queens') {
        if (mobile) await inclusive.tap();
        else await inclusive.press('Space');
        await expectMatches(1, 'Alley Park Playground');
        await verifySites([673]);
      }
      await reset();
    }

    await submit(border);
    await expectMatches(2, border.closest);
    await verifySites(border.ids);
    assert.equal(await list.getByText(/Queens · /).count(), 2);
    await reset();

    await submit(overlap);
    await expectMatches(4, overlap.closest);
    await verifySites(overlap.ids);
    await restroom[activation]();
    await expectMatches(17, 'Samuel N. Bennerson 2nd Playground');
    const littleEngine = list.getByRole('listitem').filter({ hasText: 'Little Engine Playground' });
    assert.equal(await littleEngine.count(), 1);
    await littleEngine.getByText('Availability or access unknown', { exact: true }).waitFor();
    assert.deepEqual(await littleEngine.getByRole('link', { name: /^NYC Parks details/ }).evaluateAll(items => items.map(item => item.href)), [356, 490].map(id => `${parks}/${id}`));
    await reset();

    await submit(widen);
    await expectMatches(0);
    await reply.getByText(/No nearby records confirm every selected feature/).waitFor();
    assert.equal(await figure.locator('.local-marker').count(), 0);
    await reply.getByRole('button', { name: 'Search within 2 miles' })[activation]();
    await expectMatches(2, widen.closest);
    await verifySites(widen.ids);
    await reply.getByRole('button', { name: 'Back to 1 mile' })[activation]();
    await expectMatches(0);
    await reset();

    const beforeOffline = requests.length;
    await context.setOffline(true);
    await namedLookup(named[0]);
    await reset();
    for (const sample of boroughs) {
      await submit(sample, { autocomplete: false });
      await expectMatches(sample.ids.length, sample.closest);
      await reset();
    }
    assert.equal(requests.length, beforeOffline, 'Warm offline replays must make zero requests');
    assert.equal(page.url(), `${origin}/`);
    assert.deepEqual(errors, []);

    for (const request of requests) {
      const url = new URL(request.url());
      assert.equal(url.origin, origin, request.url());
      assert.ok(assetPath.test(url.pathname), request.url());
      assert.equal(url.search, '', request.url());
      inspectPrivacy(request.url());
      inspectPrivacy(JSON.stringify(await request.allHeaders()));
      assert.equal(request.method(), 'GET');
      assert.equal(request.postData(), null);
    }
    const snapshots = requests.filter(request => new URL(request.url()).pathname.startsWith('/playgrounds/'));
    assert.equal(snapshots.length, 2, 'Each browser must fetch one fixed manifest and one citywide snapshot');
    console.log(JSON.stringify({ origin, width, boroughCounts: boroughs.map(sample => [sample.area, sample.ids.length]),
      sourceStatus: Object.fromEntries(sources), fixedRequests: requests.length, offlineRequests: 0, mapPreview: true,
      namedCounts: named.map(sample => [sample.label, sample.ids.length]),
      edgeCases: ['border', 'shared site', 'zero and wider radius', 'ambiguous name', 'wrong borough', 'outside NYC'] }));
  } finally {
    await context.close();
  }
}

let browser;
let server;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4196', '--strictPort'], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await new Promise((ready, fail) => {
      const timer = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', line => {
        if (line.toString().includes(origin)) { clearTimeout(timer); ready(); }
      });
      server.once('exit', code => { clearTimeout(timer); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined,
    headless: origin === local, args: ['--disable-background-networking'] });
  console.log(`Chromium ${browser.version()}`);
  for (const width of [1440, 390]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
