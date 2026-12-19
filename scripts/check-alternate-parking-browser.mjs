import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4287';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const paths = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|alternate-parking\/(?:PROVENANCE\.json|(?:calendar|blocks)-[a-f0-9]{16}\.json\.gz)$|bikestat\/(?:PROVENANCE\.json|map-[a-f0-9]{16}\.json\.gz)$)/;
const privateText = /360[ +]adams|175[ +]pacific|764[ +]e[ +]tremont|(?:200|111)[ +]e[ +]10|89-27[ +]118|219-55[ +]67|111[ +]victory|\b(?:11201|10460|10003|11418|11364|10301)\b|brooklyn|court[ +]st|clinton[ +]st|bay[ +]st|(?:40|73|74)\.\d{4,}|christmas day|street cleaning hours/i;
const dotCalendar = 'https://home4.nyc.gov/html/dot/html/motorist/alternate-side-parking.shtml';
const nyc311 = 'https://portal.311.nyc.gov/article/?kanumber=KA-01011';
const orderUrl = order => `https://data.cityofnewyork.us/resource/nfid-uabd.json?order_number=${order}`;

async function check(browser, mobile) {
  const click = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width: mobile ? 390 : 1440, height: mobile ? 844 : 960 },
    hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
  const requests = [];
  const sourceChecks = [];
  const errors = [];
  let opening;
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: async ({ url }) => { window.parkingSharedUrl = url; } });
      Object.defineProperty(navigator, 'canShare', { value: () => true });
    });
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const record = { url, method: request.method(), headers: await request.allHeaders(), post: request.postData() };
      if (opening && request.isNavigationRequest() && url.href === opening) {
        sourceChecks.push(record);
        return route.continue();
      }
      // The popup's initial navigation arrives before Playwright creates its frame.
      if (opening && !request.isNavigationRequest() && !request.serviceWorker() && request.frame().page() !== page) {
        return route.abort();
      }
      requests.push(record);
      return url.origin === origin && paths.test(url.pathname) && !url.search ? route.continue() : route.abort();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(18000);
    page.on('pageerror', error => errors.push(error.message));
    assert.ok((await page.goto(origin))?.ok());
    const question = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: 'Alternate-side parking', exact: true });
    const submit = page.getByRole('button', { name: 'Check parking', exact: true });
    const addresses = page.getByRole('listbox', { name: 'Matching NYC addresses' });
    const suggestions = page.getByRole('listbox', { name: 'Suggested questions' });
    const curbChoices = reply.getByRole('group', { name: 'Which curb should I show?' });
    const schedules = reply.getByRole('region', { name: 'Street-cleaning schedules' });
    const map = reply.getByRole('img', { name: 'Street-cleaning curb map' });
    const holiday = /suspended citywide on Friday, December 25, 2026/;
    const blockPrompt = 'What are the street cleaning hours on Pacific St between Court St and Clinton St, Brooklyn?';
    const next = () => reply.getByRole('button', { name: 'New question' })[click]();

    async function openSource(link, url, verify) {
      assert.equal(await link.getAttribute('href'), url);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      opening = url;
      let popup;
      try {
        const opened = page.waitForEvent('popup');
        const responded = context.waitForEvent('response', {
          predicate: response => response.url() === url && response.request().isNavigationRequest(),
        });
        await link[click]();
        [popup] = await Promise.all([opened, responded.then(async response => {
          assert.equal(response.status(), 200, url);
          await verify(response);
        })]);
        assert.equal(popup.url(), url);
      } finally {
        await popup?.close();
        opening = undefined;
      }
    }

    async function searchAddress(address, borough, { input = address, prompt = 'What are the street cleaning hours near ' } = {}) {
      await question.fill(prompt + input);
      await addresses.getByRole('option', { name: new RegExp(`${address}.*${borough}`) })[click]();
      assert.match(await question.inputValue(), new RegExp(`${address}, ${borough} \\d{5}`));
      await submit[click]();
    }

    await page.getByRole('group', { name: 'Around your block tools' }).getByRole('button', { name: 'Alternate-side parking', exact: true })[click]();
    await question.fill('asp street sweeping');
    await suggestions.getByRole('option', { name: /street cleaning hours/i }).first().waitFor();
    await question.fill('Is alternate-side parking suspended near 360 Adams St');
    await addresses.getByRole('option', { name: /360 Adams St.*Brooklyn/ })[click]();
    const chosen = await question.inputValue();
    assert.match(chosen, /360 Adams St, Brooklyn 11201/);
    await question.fill(`${chosen} on Christmas Day 2026?`);
    await submit[click]();
    await reply.getByText(holiday).waitFor();
    await openSource(reply.getByRole('link', { name: 'NYC DOT suspension calendar' }), dotCalendar, async response => {
      const html = await response.text();
      assert.match(html, /2026 Alternate Side Parking Suspension Calendar/i);
      assert.match(html, /Friday, December 25[\s\S]{0,160}Christmas Day/i);
    });
    await openSource(reply.getByRole('link', { name: 'NYC311 status and guidance' }), nyc311, async response => {
      assert.match(await response.text(), /Alternate Side Parking and Street Cleaning/i);
    });
    assert.equal(requests.filter(({ url }) => /\/alternate-parking\/blocks-/.test(url.pathname)).length, 0);
    await reply.getByRole('button', { name: 'Share', exact: true })[click]();
    await page.waitForFunction(() => window.parkingSharedUrl);
    const shared = new URL(await page.evaluate(() => window.parkingSharedUrl));
    assert.equal(shared.search, '');
    assert.match(decodeURIComponent(shared.hash), /2026-12-25/);
    assert.doesNotMatch(decodeURIComponent(shared.hash), /Adams|11201|Brooklyn/);

    await next();
    async function checkCurbs() {
      await schedules.getByRole('heading', { name: 'North curb', exact: true }).waitFor();
      await schedules.getByText('Thursday · 9 a.m. to 10:30 a.m.', { exact: true }).waitFor();
      await schedules.getByRole('heading', { name: 'South curb', exact: true }).waitFor();
      await schedules.getByText('Tuesday · 9 a.m. to 10:30 a.m.', { exact: true }).waitFor();
      await map.waitFor();
      const lines = await reply.locator('.local-map-corridor').evaluateAll(elements => elements.map(element => element.getAttribute('d')));
      assert.equal(lines.length, 2);
      assert.equal(new Set(lines).size, 2, 'The two curbs should have different map geometry');
    }

    await searchAddress('175 Pacific St', 'Brooklyn');
    await checkCurbs();
    await curbChoices.getByRole('button', { name: 'North curb', exact: true })[click]();
    assert.equal(await schedules.getByRole('heading', { name: 'South curb', exact: true }).count(), 0);
    await schedules.getByText('DOT signs and work orders')[click]();
    async function verifyPacificOrder(order, side, day) {
      await openSource(schedules.getByRole('link', { name: `DOT order ${order}` }).first(), orderUrl(order), async response => {
        const rows = await response.json();
        assert.ok(rows.some(row => row.order_number === order && row.side_of_street === side &&
          row.on_street === 'PACIFIC STREET' && row.from_street === 'COURT STREET' && row.to_street === 'CLINTON STREET' &&
          row.sign_description.includes(`${day} 9AM-10:30AM`)), `Matching public sign for ${order}`);
      });
    }
    await verifyPacificOrder('S-398092', 'N', 'THURSDAY');
    await curbChoices.getByRole('button', { name: 'South curb', exact: true })[click]();
    await schedules.getByText('Tuesday · 9 a.m. to 10:30 a.m.', { exact: true }).waitFor();
    assert.equal(await schedules.getByRole('heading', { name: 'North curb', exact: true }).count(), 0);
    await schedules.getByText('DOT signs and work orders')[click]();
    await verifyPacificOrder('S-01468434', 'S', 'TUESDAY');

    await next();
    await searchAddress('200 E 10 St', 'Manhattan');
    await schedules.getByText('Monday and Thursday · 9 a.m. to 10:30 a.m.', { exact: true }).waitFor();
    await schedules.getByText('Tuesday and Friday · 9 a.m. to 10:30 a.m.', { exact: true }).waitFor();
    await map.waitFor();

    await next();
    await searchAddress('764 E Tremont Ave', 'Bronx');
    await schedules.getByRole('heading', { name: 'North curb', exact: true }).waitFor();
    await schedules.getByText(/7:30AM-8AM EXCEPT SUNDAY/).first().waitFor();
    await map.waitFor();
    assert.equal(await schedules.getByRole('heading', { name: 'South curb', exact: true }).count(), 0);

    await next();
    await searchAddress('89-27 118 St', 'Queens', { input: '8927 118 St' });
    await schedules.getByText('Tuesday · noon to 1:30 p.m.', { exact: true }).waitFor();
    await schedules.getByText('Monday · noon to 1:30 p.m.', { exact: true }).waitFor();
    await map.waitFor();

    await next();
    await searchAddress('111 Victory Blvd', 'Staten Island');
    await reply.getByRole('status').filter({ hasText: /couldn’t verify a street-cleaning sign for this block/ }).waitFor();
    assert.equal(await map.count(), 0);

    await next();
    await question.fill('What are the street cleaning hours on Bay St between Hannah St and Victory Blvd, Staten Island?');
    await submit[click]();
    await schedules.getByRole('heading', { name: 'West curb', exact: true }).waitFor();
    await schedules.getByText('DOT signs and work orders')[click]();
    await schedules.getByRole('link', { name: 'DOT order P-01882197' }).first().waitFor();
    assert.equal(await map.count(), 0);

    await next();
    await searchAddress('111 E 10 St', 'Manhattan');
    await reply.getByRole('status').filter({ hasText: /couldn’t verify one block here/ }).waitFor();
    assert.equal(await map.count(), 0);

    await next();
    await searchAddress('219-55 67 Ave', 'Queens', { input: '21955 67 Ave' });
    await reply.getByRole('status').filter({ hasText: /couldn’t verify a street-cleaning sign for this block/ }).waitFor();
    assert.equal(await map.count(), 0);

    for (const [date, expected] of [
      ['2026-12-18', /no scheduled holiday suspension for Friday, December 18, 2026/],
      ['2026-12-20', /generally out of effect on Sundays, including Sunday, December 20, 2026/],
      ['2028-12-25', /Check NYC311 for Monday, December 25, 2028/],
    ]) {
      await next();
      await question.fill(`Is ASP suspended on ${date}?`);
      await submit[click]();
      await reply.getByText(expected).waitFor();
    }

    await next();
    const warmed = requests.length;
    await context.setOffline(true);
    await question.fill(blockPrompt);
    await submit[click]();
    await checkCurbs();
    await next();
    await question.fill('Is ASP suspended?');
    await submit[click]();
    await reply.getByLabel('Calendar date').fill('2026-12-25');
    await reply.getByRole('button', { name: 'Check date' })[click]();
    await reply.getByText(holiday).waitFor();
    assert.equal(requests.length, warmed, 'Warmed map and calendar require no requests');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    for (const { url, method, headers, post } of requests) {
      assert.equal(url.origin, origin);
      assert.match(url.pathname, paths);
      assert.equal(url.search, '');
      assert.equal(method, 'GET');
      assert.equal(post, null);
      assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers), privateText);
    }
    assert.equal(requests.filter(({ url }) => /\/alternate-parking\/calendar-/.test(url.pathname)).length, 1);
    assert.equal(requests.filter(({ url }) => /\/alternate-parking\/blocks-/.test(url.pathname)).length, 1);
    assert.deepEqual(sourceChecks.map(({ url }) => url.href), [dotCalendar, nyc311, orderUrl('S-398092'), orderUrl('S-01468434')]);
    for (const { url, method, headers, post } of sourceChecks) {
      assert.equal(method, 'GET');
      assert.equal(post, null);
      assert.equal(headers.referer, undefined);
      assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers), privateText);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ viewport: mobile ? '390 touch' : '1440 desktop', holiday: '2026-12-25',
      curbWindows: ['North Thursday 9–10:30 a.m.', 'South Tuesday 9–10:30 a.m.'],
      boroughs: 5, sourceChecks: sourceChecks.length, requests: requests.length, offlineRequests: 0 }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4287', '--strictPort'],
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
  for (const mobile of [false, true]) await check(browser, mobile);
} finally {
  await browser?.close();
  server?.kill();
}
