import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4245';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const asset = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f0-9]{16}\.json\.gz)$|open-streets\/(?:PROVENANCE\.json|corridors-[a-f0-9]{12}\.json\.gz)$)/;
const source = 'https://www.nyc.gov/html/dot/html/pedestrians/openstreets.shtml#locations';
const calendar = 'https://www.schools.nyc.gov/calendar/2026-2027-school-year-calendar';
const centerlines = 'https://data.cityofnewyork.us/d/2v4z-66xt';
const dotStatusOverride = process.env.ASKNOWNYC_DOT_EDGE_403 === '1';
const privateInput = /360\s+Adams|2185\s+Bathgate|331\s+E(?:ast)?\s+10|35-51\s+81|309\s+New Dorp|\b(?:11201|10457|10009|11372|10306)\b|(?:73|74|40)\.\d{4,}|Which Open Streets are near|Find car-free streets/i;
const samples = [
  { borough: 'Brooklyn', street: '360 Adams St', zip: '11201', date: 'December 18, 2026',
    corridor: 'Willoughby Street', blocks: 'Pearl Street to Jay Street', type: 'Full closure', hours: ['7 a.m. to 5 p.m.'] },
  { borough: 'Bronx', street: '2185 Bathgate Ave', zip: '10457', date: 'December 14, 2026',
    corridor: 'Bathgate Avenue', blocks: 'East 182 Street to East 181 Street', type: 'School-day full closure',
    hours: ['9 a.m. to 2 p.m.', '2 p.m. to 4:30 p.m.'] },
  { borough: 'Manhattan', street: '331 E 10 St', zip: '10009', date: 'December 18, 2026',
    corridor: 'Avenue B', blocks: 'East 4 Street to East 13 Street', type: 'Limited local access', hours: ['8 a.m. to 8 p.m.'] },
  { borough: 'Queens', street: '35-51 81 St', zip: '11372', date: 'December 18, 2026',
    corridor: '34 Avenue', blocks: '69 Street to Junction Boulevard', type: 'Limited local access', hours: ['7 a.m. to 8 p.m.'] },
  { borough: 'Staten Island', street: '309 New Dorp Ln', zip: '10306', date: 'October 30, 2026',
    corridor: '9 Street', blocks: 'New Dorp Lane to Rose Avenue', type: 'Full closure', hours: ['7 p.m. to 11 p.m.'] },
];

async function check(browser, mobile) {
  const width = mobile ? 390 : 1440;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, timezoneId: 'America/New_York',
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  const requests = [];
  const errors = [];
  const action = mobile ? 'tap' : 'click';
  try {
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const allowed = url.origin === origin && !url.search && asset.test(url.pathname) && request.method() === 'GET';
      requests.push({ url, headers: await request.allHeaders(), data: request.postData(), allowed });
      return allowed ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(18_000);
    page.on('pageerror', error => errors.push(error.message));
    assert.ok((await page.goto(origin))?.ok());

    const input = page.getByRole('textbox', { name: 'Your question' });
    const submit = page.locator('form button.search-button[type="submit"]');
    const newQuestion = page.getByRole('button', { name: 'New question', exact: true });
    const reply = page.getByRole('region', { name: 'Open Streets', exact: true });
    const list = reply.getByRole('region', { name: 'Matching Open Streets' });
    const map = reply.locator('.local-results-map');
    const links = reply.getByRole('region', { name: 'Open Streets data sources' });
    const dot = links.getByRole('link', { name: 'NYC DOT’s Open Streets schedule' });
    const prefix = 'Which Open Streets are near ';
    const autocomplete = page.getByRole('listbox', { name: 'Matching NYC addresses' });
    const qualified = ({ street, borough, zip }) => `${street}, ${borough} ${zip}`;
    const fullQuestion = (sample, date = sample.date) => `${prefix}${qualified(sample)}${date ? ` on ${date}` : ''}?`;
    const rowFor = sample => list.locator('li').filter({ has: page.getByRole('button', { name: sample.corridor, exact: true }) })
      .filter({ hasText: sample.blocks });

    async function suggest(question, offset) {
      await input.fill(question);
      await input.evaluate((element, cursor) => element.setSelectionRange(cursor, cursor), offset);
      await input.press('ArrowLeft');
      await input.press('ArrowRight');
      await autocomplete.waitFor();
    }

    async function lookup(sample) {
      if (await newQuestion.isVisible()) await newQuestion[action]();
      // Include the borough while typing so this uniquely selects the intended local result.
      const typed = prefix + sample.street + ', ' + sample.borough;
      const tail = ' on ' + sample.date + '?';
      await suggest(typed + tail, typed.length);
      const option = autocomplete.getByRole('option', { name: `${sample.street} ${sample.borough} ${sample.zip}`, exact: true });
      await option.waitFor();
      if (mobile) await option.tap();
      else {
        await input.press('ArrowDown');
        await input.press('Enter');
      }
      assert.equal(await input.inputValue(), fullQuestion(sample));
      assert.equal(await submit.innerText(), 'Find Open Streets');
      await submit[action]();
    }

    async function run(question) {
      await newQuestion[action]();
      await input.fill(question);
      await submit[action]();
    }

    async function expectSchedule(sample, inspectPin = false) {
      await reply.getByText(`${sample.date} · Within half a mile · NYC local time`, { exact: true }).waitFor();
      const row = rowFor(sample);
      await row.getByText(sample.hours[0], { exact: true }).waitFor();
      assert.match(await row.innerText(), new RegExp(sample.type));
      for (const hours of sample.hours) await row.getByText(hours, { exact: true }).waitFor();
      if (sample.type.includes('School-day')) await row.getByText(/Applies only on school days/).waitFor();
      await map.getByRole('img', { name: 'Open Streets map' }).waitFor();
      const rows = await list.locator('li').count();
      assert.equal(await map.locator('.local-map-corridor[d^="M"]').count(), rows);
      assert.equal(await map.locator('.local-marker').count(), rows);
      const index = await row.evaluate(element => Array.from(element.parentElement.children).indexOf(element) + 1);
      const pin = map.getByRole('button', { name: `${index}. ${sample.corridor}`, exact: true });
      await pin.waitFor();
      if (inspectPin) {
        if (mobile) await pin.tap();
        else {
          await pin.hover();
          await map.getByRole('tooltip').getByText(sample.hours[0], { exact: true }).waitFor();
          await page.keyboard.press('Escape');
          await pin.press('Enter');
        }
        const details = map.getByRole('region', { name: sample.corridor, exact: true });
        await details.getByText(sample.hours[0], { exact: true }).waitFor();
        assert.equal(await row.getAttribute('data-active'), 'true');
        assert.equal(await map.locator('.local-map-corridor[data-active="true"]').count(), 1);
        assert.equal(await details.getByRole('link').first().getAttribute('href'), source);
      }
      assert.equal(await dot.getAttribute('href'), source);
      assert.equal(await dot.getAttribute('rel'), 'noreferrer');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    for (const sample of samples) {
      await lookup(sample);
      await expectSchedule(sample, true);
    }

    const [brooklyn, bronx] = samples;
    await run(fullQuestion(brooklyn, null));
    await reply.getByText('Which date should I check for published Open Streets hours?').waitFor();
    await reply.getByLabel('Date', { exact: true }).fill('2026-12-18');
    await reply.getByRole('button', { name: 'Check this date' })[action]();
    await expectSchedule(brooklyn);
    await list.getByText(/Applies only on school days/).first().waitFor();

    await run(fullQuestion(bronx, 'December 16, 2026'));
    await expectSchedule({ ...bronx, date: 'December 16, 2026' });
    await run(fullQuestion(bronx, 'December 17, 2026'));
    await reply.getByText(/December 17, 2026 · Within half a mile/).waitFor();
    assert.equal(await rowFor(bronx).count(), 0);
    await run(fullQuestion(bronx, 'December 28, 2026'));
    await reply.getByText(/December 28, 2026 · Within half a mile/).waitFor();
    await reply.getByText(/NYC Public Schools.*Winter Recess/i).waitFor();
    assert.equal(await rowFor(bronx).count(), 0);

    await run(fullQuestion(brooklyn, 'April 15, 2026'));
    await expectSchedule({ ...brooklyn, date: 'April 15, 2026' });
    await run(fullQuestion(brooklyn, 'December 31, 2026'));
    await expectSchedule({ ...brooklyn, date: 'December 31, 2026' });
    await run(fullQuestion(brooklyn, 'January 1, 2027'));
    await reply.getByText(/January 1, 2027 · Within half a mile/).waitFor();
    assert.equal(await rowFor(brooklyn).count(), 0);
    await run(fullQuestion(brooklyn, 'December 19, 2026'));
    await reply.getByText(/December 19, 2026 · Within half a mile/).waitFor();
    assert.equal(await rowFor(brooklyn).count(), 0);

    await run(fullQuestion(brooklyn, 'January 1, 2029'));
    await reply.getByText('That date is outside the snapshot’s coverage').waitFor();
    assert.equal(await map.count(), 0);
    await run(fullQuestion({ street: '700 Rockland Ave', borough: 'Staten Island', zip: '10314' }, 'December 18, 2026'));
    await reply.getByText('No nearby Open Streets listings for this date').waitFor();
    assert.equal(await map.count(), 0);

    await newQuestion[action]();
    const ambiguous = prefix + '350 5 Ave';
    await suggest(ambiguous + ' on December 18, 2026?', ambiguous.length);
    assert.ok(await autocomplete.getByRole('option').count() >= 2);
    assert.equal(await reply.count(), 0);

    assert.equal(requests.filter(({ url }) => url.pathname === '/open-streets/PROVENANCE.json').length, 1);
    assert.equal(requests.filter(({ url }) => /open-streets\/corridors-.*\.json\.gz$/.test(url.pathname)).length, 1);
    for (const { allowed, url, headers, data } of requests) {
      assert.ok(allowed, url.href);
      assert.equal(data, null);
      assert.doesNotMatch(decodeURIComponent(url.href), privateInput);
      assert.doesNotMatch(JSON.stringify(headers), privateInput);
    }

    // Warm the sites' shared data and repeat the five lookups without the connection.
    await input.press('Escape');
    const beforeOffline = requests.length;
    await context.setOffline(true);
    for (const sample of samples) {
      if (await newQuestion.isVisible()) await newQuestion[action]();
      await input.fill(fullQuestion(sample));
      await submit[action]();
      await expectSchedule(sample);
    }
    assert.equal(requests.length, beforeOffline);
    assert.deepEqual(errors, []);
    await context.setOffline(false);
    // Follow real links while allowing only top-level publisher requests.
    const publisherPaths = [source.split('#')[0], calendar, centerlines,
      'https://data.cityofnewyork.us/City-Government/LION/2v4z-66xt'];
    await context.route(url => publisherPaths.includes(url.origin + url.pathname), route => {
      const request = route.request();
      return request.isNavigationRequest() && request.method() === 'GET' ? route.continue() : route.abort();
    });

    async function openSource(link) {
      const target = new URL(await link.getAttribute('href'), origin);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      const [popup, request] = await Promise.all([
        page.waitForEvent('popup'),
        context.waitForEvent('request', { predicate: request => request.isNavigationRequest() && request.url() === target.origin + target.pathname }),
        link[action](),
      ]);
      try {
        const response = await request.response();
        const status = response?.status();
        // The publisher sometimes denies this test network. An explicit override still requires the actual request.
        const verifiedEdgeResponse = dotStatusOverride && target.href === source && status === 403
          && /Akamai/i.test(await response.headerValue('server') ?? '');
        assert.ok((status >= 200 && status < 400) || verifiedEdgeResponse, `${target.href} returned ${status ?? request.failure()?.errorText}`);
        assert.equal(await request.headerValue('referer'), null);
        assert.equal(request.postData(), null);
        assert.doesNotMatch(JSON.stringify(await request.allHeaders()), privateInput);
        await popup.waitForLoadState('domcontentloaded');
        assert.equal(await popup.evaluate(() => document.referrer), '');
        return response.status();
      } finally { await popup.close(); }
    }

    // The DOT page loads independently of the address, date and answer.
    const dotStatus = await openSource(dot);
    const centerlineLink = links.getByRole('link', { name: 'NYC Planning street centerlines' });
    assert.equal(await centerlineLink.getAttribute('href'), centerlines);
    const centerlineStatus = await openSource(centerlineLink);
    await run(fullQuestion(bronx, 'December 28, 2026'));
    const calendarLink = links.getByRole('link', { name: 'NYC Public Schools calendar' });
    assert.equal(await calendarLink.getAttribute('href'), calendar);
    const calendarStatus = await openSource(calendarLink);
    const provenanceLink = links.getByRole('link', { name: 'Snapshot provenance' });
    assert.equal(await provenanceLink.getAttribute('href'), '/open-streets/PROVENANCE.json');
    const provenance = await page.request.get(new URL(await provenanceLink.getAttribute('href'), origin).href);
    assert.equal(provenance.status(), 200);
    assert.equal((await provenance.json()).mapped, 193);
    console.log(JSON.stringify({ width, fiveBoroughs: true, schoolExceptions: true, scheduleBounds: true, ambiguousAddress: true,
      openStreetsEmpty: true, dotStatus, centerlineStatus, calendarStatus, provenanceStatus: provenance.status(), privateGetRequests: beforeOffline, offlineRequests: 0 }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4245', '--strictPort'], { stdio: ['ignore', 'ignore', 'inherit'] });
    for (let tries = 0; ; tries++) {
      if ((await fetch(origin).catch(() => null))?.ok) break;
      if (server.exitCode !== null || tries > 50) throw new Error('Vite preview did not start.');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, headless: true });
  console.log(`Chromium ${browser.version()} on ${origin}`);
  for (const mobile of [false, true]) await check(browser, mobile);
} finally {
  await browser?.close();
  server?.kill();
}
