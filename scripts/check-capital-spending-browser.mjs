import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { preview } from 'vite';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const live = process.argv.includes('--live');
const origin = live ? 'https://asknownyc.web.app' : 'http://127.0.0.1:4298';
const bundle = readFileSync('dist/index.html', 'utf8').match(/src="([^"]+\.js)"/)[1];
const asset = JSON.parse(readFileSync('src/capital-spending/asset.json', 'utf8'));
const timeline = JSON.parse(readFileSync('src/capital-timeline/asset.json', 'utf8'));
const council = JSON.parse(readFileSync('src/capital-funding/asset.json', 'utf8'));
const councilSource = JSON.parse(gunzipSync(readFileSync('public/capital-funding/' + council.file))).source;
const files = new Set(['/capital-spending/' + asset.file, '/capital-timeline/' + timeline.lines.file,
  '/capital-timeline/' + timeline.projects.file, '/capital-funding/' + council.file]);
const fixed = /^\/(?:$|favicon\.[\w]+|assets\/[\w.-]+|addresses\/[\w.-]+|boundaries\/districts\.json|bikestat\/(?:PROVENANCE\.json|map-[\w.-]+\.json\.gz))$/;
const snapshotPath = '/capital-spending/' + asset.file;
const libraryTimeline = '#question-capital-timeline-v1=20260512.20260928:funding:2027-i-lb-cc0719-lb-d104';
const recordPrefix = '#question-capital-spending-v1=202609.0a5061f2bf61:';
const libraryShare = recordPrefix + 'BPL:LBM27MPOH';
const bronxShare = recordPrefix + 'DCAS:E21-0006';
const source = 'https://data.cityofnewyork.us/resource/';
const mk = 'reporting_period=202609&managing_agency=BPL&fms_id=LBM27MPOH';
const bx = 'reporting_period=202609&managing_agency=DCAS&fms_id=E21-0006';
const boroughProjects = [
  { borough: 'Manhattan', agency: 'DOT', id: 'HBM1165', name: /RIVERSIDE DRIVE BR\/WEST 158TH/, amount: '$133,659,957' },
  { borough: 'Queens', agency: 'DOT', id: 'HBQ1203', name: /ROOSEVELT AVE BR OVER VAN WYCK/, amount: '$153,044,427' },
  { borough: 'Staten Island', agency: 'DDC', id: 'NDF-CRLYN', name: /Mary Cali Dalton Recreation Center/, amount: '$71,585,845', mapped: true },
];
const hillview = { borough: 'Citywide', agency: 'DEP', id: 'C519', name: /MODIFICATION OF CHAMBERS AT HILLVIEW/, amount: '$231,005,377' };
const sharedId = { agency: 'DOE', id: 'ACEDOE211', name: /^ACEDOE211$/, amount: '$1,699,707' };
const projectCitation = ({ agency, id }) => source + 'fb86-vt7u.json?' + new URLSearchParams({ reporting_period: '202609', managing_agency: agency, fms_id: id });
const projectHash = ({ agency, id }) => recordPrefix + agency + ':' + id;

async function profile(browser, mobile) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const press = mobile ? 'tap' : 'click';
  const requests = [];
  const errors = [];
  let expectedCitation;
  await context.addInitScript(touch => {
    Object.defineProperty(navigator, 'share', { value: touch ? async data => { window.spendingLink = data.url; } : undefined });
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async url => { window.spendingLink = url; } } });
  }, mobile);
  await context.route('**/*', async route => {
    const request = route.request();
    try {
      const url = new URL(request.url());
      assert.equal(request.method(), 'GET');
      assert.equal(request.postData(), null);
      const headers = await request.allHeaders();
      if (expectedCitation && url.href.split('#')[0] === expectedCitation.split('#')[0]) {
        assert.ok(request.isNavigationRequest());
        assert.equal(headers.referer, undefined);
        return await route.fulfill({ contentType: 'text/plain', body: 'Official citation target' });
      }
      assert.equal(url.origin, origin);
      assert.equal(url.search + url.hash, '');
      assert.ok(files.has(url.pathname) || fixed.test(url.pathname), url.pathname);
      assert.doesNotMatch(JSON.stringify(headers) + decodeURIComponent(request.url()),
        /Fort.{0,5}Hamilton|6802|McKinley|LBM27MPOH|E21-0006|Bronx.{0,5}Libr|HBM1165|HBQ1203|NDF-CRLYN|C519|ACEDOE211/i);
      requests.push(url.pathname);
      await route.continue();
    } catch (error) {
      errors.push(String(error));
      await route.abort();
    }
  });

  async function tab() {
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('websocket', () => errors.push('Unexpected WebSocket'));
    return { page, input: page.getByRole('textbox', { name: 'Your question' }),
      spending: page.getByRole('region', { name: 'Reported capital spending', exact: true }) };
  }

  async function follow(link, url) {
    assert.equal(await link.getAttribute('href'), url);
    assert.equal(await link.getAttribute('rel'), 'noreferrer');
    expectedCitation = url;
    try {
      const next = context.waitForEvent('page');
      await link[press]();
      const opened = await next;
      await opened.waitForURL(url);
      await opened.close();
    } finally {
      expectedCitation = undefined;
    }
  }

  async function share(tab, hash) {
    await tab.page.evaluate(() => { delete window.spendingLink; });
    await tab.spending.getByRole('button', { name: 'Share', exact: true })[press]();
    await tab.page.waitForFunction(() => window.spendingLink);
    assert.equal(await tab.page.evaluate(() => window.spendingLink), origin + '/' + hash);
  }

  return { context, requests, errors, press, tab, follow, share };
}

async function result(tab, library) {
  const total = tab.spending.locator('[data-spending-total]');
  await total.waitFor();
  assert.match(await total.innerText(), library ? /\$0 reported spent to date[\s\S]*\$2,000,000[\s\S]*May 18, 2026/ :
    /\$4,269,340 reported spent to date[\s\S]*\$8,276,627[\s\S]*May 18, 2026/);
  const table = tab.spending.getByRole('table', { name: 'Published fiscal-year spending' });
  const year = library ? 2027 : 2026;
  assert.deepEqual(await table.locator(`[data-fiscal-year="${year}"] td`).allTextContents(), library ? ['$2,000,000', 'Unlisted'] : ['$0', '$4,269,340']);
  const map = tab.spending.getByRole('img', { name: 'Capital spending project map' });
  if (library) {
    await map.waitFor();
    assert.equal(await tab.spending.locator('.local-marker').count(), 1);
    await tab.spending.getByText('Pin at the verified library address.').waitFor();
    assert.match(await tab.spending.getByRole('region', { name: 'Council adopted funding' }).innerText(), /\$1,000,000 FY2027/);
    assert.equal(await tab.spending.getByRole('link', { name: 'See the OMB funding timeline' }).getAttribute('href'), libraryTimeline);
  } else {
    assert.equal(await map.count(), 0);
    assert.deepEqual(await table.locator('[data-fiscal-year="2025"] td').allTextContents(), ['$7,674,765', '$0']);
  }
  assert.equal(await tab.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}

async function projectResult(tab, { borough, agency, id, name, amount, mapped }) {
  await tab.spending.getByRole('heading', { name, level: 3 }).waitFor();
  const total = tab.spending.locator('[data-spending-total]');
  await total.getByText(amount + ' reported spent to date', { exact: true }).waitFor();
  await total.getByText(`${agency} / ${id}${borough ? ' · ' + borough : ''}`, { exact: true }).waitFor();
  const map = tab.spending.getByRole('img', { name: 'Capital spending project map' });
  if (mapped) {
    await map.waitFor();
    assert.equal(await tab.spending.locator('.local-marker').count(), 1);
    await tab.spending.getByText(/Planning locations can be approximate/).waitFor();
  } else assert.equal(await map.count(), 0);
  assert.equal(await tab.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}

async function verify(browser, mobile) {
  const flow = await profile(browser, mobile);
  let replay;
  try {
    const tab = await flow.tab();
    const home = await tab.page.goto(origin);
    assert.equal(await tab.page.locator('script[type="module"][src]').getAttribute('src'), bundle);
    if (live) assert.equal(home.headers()['referrer-policy'], 'no-referrer');
    assert.ok(!flow.requests.includes(snapshotPath));
    await tab.page.evaluate(hash => { location.hash = hash; }, libraryTimeline);
    const handoff = tab.page.getByRole('button', { name: 'See reported spending', exact: true });
    await handoff.waitFor();
    assert.ok(!flow.requests.includes(snapshotPath));
    const next = tab.page.waitForResponse(response => response.url() === origin + snapshotPath);
    await handoff[flow.press]();
    await result(tab, true);
    const response = await next;
    assert.equal(response.status(), 200);
    const bytes = await response.body();
    const decoded = bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes;
    assert.equal(createHash('sha256').update(decoded).digest('hex'), asset.decodedSha256);
    if (live) {
      assert.match(response.headers()['cache-control'], /max-age=31536000.*\bimmutable\b/);
      assert.match(response.headers()['content-type'], /^application\/gzip/);
    }
    const marker = tab.spending.getByRole('button', { name: /McKinley Park Library/ });
    await marker[flow.press]();
    await tab.spending.locator('.local-map-details').getByText(/6802 Fort Hamilton Pkwy/).waitFor();
    await flow.follow(tab.spending.getByRole('link', { name: 'Official project budget and spending total' }), source + 'fb86-vt7u.json?' + mk);
    await flow.follow(tab.spending.getByRole('link', { name: 'Official fiscal-year spending records' }), source + 'gyhf-rsr3.json?' + mk);
    await flow.follow(tab.spending.getByRole('link', { name: 'Official Council budget · PDF page 48' }), councilSource + '#page=48');
    await flow.share(tab, libraryShare);

    const newQuestion = tab.spending.getByRole('button', { name: 'New question', exact: true });
    await newQuestion[flow.press]();
    await tab.input.fill('How much has the City spent on capital projects at 6802 Fort Hamilton Pkw');
    const address = tab.page.getByRole('listbox', { name: 'Matching NYC addresses' })
      .getByRole('option', { name: /6802 Fort Hamilton Pkwy.*Brooklyn 11219/i });
    await address[flow.press]();
    const submit = tab.page.getByRole('button', { name: 'Check project spending', exact: true });
    const ask = async text => {
      await newQuestion[flow.press]();
      await tab.input.fill(text);
      await submit[flow.press]();
    };
    await submit[flow.press]();
    await result(tab, true);

    await tab.spending.getByRole('button', { name: 'New question', exact: true })[flow.press]();
    await tab.input.fill('How much did the City spend in FY2026 on the capital project Bronx Libr');
    const project = tab.page.getByRole('listbox', { name: 'Matching capital projects' })
      .getByRole('option', { name: /NYPL Bronx Library.*DCAS \/ E21-0006/ });
    if (mobile) await project.tap();
    else {
      await project.waitFor();
      const options = tab.page.getByRole('listbox', { name: 'Matching capital projects' }).getByRole('option');
      const labels = await options.allTextContents();
      const index = labels.findIndex(text => text.includes('E21-0006'));
      assert.ok(index >= 0);
      for (let repeat = 0; repeat <= index; repeat++) await tab.input.press('ArrowDown');
      await tab.input.press('Enter');
    }
    assert.match(await tab.input.inputValue(), /DCAS \/ "E21-0006" in FY2026/);
    await submit[flow.press]();
    await result(tab, false);
    await flow.follow(tab.spending.getByRole('link', { name: 'Official FY2026 spending row' }), source + 'gyhf-rsr3.json?' + bx + '&fiscal_year=2026');
    await flow.follow(tab.spending.getByRole('link', { name: 'Official project budget and spending total' }), source + 'fb86-vt7u.json?' + bx);
    await flow.share(tab, bronxShare);

    for (const entry of [...boroughProjects, hillview]) {
      await ask(`How much has NYC spent on FMS project ${entry.agency} / ${entry.id}?`);
      await projectResult(tab, entry);
      await flow.follow(tab.spending.getByRole('link', { name: 'Official project budget and spending total' }), projectCitation(entry));
      await flow.share(tab, projectHash(entry));
    }
    await tab.spending.getByText('2 linked agency schedules', { exact: true })[flow.press]();
    await tab.spending.getByText(/Hillview Reservoir Chemical Addition Facilities · Schedule 568/).waitFor();
    await tab.spending.getByText(/Hillview Reservoir Flow Control Improvements · Schedule 569/).waitFor();
    assert.equal(await tab.spending.locator('[data-spending-total]').count(), 1);

    await ask('How much has NYC spent on FMS project ACEDOE211?');
    await tab.spending.getByText('Which capital project should I open?', { exact: true }).waitFor();
    await tab.spending.getByText('DCAS / ACEDOE211 · Bronx', { exact: true }).waitFor();
    assert.equal(await tab.spending.getByRole('button', { name: 'Share', exact: true }).count(), 0);
    await tab.spending.getByRole('button', { name: 'ACEDOE211', exact: true })[flow.press]();
    await projectResult(tab, sharedId);
    await tab.spending.getByText('The dashboard has no fiscal-year rows for this project.', { exact: true }).waitFor();
    await flow.follow(tab.spending.getByRole('link', { name: 'Official project budget and spending total' }), projectCitation(sharedId));
    await flow.share(tab, projectHash(sharedId));

    await ask('How much has NYC spent on FMS project BPL / LBM27MPOH in FY2026?');
    await tab.spending.getByText('The dashboard has no FY2026 row for this project.', { exact: true }).waitFor();
    await result(tab, true);
    await tab.page.evaluate(hash => { location.hash = hash; }, recordPrefix + 'BPL:ZZ99999');
    await tab.spending.getByText('No spending record matches this project in the September 2026 dashboard.').waitFor();
    await tab.page.evaluate(hash => { location.hash = hash; }, libraryShare.replace('202609', '202605'));
    await tab.page.getByText(/This result link is invalid/).waitFor();
    assert.equal(flow.requests.filter(path => path === snapshotPath).length, 1);

    replay = await profile(browser, mobile);
    const receiver = await replay.tab();
    await receiver.page.goto(origin + '/' + libraryShare);
    await result(receiver, true);
    const statenIsland = boroughProjects.find(project => project.mapped);
    await receiver.page.evaluate(hash => { location.hash = hash; }, projectHash(statenIsland));
    await projectResult(receiver, statenIsland);
    const offline = await replay.tab();
    await offline.page.goto(origin, { waitUntil: 'networkidle' });
    const before = replay.requests.length;
    await replay.context.setOffline(true);
    for (const [hash, library] of [[bronxShare, false], [libraryShare, true]]) {
      await offline.page.evaluate(hash => { location.hash = hash; }, hash);
      await result(offline, library);
      assert.equal(await offline.input.inputValue(), 'Show this shared capital project spending record.');
    }
    for (const entry of [...boroughProjects, hillview, sharedId]) {
      await offline.page.evaluate(hash => { location.hash = hash; }, projectHash(entry));
      await projectResult(offline, entry);
      assert.equal(await offline.input.inputValue(), 'Show this shared capital project spending record.');
    }
    assert.equal(replay.requests.length, before);
    assert.ok(!replay.requests.some(path => path.startsWith('/addresses/')));
    assert.deepEqual([...flow.errors, ...replay.errors], []);
    console.log(`${mobile ? 'Mobile' : 'Desktop'}: 5/5 boroughs, McKinley handoff and map, Bronx Library FY2026, both autocomplete flows, Hillview schedules, ambiguous agency, missing amounts, invalid links, 10 citation navigations and 7 ID-only offline replays passed. One spending asset download, zero offline requests, and no private input in requests.`);
  } finally {
    await replay?.context.close();
    await flow.context.close();
  }
}

const server = live ? undefined : await preview({ preview: { host: '127.0.0.1', port: 4298, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME });
  console.log(`Headless Chrome ${browser.version()} at ${origin}`);
  for (const mobile of [false, true]) await verify(browser, mobile);
} finally {
  await browser?.close();
  if (server) await new Promise((done, reject) => server.httpServer.close(error => error ? reject(error) : done()));
}
