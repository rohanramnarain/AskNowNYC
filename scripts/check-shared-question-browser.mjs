import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4197';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const privateAddress = /219(?:-|–)?55|67(?:th)?\s+ave|11364|73\.756\d|40\.745\d|360\s+adams|11201|73\.9892|40\.6939|89-?27\s+118(?:th)?\s+st|11418/i;
const questionText = /how many e-bike summonses|how soon after a snowstorm|which wheelchair-accessible playgrounds|where are free playgrounds|which food pantries|which restaurants near|restaurant inspection grade for norm/i;
const readLink = url => JSON.parse(decodeURIComponent(new URL(url).hash.slice('#question-v1='.length)));
const input = page => page.getByRole('textbox', { name: 'Your question' });
const reply = page => page.locator('.conversation-reply');
const heat = JSON.parse(readFileSync('public/urban-heat/PROVENANCE.json', 'utf8'));
const publisherAssets = new Map([
  [heat.heatIndex.pinnedBrowserDownload, '.cache/urban-heat/heat-index.csv'],
  [heat.summerAirTemperature.pinnedBrowserDownload, '.cache/urban-heat/air-temp-pinned.csv'],
]);

async function check(browser, mobile) {
  const width = mobile ? 390 : 1440;
  const action = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, hasTouch: mobile,
    isMobile: mobile, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  try {
    const requests = [];
    const errors = [];
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      requests.push({ url, headers: await request.allHeaders(), method: request.method(), body: request.postData() });
      if (url.origin === origin) return route.continue();
      const asset = publisherAssets.get(url.href);
      if (!asset) return route.abort();
      if (origin === local && existsSync(asset)) {
        return route.fulfill({ path: asset, contentType: 'text/csv', headers: { 'access-control-allow-origin': '*' } });
      }
      return route.continue();
    });
    await context.addInitScript(isMobile => {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
      Object.defineProperty(navigator, 'share', { configurable: true, value: isMobile ? async payload => { window.sharedPayload = payload; } : undefined });
      if (isMobile) Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    }, mobile);
    const page = await context.newPage();
    assert.ok((await page.goto(origin))?.ok());
    const appBundle = await page.locator('script[type="module"][src]').getAttribute('src');

    async function ask(question, label) {
      await input(page).fill(question);
      await page.getByRole('button', { name: label, exact: true })[action]();
    }

    async function share({ location = false, consent = false, reopen = false } = {}) {
      if (mobile) await page.evaluate(() => { window.sharedPayload = undefined; });
      const button = reply(page).getByRole('button', { name: 'Share', exact: true });
      if (reopen) await button[action]();
      const before = requests.length;
      await button[action]();
      const checkbox = reply(page).getByRole('checkbox', { name: 'Include the exact address or location' });
      if (location) {
        assert.equal(await checkbox.isChecked(), false);
        if (consent) await checkbox[action]();
        await reply(page).getByRole('button', { name: 'Share link', exact: true })[action]();
      } else {
        assert.equal(await checkbox.count(), 0);
      }
      let url;
      if (mobile) {
        await page.waitForFunction(() => Boolean(window.sharedPayload));
        const payload = await page.evaluate(() => window.sharedPayload);
        assert.deepEqual(Object.keys(payload).sort(), ['title', 'url']);
        url = payload.url;
      } else {
        await reply(page).getByText('Link copied.', { exact: true }).waitFor();
        url = await page.evaluate(() => navigator.clipboard.readText());
      }
      assert.equal(requests.length, before, 'Share should make no network requests');
      assert.equal(page.url(), `${origin}/`, 'Share should not write the question to the sender’s navigation');
      assert.equal(new URL(url).origin, origin);
      assert.equal(new URL(url).search, '');
      return url;
    }

    async function received(link, verify) {
      const receivedPage = await context.newPage();
      try {
        assert.ok((await receivedPage.goto(link))?.ok());
        await verify(receivedPage);
        assert.ok(await receivedPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      } finally {
        await receivedPage.close();
      }
    }

    const snow = 'How soon after a snowstorm do I have to shovel the sidewalk outside my building?';
    await ask(snow, 'Search laws');
    await reply(page).getByText(/4 hours after the snow stops/).waitFor();
    const lawLink = await share();
    assert.deepEqual(readLink(lawLink), { area: 'laws', question: snow });
    await received(lawLink, async other => {
      await reply(other).getByText(/4 hours after the snow stops/).waitFor();
      assert.equal(await input(other).inputValue(), snow);
      await reply(other).getByRole('button', { name: /Read NYC Admin\. Code § 16-123/ }).first()[action]();
      await reply(other).locator('mark').filter({ hasText: /after the snow ceases to fall/ }).waitFor();
      await reply(other).getByRole('button', { name: 'New question' })[action]();
      assert.equal(other.url(), `${origin}/`);
      assert.equal(await input(other).inputValue(), '');
    });

    const mold = 'Is 18 square feet of visible mold in my NYC apartment in a multiple dwelling a hazardous violation?';
    await ask(mold, 'Search laws');
    await reply(page).getByText('What surface is the visible mold on?').waitFor();
    const detail = 'All of the mold is on tile.';
    await reply(page).locator('#clarification-detail').fill(detail);
    await reply(page).getByRole('button', { name: 'Search with detail', exact: true })[action]();
    await reply(page).getByText(/does not apply when all of the mold is on tile or grout/).waitFor();
    const lawFollowUp = await share();
    assert.deepEqual(readLink(lawFollowUp), { area: 'laws', question: mold, detail });
    await received(lawFollowUp, async other => {
      await reply(other).getByText(/does not apply when all of the mold is on tile or grout/).waitFor();
      assert.equal(await input(other).inputValue(), `${mold}\n${detail}`);
    });

    const restaurants = 'Which restaurants near 360 Adams St, Brooklyn 11201 have a posted A grade?';
    await ask(restaurants, 'Find restaurant grades');
    await reply(page).getByText('5 closest A-grade restaurant matches', { exact: true }).waitFor();
    await reply(page).locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    const restaurantDraft = await share({ location: true });
    assert.deepEqual(readLink(restaurantDraft), { area: 'restaurants', question: 'Which restaurants near [NYC address] have a posted A grade?', edit: true });
    assert.doesNotMatch(decodeURIComponent(restaurantDraft), privateAddress);
    await received(restaurantDraft, async other => {
      await other.getByText(/The shared link omitted the exact location/).waitFor();
      assert.match(await input(other).inputValue(), /\[NYC address\]/);
      assert.equal(await reply(other).count(), 0);
    });
    const restaurantExact = await share({ location: true, consent: true, reopen: true });
    assert.equal(readLink(restaurantExact).place.label, '360 Adams St, Brooklyn 11201');
    await received(restaurantExact, async other => {
      await reply(other).getByText('5 closest A-grade restaurant matches', { exact: true }).waitFor();
      await reply(other).getByRole('button', { name: '1. Panera Bread', exact: true }).waitFor();
      assert.equal(await input(other).inputValue(), restaurants);
    });

    const restaurantName = 'What is the restaurant inspection grade for Norm’s Pizza?';
    await ask(restaurantName, 'Find restaurant grades');
    await reply(page).getByText('3 restaurant matches', { exact: true }).waitFor();
    await reply(page).locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    const restaurantNameLink = await share();
    assert.deepEqual(readLink(restaurantNameLink), { area: 'restaurants', question: restaurantName });
    await received(restaurantNameLink, async other => {
      await reply(other).getByRole('button', { name: '1. Norm’s Pizza', exact: true }).waitFor();
      assert.equal(await reply(other).getByRole('region', { name: 'Matching restaurants' }).locator('ol > li').count(), 3);
      assert.equal(await reply(other).locator('.district-map-pin').count(), 0);
    });

    const bike = 'How many e-bike summonses were reported near 21955 67th Ave, Oakland Gardens, NY 11364?';
    await ask(bike, 'Check BikeStat');
    const period = reply(page).getByRole('textbox', { name: 'Month or year' });
    await period.fill('2025');
    await reply(page).getByRole('button', { name: 'Check BikeStat', exact: true })[action]();
    await reply(page).getByText('40 e-bike summonses reported', { exact: true }).waitFor();
    await reply(page).locator('.bikestat-map-streets[d^="M"]').waitFor({ state: 'attached' });
    const bikePublic = await share({ location: true });
    const publicReplay = readLink(bikePublic);
    assert.equal(publicReplay.district, '411');
    assert.equal(publicReplay.period, '2025');
    assert.equal(publicReplay.vehicle, 'EBIKE');
    assert.doesNotMatch(decodeURIComponent(bikePublic), privateAddress);
    await received(bikePublic, async other => {
      await reply(other).getByText('40 e-bike summonses reported', { exact: true }).waitFor();
      assert.equal(await reply(other).getByLabel('Vehicle type').inputValue(), 'EBIKE');
      assert.equal(await reply(other).locator('.district-map-pin').count(), 0);
    });
    const bikeExact = await share({ location: true, consent: true, reopen: true });
    assert.match(readLink(bikeExact).place.label, /219-55 67 Ave/);
    await received(bikeExact, async other => {
      await reply(other).getByText('40 e-bike summonses reported', { exact: true }).waitFor();
      await reply(other).getByText('Searched address', { exact: true }).waitFor();
      assert.equal(await input(other).inputValue(), bike);
    });

    const playground = 'Which wheelchair-accessible playgrounds with accessible restrooms are near 360 Adams St, Brooklyn 11201?';
    await ask(playground, 'Find playgrounds');
    await reply(page).getByText(/5 matches · Closest is Van Voorhees Playground/).waitFor();
    await reply(page).getByRole('checkbox', { name: 'Wheelchair-accessible restroom' })[action]();
    await reply(page).getByText(/16 matches · Closest is McLaughlin Park Playground/).waitFor();
    await reply(page).locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    const playgroundPublic = await share({ location: true });
    assert.doesNotMatch(decodeURIComponent(playgroundPublic), privateAddress);
    assert.equal(readLink(playgroundPublic).edit, true);
    await received(playgroundPublic, async other => {
      await other.getByText(/The shared link omitted the exact location/).waitFor();
      assert.match(await input(other).inputValue(), /\[NYC address\]/);
      assert.equal(await reply(other).count(), 0);
      await input(other).fill((await input(other).inputValue()).replace('[NYC address]', '360 Adams St, Brooklyn 11201'));
      await other.getByRole('button', { name: 'Find playgrounds', exact: true })[action]();
      await reply(other).getByText(/16 matches · Closest is McLaughlin Park Playground/).waitFor();
    });
    const playgroundExact = await share({ location: true, consent: true, reopen: true });
    assert.deepEqual(readLink(playgroundExact).filters, ['play']);
    await received(playgroundExact, async other => {
      await reply(other).getByText(/16 matches · Closest is McLaughlin Park Playground/).waitFor();
      assert.equal(await input(other).inputValue(), playground);
      assert.equal(await reply(other).getByRole('checkbox', { name: 'Wheelchair-accessible restroom' }).isChecked(), false);
    });

    const namedPlaygrounds = 'where are free playgrounds near oakland gardens, ny';
    await ask(namedPlaygrounds, 'Find playgrounds');
    await reply(page).getByRole('button', { name: '1. Tall Oak Playground', exact: true }).first().waitFor();
    await reply(page).locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    const namedPlaygroundLink = await share();
    assert.deepEqual(readLink(namedPlaygroundLink), { area: 'playgrounds', question: namedPlaygrounds, filters: [], radius: 1 });
    await received(namedPlaygroundLink, async other => {
      await reply(other).getByText(/9 matches · Closest is Tall Oak Playground/).waitFor();
      await reply(other).getByRole('img', { name: 'Playgrounds map near Oakland Gardens, Queens', exact: true }).waitFor();
      assert.equal(await input(other).inputValue(), namedPlaygrounds);
    });

    const food = 'Which food pantries near 360 Adams St, Brooklyn 11201 serve on Saturdays?';
    await ask(food, 'Find food sites');
    await reply(page).getByText('3 sites match the published schedule', { exact: true }).waitFor();
    await reply(page).locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    const foodPublic = await share({ location: true });
    assert.doesNotMatch(decodeURIComponent(foodPublic), privateAddress);
    await received(foodPublic, async other => {
      await other.getByText(/The shared link omitted the exact location/).waitFor();
      assert.match(await input(other).inputValue(), /food pantries near \[NYC address\] on Saturday/);
    });
    const foodExact = await share({ location: true, consent: true, reopen: true });
    await received(foodExact, async other => {
      await reply(other).getByText('3 sites match the published schedule', { exact: true }).waitFor();
      await reply(other).locator('.food-lead').getByText(/Saturday · 9 AM–10:30 AM · 2nd, 3rd, and 4th/).waitFor();
      assert.equal(await input(other).inputValue(), food);
    });

    await ask('How many 311 requests were made in Brooklyn Community District 4 in October 2026?', 'Check 311 count');
    await reply(page).getByText(/5,143 311 service requests created/).waitFor();
    const boardLink = await share();
    await received(boardLink, async other => {
      await reply(other).getByText(/5,143 311 service requests created/).waitFor();
    });

    await ask('What was Brooklyn Community Board 4’s adopted budget for FY2027?', 'Check adopted budget');
    await reply(page).getByText(/\$349,003 adopted budget/).waitFor();
    const budgetLink = await share();
    await received(budgetLink, async other => {
      await reply(other).getByText(/\$349,003 adopted budget/).waitFor();
    });

    const streetTrees = 'What street trees are near 360 Adams St, Brooklyn 11201?';
    await ask(streetTrees, 'Map street trees');
    await reply(page).getByText('78 confirmed street trees', { exact: true }).waitFor();
    const treesLink = await share({ location: true, consent: true });
    await received(treesLink, async other => {
      await reply(other).getByText('78 confirmed street trees', { exact: true }).waitFor();
      await reply(other).getByText('7 newer plantings', { exact: true }).waitFor();
      assert.equal(await input(other).inputValue(), streetTrees);
    });

    await ask('Which City Council district covers 21955 67th Ave, Oakland Gardens, NY 11364?', 'Show districts');
    await reply(page).getByRole('button', { name: 'School districts', exact: true })[action]();
    const district = await reply(page).getByLabel('Region').inputValue();
    assert.ok(district);
    const boundaryLink = await share({ location: true });
    assert.doesNotMatch(decodeURIComponent(boundaryLink), privateAddress);
    await received(boundaryLink, async other => {
      await reply(other).getByRole('button', { name: 'School districts', exact: true, pressed: true }).waitFor();
      assert.equal(await reply(other).getByLabel('Region').inputValue(), district);
      assert.equal(await reply(other).locator('.district-map-pin').count(), 0);
    });

    const heatQuestion = 'How hot does it get at 21955 67th Ave, Oakland Gardens, NY 11364?';
    await ask(heatQuestion, 'Check outdoor heat');
    await reply(page).getByText(/warmest modeled summer afternoon .*89°F/).waitFor();
    const heatLink = await share({ location: true });
    assert.doesNotMatch(decodeURIComponent(heatLink), privateAddress);
    await received(heatLink, async other => {
      await reply(other).getByText(/warmest modeled summer afternoon .*89°F/).waitFor();
      assert.equal(await reply(other).locator('.district-map-pin').count(), 0);
    });

    const permits = 'What is licensed near 8927 118th St, Richmond Hill, NY 11418?';
    await ask(permits, 'Search nearby');
    await reply(page).getByText(/Queens Community District 9/).waitFor();
    assert.equal(await reply(page).locator('.neighborhood-record').count(), 3);
    const permitsLink = await share({ location: true, consent: true });
    await received(permitsLink, async other => {
      await reply(other).getByText(/Queens Community District 9/).waitFor();
      assert.equal(await reply(other).locator('.neighborhood-record').count(), 3);
      assert.equal(await input(other).inputValue(), permits);
    });

    await received(`${origin}/#question-v9=invalid`, async other => {
      await other.getByText(/This result link is invalid/).waitFor();
      assert.equal(await input(other).inputValue(), '');
      assert.equal(await reply(other).count(), 0);
    });
    for (const { url, headers, method, body } of requests) {
      assert.ok(url.origin === origin || publisherAssets.has(url.href), url.href);
      assert.equal(url.search, '');
      assert.equal(url.hash, '');
      assert.equal(method, 'GET');
      assert.equal(body, null);
      const requestFields = `${decodeURIComponent(url.href)} ${JSON.stringify(headers)}`;
      assert.doesNotMatch(requestFields, privateAddress);
      assert.doesNotMatch(requestFields, questionText);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ origin, appBundle, width, nativeShare: mobile ? 'simulated' : 'clipboard', requests: requests.length,
      replay: ['law', 'law follow-up', 'restaurant draft, address and name', 'BikeStat district and address', 'Playgrounds draft, address and neighborhood', 'Find food draft and address',
        'BoardStat', 'budget', 'street trees', 'boundary layers', 'neighborhood heat', 'licenses', 'invalid link'], privateRequests: 0 }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4197', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', text => { if (text.toString().includes(origin)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  for (const mobile of [false, true]) await check(browser, mobile);
} finally {
  await browser?.close();
  server?.kill();
}
