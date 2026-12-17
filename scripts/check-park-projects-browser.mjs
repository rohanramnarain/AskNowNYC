import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4234';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const parksPage = id => `https://www.nycgovparks.org/planning-and-building/capital-project-tracker/project/${id}`;
const source = id => `https://data.cityofnewyork.us/resource/4hcv-tc5r.json?trackerid=${id}`;
const fixedAssets = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|park-projects\/(?:PROVENANCE\.json|projects-[a-f\d]{16}\.json\.gz)$)/;
const samples = [
  { address: '360 Adams St', borough: 'Brooklyn', zip: '11201', id: 8985, sites: ['Cadman Plaza Park'],
    estimate: 'October 2028', date: '2028-10-01', sourceSites: ['B113A', 'B272'], excluded: 'Marlboro Playground' },
  { address: '35 W 134 St', borough: 'Manhattan', zip: '10037', id: 6326, sites: ['Hansborough Recreation Center'],
    estimate: 'August 2027', date: '2027-08-01', adjusted: true, sourceSites: ['M131'] },
  { address: '1700 Fulton Ave', borough: 'Bronx', zip: '10457', id: 1505111, sites: ['Crotona Park'],
    estimate: 'September 2027', date: '2027-09-01', projects: 4, pins: 4, sourceSites: ['X010'] },
  { address: '167-01 Gothic Dr', typed: '16701 Gothic Dr', borough: 'Queens', zip: '11432', id: 10072,
    sites: ['Captain Tilly Park'], estimate: 'August 2027', date: '2027-08-01', sourceSites: ['Q052'] },
  { address: '105 Hamilton Ave', borough: 'Staten Island', zip: '10301', id: 10431, sites: ['Mahoney Playground'],
    estimate: 'June 2027', date: '2027-06-01', sourceSites: ['R025'] },
  { address: '525 E 68 St', borough: 'Manhattan', zip: '10065', id: 9394, sites: ['East River Walk', 'Andrew Haswell Green Park'],
    estimate: 'April 2028', date: '2028-04-01', sourceSites: ['M108Q1', 'M108T', 'M108T01'], excluded: 'East River Esplanade' },
];
const privateText = /(?:360[ +]Adams|35[ +]W[ +]134|1700[ +]Fulton|167-?01[ +]Gothic|105[ +]Hamilton|525[ +]E[ +]68|\b(?:11201|10037|10457|11432|10301|10065)\b|(?:40|73|74)\.\d{4,}|what park projects are underway)/i;

async function check(browser, width) {
  const mobile = width < 600;
  const press = mobile ? 'tap' : 'click';
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const requests = [];
  const errors = [];
  let openingSource;
  try {
    await context.addInitScript(mobile => {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
      Object.defineProperty(navigator, 'share', { configurable: true, value: mobile ? async ({ url }) => {
        window.sharedParkProjectUrl = url;
      } : undefined });
      if (mobile) Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    }, mobile);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (openingSource && url.origin !== origin) {
        return request.isNavigationRequest() && url.href === openingSource ? route.continue() : route.abort();
      }
      requests.push({ url, method: request.method(), body: request.postData(), headers: await request.allHeaders() });
      return url.origin === origin && fixedAssets.test(url.pathname) ? route.continue() : route.abort();
    });

    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(20_000);
    assert.equal((await page.goto(origin))?.status(), 200);
    const input = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: 'Park projects near you', exact: true });
    const submit = page.getByRole('button', { name: 'Find park projects', exact: true });
    const tool = page.getByRole('group', { name: 'Around your block tools' }).getByRole('button', { name: 'Park projects', exact: true });
    await tool[press]();
    await page.getByRole('group', { name: 'Suggested park project question' }).getByRole('button').waitFor();
    await input.fill('park pro');
    const draft = 'What park projects are underway near [NYC address]?';
    const suggestion = page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option', { name: draft, exact: true });
    await suggestion.waitFor();
    assert.equal(requests.filter(({ url }) => url.pathname.startsWith('/park-projects/')).length, 0);

    async function ask({ address, typed = address, borough, zip }) {
      const prefix = `What park projects are underway near ${typed}`;
      await input.fill(prefix + ' within half a mile?');
      await input.evaluate((node, caret) => node.setSelectionRange(caret, caret), prefix.length);
      await input.press('ArrowLeft');
      await input.press('ArrowRight');
      const option = page.getByRole('listbox', { name: 'Matching NYC addresses' })
        .getByRole('option', { name: new RegExp(`${address}.*${borough} ${zip}`, 'i') });
      await option.waitFor();
      if (mobile) await option.tap();
      else {
        const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
        for (let n = 0; n <= index; n++) await input.press('ArrowDown');
        await input.press('Enter');
      }
      assert.equal(await input.inputValue(), `What park projects are underway near ${address}, ${borough} ${zip} within half a mile?`);
      await submit[press]();
    }

    async function checkResult(sample) {
      const { estimate, date, adjusted, sites, projects = 1, pins = sites.length, excluded } = sample;
      const answer = reply.locator('.park-project-answer');
      await answer.getByText(`${projects} matching park ${projects === 1 ? 'project' : 'projects'}`, { exact: true }).waitFor();
      await answer.getByText(`Closest site · ${sites[0]}`, { exact: true }).waitFor();
      await answer.getByText(estimate, { exact: true }).waitFor();
      assert.equal(await answer.getByText(estimate, { exact: true }).getAttribute('datetime'), date);
      await answer.getByText(adjusted ? /Adjusted construction estimate/ : /Projected construction completion/).waitFor();
      const map = reply.getByRole('img', { name: 'Park projects map', exact: true });
      await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await reply.locator('.local-marker').count(), pins);
      assert.equal(await reply.locator('.district-map-pin').count(), 0);
      if (excluded) assert.equal(await reply.getByRole('button', { name: new RegExp(excluded) }).count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    async function openCitation(details, sample) {
      const { id } = sample;
      const parksLink = details.getByRole('link', { name: `NYC Parks project ${id}`, exact: true });
      assert.equal(await parksLink.getAttribute('href'), parksPage(id));
      assert.equal(await parksLink.getAttribute('rel'), 'noreferrer');
      const link = details.getByRole('link', { name: `NYC Open Data project ${id}`, exact: true });
      assert.equal(await link.getAttribute('href'), source(id));
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      openingSource = source(id);
      const [popup, navigation] = await Promise.all([page.waitForEvent('popup'),
        context.waitForEvent('request', { predicate: request => request.isNavigationRequest() && request.url() === source(id) }),
        link[press]()]);
      try {
        const response = await navigation.response();
        assert.equal(response?.status(), 200);
        assert.equal(await navigation.headerValue('referer'), null);
        assert.equal(navigation.method(), 'GET');
        assert.equal(navigation.postData(), null);
        assert.doesNotMatch(navigation.url() + JSON.stringify(await navigation.allHeaders()), privateText);
        const rows = await response.json();
        const field = sample.adjusted ? 'constructionadjustedcompletion' : 'constructionprojectedcom';
        assert.ok(rows.every(row => row.trackerid === String(id) && row.currentphase === 'construction'
          && row[field]?.slice(0, 10) === sample.date));
        assert.deepEqual(rows.map(row => row.parkid).sort(), sample.sourceSites);
      } finally {
        await popup.close();
        openingSource = undefined;
      }
    }

    const [cadman] = samples;
    for (const sample of samples) {
      await ask(sample);
      await checkResult(sample);
      if (sample.id === 1505111) {
        const unknown = reply.locator('.park-project-group').filter({ hasText: 'Crotona Park Path Pavement Reconstruction' });
        await unknown.getByText('No construction completion estimate published.', { exact: true }).waitFor();
        const old = reply.locator('.park-project-group').filter({ hasText: 'Crotona Park Indian Lake Shoreline Restoration' });
        await old.getByText(/Check Parks for an updated estimate/).waitFor();
      }
      if (sample.id === 9394) {
        const group = reply.locator('.park-project-group');
        assert.equal(await group.count(), 1);
        assert.equal(await group.locator('.park-project-site').count(), 2);
      }
      for (const [index, site] of sample.sites.entries()) {
        const pin = reply.getByRole('button', { name: `${index + 1}. ${site}`, exact: true });
        if (!mobile && sample === cadman) {
          await pin.hover();
          await reply.getByRole('tooltip').getByText(sample.estimate, { exact: true }).waitFor();
        }
        await pin[press]();
        const details = reply.getByRole('region', { name: site, exact: true });
        await details.getByText(sample.estimate, { exact: true }).waitFor();
        assert.equal(await reply.locator('.local-map-result[data-active="true"]').count(), 1);
        if (sample.sourceSites.length > 1) await details.getByText('The schedule covers the whole project.').waitFor();
        if (index === 0) await openCitation(details, sample);
      }
    }
    assert.equal(requests.filter(({ url }) => url.pathname.startsWith('/park-projects/')).length, 2);

    await ask(cadman);
    await checkResult(cadman);
    const phase = reply.getByLabel('Project phase', { exact: true });
    await phase.selectOption('all');
    await reply.getByText('9 matching park projects', { exact: true }).waitFor();
    assert.ok(await reply.locator('.local-marker').count() > 1);
    await phase.selectOption('construction');
    await checkResult(cadman);

    const shareButton = reply.getByRole('button', { name: 'Share', exact: true });
    await shareButton[press]();
    assert.equal(await reply.getByRole('checkbox', { name: 'Include the exact address or location' }).isChecked(), false);
    await reply.getByRole('button', { name: 'Share link', exact: true })[press]();
    if (mobile) await page.waitForFunction(() => Boolean(window.sharedParkProjectUrl));
    else await reply.getByText('Link copied.', { exact: true }).waitFor();
    const shared = mobile ? await page.evaluate(() => window.sharedParkProjectUrl)
      : await page.evaluate(() => navigator.clipboard.readText());
    const fragment = decodeURIComponent(new URL(shared).hash);
    assert.match(fragment, /\[NYC address\]/);
    assert.doesNotMatch(fragment.replace(draft, ''), privateText);

    const beforeOffline = requests.length;
    await context.setOffline(true);
    await input.fill('What park projects are underway near 360 Adams St, Brooklyn 11201?');
    await submit[press]();
    await checkResult(cadman);
    assert.equal(requests.length, beforeOffline);

    for (const { url, method, body, headers } of requests) {
      assert.equal(url.origin, origin, url.href);
      assert.ok(fixedAssets.test(url.pathname), url.href);
      assert.equal(url.search + url.hash, '');
      assert.equal(method, 'GET');
      assert.equal(body, null);
      assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers), privateText);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ origin, width, chromium: browser.version(), results: samples.map(sample => ({
      borough: sample.borough, project: sample.id, pins: sample.pins ?? sample.sites.length, estimate: sample.estimate,
      adjusted: Boolean(sample.adjusted),
    })), officialRecordsOpened: samples.length, fixedRequests: requests.length, offlineRequests: 0, shareAddressOmitted: true }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4234', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', output => { if (output.toString().includes(origin)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined,
    args: ['--disable-background-networking'] });
  for (const width of [1440, 390]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
