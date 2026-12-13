import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4238';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const asset = /^\/(?:$|favicon\.ico$|(?:assets|data)\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f0-9]{16}\.json\.gz)$|step-free\/(?:PROVENANCE\.json|stations-[a-f0-9]{16}\.json\.gz)$)/;
const privateInput = /360[ +]Adams|10[ +]Richmond|86[ +]st|350[ +]5|234[ +]E[ +]149|120-?55[ +]Queens|\b(?:11201|10301|10028|10118|10451|11415)\b|\b(?:73|74|40)\.\d{4,}|without[ +]stairs|step-free[ +](?:subway|Staten|station|uptown|downtown)/i;
const statusUrl = 'https://www.mta.info/elevator-escalator-status';
const stationUrl = 'https://www.mta.info/accessibility/stations';
const datasetUrl = 'https://data.ny.gov/Transportation/MTA-Subway-Stations/39hk-dx4f';
const brooklyn = '360 Adams St, Brooklyn 11201';
const statenIsland = '10 Richmond Ter, Staten Island 10301';
const eastSide = '150 E 86 St, Manhattan 10028';
const boroughs = [
  { borough: 'Manhattan', street: '350 5 Ave', address: '350 5 Ave, Manhattan 10118', option: '350 5 Ave Manhattan 10118',
    train: 'B/D/F/M subway', station: '34 St-Herald Sq', service: /B, D, F, M · Both directions/ },
  { borough: 'Bronx', street: '234 E 149 St', address: '234 E 149 St, Bronx 10451', option: '234 E 149 St Bronx 10451',
    train: '2/5 subway', station: '149 St-Hostos', service: /2, 5 · Both directions/ },
  { borough: 'Queens', street: '12055 Queens Blvd', address: '120-55 Queens Blvd, Queens 11415', option: '120-55 Queens Blvd Queens 11415',
    train: 'E/F subway', station: 'Kew Gardens-Union Tpke', service: /E, F · Both directions/ },
];

async function check(browser, width) {
  const mobile = width < 600;
  const action = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  const requests = [];
  const errors = [];
  try {
    await context.addInitScript(mobile => {
      if (mobile) Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
      Object.defineProperty(navigator, 'share', { value: mobile ? async ({ url }) => { window.stepFreeShare = url; } : undefined });
      if (mobile) Object.defineProperty(navigator, 'canShare', { value: () => true });
    }, mobile);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const allowed = url.origin === origin && !url.search && asset.test(url.pathname) && request.method() === 'GET';
      requests.push({ url, headers: await request.allHeaders(), data: request.postData(), allowed });
      return allowed ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', error => errors.push(error.message));
    assert.ok((await page.goto(origin)).ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    const submit = page.getByRole('button', { name: 'Find stations', exact: true });
    const reply = page.getByRole('region', { name: 'Find step-free stations', exact: true });
    const map = reply.locator('.local-results-map');
    const list = reply.getByRole('region', { name: 'Matching step-free stations' });
    const firstRow = list.locator('ol > li').first();

    await page.getByRole('button', { name: 'Around your block', exact: true })[action]();
    const tool = page.getByRole('group', { name: 'Around your block tools' }).getByRole('button', { name: 'Find step-free stations' });
    await tool[action]();
    assert.equal(await tool.getAttribute('aria-pressed'), 'true');
    await input.fill('wheelchair subway');
    await page.getByRole('listbox', { name: 'Suggested questions' })
      .getByRole('option', { name: 'Find step-free stations near [NYC address].' }).waitFor();
    assert.ok(!requests.some(({ url }) => url.pathname.startsWith('/step-free/')));

    async function chooseAddress(prefix, shorthand, tail, selected) {
      await input.fill(prefix + shorthand + tail);
      const caret = prefix.length + shorthand.length;
      await input.evaluate((element, cursor) => element.setSelectionRange(cursor, cursor), caret);
      await input.press('ArrowLeft');
      await input.press('ArrowRight');
      const option = page.getByRole('listbox', { name: 'Matching NYC addresses' }).getByRole('option', { name: selected, exact: true });
      await option.waitFor();
      if (mobile) await option.tap();
      else {
        const index = await option.evaluate(item => Array.from(item.parentElement.children).indexOf(item));
        for (let step = 0; step <= index; step++) await input.press('ArrowDown');
        await input.press('Enter');
      }
    }

    async function verify(name, text, samePage = page) {
      const output = samePage.getByRole('region', { name: 'Find step-free stations', exact: true });
      await output.getByText(`${name} is the closest listed match`, { exact: true }).waitFor();
      await output.getByText(/MTA snapshot from Dec 13, 2026/).waitFor();
      const rows = output.getByRole('region', { name: 'Matching step-free stations' }).locator('ol > li');
      assert.match(await rows.first().innerText(), text);
      const stage = output.locator('.local-results-map');
      await stage.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await stage.locator('.district-map-pin').count(), 1);
      const names = await rows.locator('button').evaluateAll(buttons => buttons.map(button =>
        Array.from(button.childNodes).filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join('').trim()));
      const markerNames = await stage.locator('.local-marker').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
      assert.deepEqual(markerNames, names.map((title, index) => `${index + 1}. ${title}`));
      assert.equal(await stage.getByRole('button', { name: /^\d+\. Court St$/ }).count(), 0);
      assert.equal(await output.getByRole('link', { name: 'Check MTA elevator status' }).getAttribute('href'), statusUrl);
      assert.equal(await output.getByRole('link', { name: 'Check MTA elevator status' }).getAttribute('rel'), 'noreferrer');
      assert.ok(await samePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    await chooseAddress('Where can I catch a Manhattan-bound 4 train near ', '360 Adams St', ' without stairs?', /^360 Adams St Brooklyn 11201$/);
    assert.equal(await input.inputValue(), `Where can I catch a Manhattan-bound 4 train near ${brooklyn} without stairs?`);
    await submit[action]();
    await verify('Borough Hall', /4, 5 · Both directions \(Manhattan \/ Brooklyn\)/);
    const firstPin = map.getByRole('button', { name: '1. Borough Hall', exact: true });
    if (!mobile) {
      await firstPin.hover();
      await map.getByRole('tooltip').getByText(/Both directions/).waitFor();
      await page.keyboard.press('Escape');
      await firstPin.press('Enter');
    } else await firstPin.tap();
    await map.getByRole('region', { name: 'Borough Hall', exact: true }).getByText(/Both directions/).waitFor();
    assert.equal(await firstRow.getAttribute('data-active'), 'true');
    assert.equal(await map.getByRole('link', { name: 'MTA accessible station guide' }).getAttribute('href'), stationUrl);
    await map.getByRole('button', { name: 'Close map details' })[action]();

    const fiveBoroughMatches = { Brooklyn: 'Borough Hall' };
    for (const { borough, street, address, option, train, station, service } of boroughs) {
      await reply.getByRole('button', { name: 'New question' })[action]();
      await chooseAddress('Where can I catch a train near ', street, ` without stairs on the ${train} line?`, option);
      assert.equal(await input.inputValue(), `Where can I catch a train near ${address} without stairs on the ${train} line?`);
      await submit[action]();
      await verify(station, service);
      assert.equal(await firstRow.locator('.step-free-services > li').count(), 1);
      fiveBoroughMatches[borough] = station;
    }

    async function run(question) {
      await reply.getByRole('button', { name: 'New question' })[action]();
      await input.fill(question);
      await submit[action]();
    }
    await run(`Find the step-free Brooklyn-bound 5 train near ${brooklyn}.`);
    await verify('Borough Hall', /4, 5 · Both directions/);
    await run(`Find step-free stations for 4/5 trains in both directions near ${brooklyn}.`);
    await verify('Borough Hall', /4, 5 · Both directions/);
    await run(`Where can I catch an accessible R train near ${brooklyn}?`);
    await verify('Jay St-MetroTech', /R · Both directions/);
    assert.equal(await list.getByRole('button', { name: 'Borough Hall', exact: true }).count(), 0);
    await reply.getByRole('button', { name: 'New question' })[action]();
    await chooseAddress('Find a step-free Staten Island Railway station near ', '10 Richmond Ter', '.', '10 Richmond Ter Staten Island 10301');
    assert.equal(await input.inputValue(), `Find a step-free Staten Island Railway station near ${statenIsland}.`);
    await submit[action]();
    await verify('St. George', /Staten Island Railway · Toward South Shore/);
    assert.equal(await map.locator('.local-marker').count(), 1);
    fiveBoroughMatches['Staten Island'] = 'St. George';

    await reply.getByRole('button', { name: 'Share', exact: true })[action]();
    const optIn = reply.getByRole('checkbox', { name: 'Include the exact address or location' });
    assert.equal(await optIn.isChecked(), false);
    const share = async () => {
      await reply.getByRole('button', { name: 'Share link', exact: true })[action]();
      if (mobile) await page.waitForFunction(() => Boolean(window.stepFreeShare));
      else await reply.getByText('Link copied.', { exact: true }).waitFor();
      return page.evaluate(mobile => mobile ? window.stepFreeShare : navigator.clipboard.readText(), mobile);
    };
    const draft = await share();
    assert.match(decodeURIComponent(draft), /Staten Island Railway stations near \[NYC address\]/);
    assert.doesNotMatch(decodeURIComponent(draft), /10 Richmond|10301|74\.07572/);
    await optIn.check();
    const exact = await share();
    assert.match(decodeURIComponent(exact), /10 Richmond Ter, Staten Island 10301/);
    const replayPage = await context.newPage();
    try {
      await replayPage.goto(exact);
      await verify('St. George', /Staten Island Railway · Toward South Shore/, replayPage);
    } finally {
      await replayPage.close();
    }

    await run(`Find a step-free 6 train near ${eastSide}.`);
    await reply.getByText('Which direction are you traveling?', { exact: true }).waitFor();
    await reply.getByRole('button', { name: 'Northbound', exact: true })[action]();
    await verify('86 St', /6 · Uptown local only/);
    await run(`Find a step-free Q train near ${eastSide}.`);
    await verify('86 St', /Q · Both directions/);
    await run(`Find a step-free 6 train near ${eastSide}.`);
    await reply.getByText('Which direction are you traveling?', { exact: true }).waitFor();
    await reply.getByRole('button', { name: 'Southbound', exact: true })[action]();
    await verify('68 St-Hunter College', /6 · Both directions/);
    assert.equal(await list.getByRole('button', { name: '86 St', exact: true }).count(), 0);
    await run(`Find step-free St. George-bound Staten Island Railway stations near ${statenIsland}.`);
    await reply.getByText('No verified match within one mile', { exact: true }).waitFor();
    await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    assert.equal(await map.locator('.local-marker').count(), 0);
    await run('Find a step-free subway station.');
    await reply.getByRole('button', { name: 'Enter an address' }).waitFor();
    assert.equal(await map.count(), 0);
    await run(`Is the subway elevator working right now near ${brooklyn}?`);
    await reply.getByText(/live status page for current elevator outages/).waitFor();
    assert.equal(await map.count(), 0);
    await context.setOffline(true);
    const before = requests.length;
    await run(`Find step-free Manhattan-bound 4 trains near ${brooklyn}.`);
    await verify('Borough Hall', /4, 5 · Both directions/);
    for (const { address, train, station, service } of boroughs) {
      await run(`Find a step-free ${train} train near ${address}.`);
      await verify(station, service);
    }
    await run(`Find a step-free Staten Island Railway station near ${statenIsland}.`);
    await verify('St. George', /South Shore/);
    assert.equal(requests.length, before);
    assert.deepEqual(errors, []);
    for (const request of requests) {
      assert.ok(request.allowed, request.url.href);
      assert.equal(request.data, null);
      assert.doesNotMatch(decodeURIComponent(request.url.href), privateInput);
      assert.doesNotMatch(JSON.stringify(request.headers), privateInput);
    }
    await context.setOffline(false);
    await context.unroute('**/*');
    async function openSource(name, url) {
      const link = reply.getByRole('link', { name, exact: true });
      assert.equal(await link.getAttribute('href'), url);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      assert.equal(await link.getAttribute('target'), '_blank');
      const [popup, request] = await Promise.all([
        page.waitForEvent('popup'),
        context.waitForEvent('request', { predicate: item => item.isNavigationRequest() && item.url() === url }),
        link[action](),
      ]);
      try {
        assert.equal(request.method(), 'GET');
        assert.equal(request.postData(), null);
        assert.equal(await request.headerValue('referer'), null);
        assert.doesNotMatch(request.url() + JSON.stringify(await request.allHeaders()), privateInput);
        const firstResponse = await request.response();
        assert.ok(firstResponse, `No source response at ${url}`);
        await popup.waitForLoadState('domcontentloaded', { timeout: 30_000 });
        let finalRequest = request;
        while (finalRequest.redirectedTo()) finalRequest = finalRequest.redirectedTo();
        const response = await finalRequest.response();
        assert.equal(response?.status(), 200, `Source ${url} opened ${popup.url()}`);
        assert.equal(await popup.evaluate(() => document.referrer), '');
        return response.status();
      } finally { await popup.close(); }
    }
    const sources = {
      guide: await openSource('MTA accessible station guide', stationUrl),
      status: await openSource('Check MTA elevator status', statusUrl),
      dataset: await openSource('MTA station data', datasetUrl),
    };
    console.log(JSON.stringify({ width, fiveBoroughMatches, boroughHallBothDirections: true, courtStreetExcluded: true, directionFollowUp: true,
      emptyResults: true, replay: true, requests: requests.length, offlineRequests: 0, sources }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4238', '--strictPort']);
    await new Promise((ready, fail) => {
      const timer = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', output => {
        if (output.toString().includes(local)) {
          clearTimeout(timer);
          ready();
        }
      });
      server.once('exit', code => { clearTimeout(timer); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, headless: !process.env.ASKNOWNYC_HEADED });
  for (const width of [1440, 390]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
