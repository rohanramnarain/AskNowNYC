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
const origin = live ? 'https://asknownyc.web.app' : 'http://127.0.0.1:4297';
const bundle = readFileSync('dist/index.html', 'utf8').match(/src="([^"]+\.js)"/)[1];
const asset = JSON.parse(readFileSync('src/capital-timeline/asset.json', 'utf8'));
const council = JSON.parse(readFileSync('src/capital-funding/asset.json', 'utf8'));
const sources = JSON.parse(gunzipSync(readFileSync('public/capital-funding/' + council.file)));
const files = new Map([
  ['/capital-timeline/' + asset.lines.file, asset.lines],
  ['/capital-timeline/' + asset.projects.file, asset.projects],
  ['/capital-funding/' + council.file, council],
]);
const staticAssets = /^\/(?:$|favicon\.[\w]+|assets\/[\w.-]+|addresses\/[\w.-]+|boundaries\/districts\.json|bikestat\/(?:PROVENANCE\.json|map-[\w.-]+\.json\.gz))$/;
const budget = sources.source + '#page=48';
const libraryPlan = 'https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26b.pdf';
const mayLibraryPlan = 'https://www.nyc.gov/assets/omb/downloads/pdf/exec26/com5-26b.pdf';
const mayPlan = 'https://www.nyc.gov/assets/omb/downloads/pdf/exec26/com5-26c.pdf#page=20';
const septemberPlan = 'https://www.nyc.gov/assets/omb/downloads/pdf/ccp/fy27/ccp-09-26c.pdf#page=18';
const openDataCitation = (code, date) => 'https://data.cityofnewyork.us/resource/2cmn-uidm.json?$where=' +
  encodeURIComponent(`pub_date=${date} AND replace(replace(budline,' ',''),'-','')='${code}'`);
const boroughs = [
  { name: 'Brooklyn', label: 'P D017', row: ['$1,000,000', '$9,825,000', '+$8,825,000'], project: '038LBC17DRBR', line: 'LBK001' },
  { name: 'Manhattan', label: 'P D018', row: ['$907,000', '$12,988,000', '+$12,081,000'], project: '037LNCA10FWT', line: 'LND008' },
  { name: 'Queens', label: 'P D019', row: ['$2,383,000', '$21,092,000', '+$18,709,000'], project: '039LQ122-CMC', line: 'LQD001' },
  { name: 'Staten Island', label: 'P D020', row: ['$0', '$6,197,000', '+$6,197,000'], project: '037LNRA17WNB', line: 'LNR001' },
  { name: 'Bronx', label: 'P D021', row: ['$0', '$10,925,000', '+$10,925,000'], project: '037LNXA11BXT', line: 'LNX001' },
].map(fixture => ({ ...fixture, code: fixture.label.replace(' ', '') }));
const citationPaths = new Set([
  budget, libraryPlan, mayLibraryPlan, mayPlan, septemberPlan,
  ...boroughs.flatMap(({ code }) => [openDataCitation(code, 20260512), openDataCitation(code, 20260928)]),
].map(url => new URL(url.split('#')[0]).href));
const baseFragment = '#question-capital-timeline-v1=20260512.20260928:';
const libraryHash = baseFragment + 'funding:2027-i-lb-cc0719-lb-d104';
const parksHash = baseFragment + 'line:PD018';
const expectedRows = [
  ['FY2027', '$907,000', '$12,988,000', '+$12,081,000'],
  ['FY2028', '$11,140,000', '$3,135,000', '-$8,005,000'],
  ['FY2029', '$83,865,000', '$6,779,000', '-$77,086,000'],
  ['FY2030', '$51,690,000', '$162,476,000', '+$110,786,000'],
];

async function profile(browser, mobile) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  const requests = [];
  const failures = [];
  const press = mobile ? 'tap' : 'click';
  await context.addInitScript(touch => {
    Object.defineProperty(navigator, 'share', { value: touch ? async data => { window.capturedTimelineLink = data.url; } : undefined });
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async url => { window.capturedTimelineLink = url; } } });
  }, mobile);
  await context.route('**/*', async route => {
    const request = route.request();
    try {
      const url = new URL(request.url());
      assert.equal(request.method(), 'GET');
      assert.equal(request.postData(), null);
      const headers = await request.allHeaders();
      if (citationPaths.has(url.href.split('#')[0])) {
        assert.equal(headers.referer, undefined);
        // Exercise the actual link target in Chrome without depending on the City PDF viewer.
        return await route.fulfill({ contentType: 'text/html', body: 'Budget citation' });
      }
      assert.equal(url.origin, origin);
      assert.equal(url.search + url.hash, '');
      assert.ok(files.has(url.pathname) || staticAssets.test(url.pathname), url.pathname);
      assert.doesNotMatch(JSON.stringify(headers) + decodeURIComponent(request.url()),
        /McKinley|Fort.{0,5}Hamilton|6802|cc0719|PD01[7-9]|PD02[01]|037LN|039LQ|038LB/i);
      requests.push(url.pathname);
      await route.continue();
    } catch (error) {
      failures.push(String(error));
      await route.abort();
    }
  });

  async function tab() {
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => failures.push(error.message));
    page.on('websocket', () => failures.push('Unexpected websocket'));
    return {
      page,
      input: page.getByRole('textbox', { name: 'Your question' }),
      reply: page.getByRole('region', { name: 'Capital funding timeline', exact: true }),
    };
  }

  async function follow(link, expected) {
    assert.equal(await link.getAttribute('href'), expected);
    assert.equal(await link.getAttribute('rel'), 'noreferrer');
    const popup = context.waitForEvent('page');
    await link[press]();
    const opened = await popup;
    await opened.waitForURL(url => url.href === new URL(expected).href);
    await opened.close();
  }

  async function share(tab, hash) {
    await tab.page.evaluate(() => { delete window.capturedTimelineLink; });
    await tab.reply.getByRole('button', { name: 'Share', exact: true })[press]();
    await tab.page.waitForFunction(() => window.capturedTimelineLink);
    const url = await tab.page.evaluate(() => window.capturedTimelineLink);
    assert.equal(url, origin + '/' + hash);
    return url;
  }

  return { context, tab, follow, share, press, requests, failures };
}

async function library(tab) {
  const adopted = tab.reply.locator('[data-timeline-adopted]');
  const planned = tab.reply.locator('[data-timeline-planned]');
  await adopted.waitFor();
  assert.match(await adopted.innerText(), /Council adopted funding · FY2027[\s\S]*\$1,000,000[\s\S]*LB CC0719/);
  assert.match(await planned.innerText(), /May 12, 2026 Executive plan[\s\S]*\$1,000,000 planned for June 2027 · Construction on LB K001 \(CONS 001\)[\s\S]*September 28, 2026 Adopted plan[\s\S]*\$1,000,000 planned for June 2027 · Construction on LB D104 \(CONS 002\)[\s\S]*Both releases schedule the same LB K001 activity/);
  assert.equal(await planned.getByRole('link', { name: /LB K001 · PDF page 508/ }).getAttribute('href'), mayLibraryPlan + '#page=508');
  assert.equal(await planned.getByRole('link', { name: /LB D104 · PDF page 477/ }).getAttribute('href'), libraryPlan + '#page=477');
  assert.equal(await planned.getByRole('link', { name: /LB K001 · PDF page 480/ }).getAttribute('href'), libraryPlan + '#page=480');
  assert.equal(await adopted.getByRole('link', { name: /Official Council budget/ }).getAttribute('href'), budget);
  await tab.reply.getByRole('img', { name: 'Funding timeline project map' }).waitFor();
  assert.equal(await tab.reply.locator('.local-marker').count(), 1);
  await tab.reply.getByText('Pin at the verified library address.').waitFor();
  assert.match(await tab.reply.getByRole('region', { name: 'Budget line LB D104 comparison' }).innerText(), /\$15,742,000[\s\S]*\$26,341,000/);
  assert.equal(await tab.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}

async function parks(tab) {
  const region = tab.reply.getByRole('region', { name: 'Budget line P D018 comparison' });
  await region.waitFor();
  assert.match(await region.innerText(), /\$147,602,000[\s\S]*\$185,378,000[\s\S]*\+\$37,776,000/);
  assert.match(await region.innerText(), /\$35,722,000 in FY2026, outside the shared comparison window/);
  const rows = await region.locator('tbody tr').evaluateAll(elements => elements.map(row =>
    [...row.children].map(cell => cell.textContent.trim())));
  assert.deepEqual(rows, expectedRows);
  assert.equal(await tab.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}

async function compareBorough(tab, { label, row }) {
  const table = tab.reply.getByRole('table', { name: /City funds · FY2027/ });
  await tab.reply.getByRole('region', { name: `Budget line ${label} comparison` }).waitFor();
  assert.deepEqual(await table.locator('[data-fiscal-year="2027"]').locator('td').allTextContents(), row);
  assert.equal(await tab.reply.getByRole('img', { name: 'Funding timeline project map' }).count(), 0);
}

async function mappedProject(tab, { project, line }) {
  await tab.reply.locator('[data-timeline-planned]').getByText(/project’s own commitment timing is unverified/).waitFor();
  await tab.reply.getByRole('img', { name: 'Funding timeline project map' }).waitFor();
  assert.equal(await tab.reply.locator('.local-marker').count(), 1, project);
  const label = line.replace(/^([A-Z]{2})/, '$1 ');
  await tab.reply.getByRole('region', { name: `Budget line ${label} comparison` }).waitFor();
  await tab.reply.getByText(/Planning locations can be approximate/).waitFor();
  assert.equal(await tab.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, project);
}

async function verify(browser, mobile) {
  const flow = await profile(browser, mobile);
  let receiver;
  try {
    const tab = await flow.tab();
    const home = await tab.page.goto(origin);
    assert.equal(await tab.page.locator('script[type="module"][src]').getAttribute('src'), bundle);
    if (live) assert.equal(home.headers()['referrer-policy'], 'no-referrer');
    const ask = async input => {
      const previous = tab.reply.getByRole('button', { name: 'New question', exact: true });
      if (await previous.isVisible()) {
        await previous[flow.press]();
        await tab.reply.waitFor({ state: 'hidden' });
      }
      await tab.input.fill(input);
      await tab.page.getByRole('button', { name: 'Compare capital plans', exact: true })[flow.press]();
    };
    assert.equal(flow.requests.filter(url => files.has(url)).length, 0);
    await tab.input.fill('What FY2027 City capital funding is listed at 6802 Fort Hamilton Pkw');
    const option = tab.page.getByRole('listbox', { name: 'Matching NYC addresses' })
      .getByRole('option', { name: /6802 Fort Hamilton Pkwy.*Brooklyn 11219/i });
    await option[flow.press]();
    await tab.page.getByRole('button', { name: 'Find capital funding', exact: true })[flow.press]();
    const funding = tab.page.getByRole('region', { name: 'City capital funding', exact: true });
    await funding.getByText(/\$1,000,000 · FY2027 adopted addition/).waitFor();
    const downloads = [...files.keys()].filter(url => url.startsWith('/capital-timeline/')).map(url =>
      tab.page.waitForResponse(response => response.url() === origin + url));
    await funding.getByRole('button', { name: 'See planned commitments', exact: true })[flow.press]();
    await library(tab);
    for (const response of await Promise.all(downloads)) {
      const body = await response.body();
      const decoded = body[0] === 31 && body[1] === 139 ? gunzipSync(body) : body;
      assert.equal(createHash('sha256').update(decoded).digest('hex'), files.get(new URL(response.url()).pathname).decodedSha256);
      if (live) {
        assert.match(response.headers()['cache-control'], /\bimmutable\b/);
        assert.match(response.headers()['content-type'], /^application\/gzip/);
      }
    }
    await flow.follow(tab.reply.locator('[data-timeline-adopted]').getByRole('link', { name: /Official Council budget/ }), budget);
    await flow.follow(tab.reply.getByRole('link', { name: 'OMB project detail for LB K001 · PDF page 508' }), mayLibraryPlan + '#page=508');
    await flow.follow(tab.reply.getByRole('link', { name: 'OMB project detail for LB D104 · PDF page 477' }), libraryPlan + '#page=477');
    await flow.follow(tab.reply.getByRole('link', { name: 'OMB project detail for LB K001 · PDF page 480' }), libraryPlan + '#page=480');
    const libraryLine = tab.reply.getByRole('region', { name: 'Budget line LB D104 comparison' });
    await flow.follow(libraryLine.getByRole('link', { name: 'May 12, 2026 Executive plan', exact: true }), mayLibraryPlan + '#page=504');
    await flow.follow(libraryLine.getByRole('link', { name: 'September 28, 2026 Adopted plan', exact: true }), libraryPlan + '#page=476');
    const libraryUrl = await flow.share(tab, libraryHash);
    const replays = [[libraryUrl, library]];
    for (const fixture of boroughs) {
      const { label, name, code, project, line } = fixture;
      await ask(`How did planned commitments change for capital budget line ${label} in ${name}?`);
      await compareBorough(tab, fixture);
      if (code === 'PD018') await parks(tab);
      await flow.follow(tab.reply.getByRole('link', { name: 'May 12, 2026 Executive plan', exact: true }),
        code === 'PD018' ? mayPlan : openDataCitation(code, 20260512));
      await flow.follow(tab.reply.getByRole('link', { name: 'September 28, 2026 Adopted plan', exact: true }),
        code === 'PD018' ? septemberPlan : openDataCitation(code, 20260928));
      const lineShare = await flow.share(tab, code === 'PD018' ? parksHash : baseFragment + 'line:' + code);
      replays.push([lineShare, code === 'PD018' ? parks : offline => compareBorough(offline, fixture)]);

      await ask(`Show the capital funding timeline for project ${project}.`);
      if (name === 'Brooklyn' || name === 'Staten Island') {
        await tab.reply.getByText('Which budget line should I compare for this project?', { exact: true }).waitFor();
        assert.equal(await tab.reply.getByRole('button', { name: 'Share', exact: true }).count(), 0);
        await tab.reply.getByRole('button', { name: line.replace(/^([A-Z]{2})/, '$1 '), exact: true })[flow.press]();
      }
      await mappedProject(tab, fixture);
      const projectShare = await flow.share(tab, baseFragment + 'project:' + project + '~' + line);
      replays.push([projectShare, offline => mappedProject(offline, fixture)]);
    }
    await ask('Show the capital funding timeline for project 035L19TECHUP.');
    await tab.reply.getByText('Technology Upgrades - Research Libraries', { exact: true }).waitFor();
    await tab.reply.getByRole('region', { name: 'Budget line L 0101 comparison' }).waitFor();
    assert.equal(await tab.reply.getByRole('img', { name: 'Funding timeline project map' }).count(), 0);
    await ask('Compare the capital commitment plans for budget line AG KN100.');
    const missing = tab.reply.getByRole('region', { name: 'Budget line AG KN100 comparison' });
    await missing.waitFor();
    assert.deepEqual(await missing.locator('[data-fiscal-year="2028"] td').allTextContents(), ['Unlisted', '$0', '—']);
    await ask('Compare capital commitment plans for budget line P D822.');
    await tab.reply.getByText('STREET AND PARK TREE PLANTING, CITYWIDE', { exact: true }).waitFor();
    await tab.page.evaluate(() => { location.hash = 'question-capital-timeline-v1=20260512.20260928:line:ZZ9999'; });
    await tab.reply.getByText('That public record is unavailable in the two included capital plans.').waitFor();
    await tab.page.evaluate(() => { location.hash = 'question-capital-timeline-v1=20260512.20240229:line:PD018'; });
    await tab.page.getByText(/This result link is invalid/).waitFor();
    for (const path of files.keys()) assert.equal(flow.requests.filter(url => url === path).length, 1, path);

    receiver = await profile(browser, mobile);
    const fresh = await receiver.tab();
    await fresh.page.goto(libraryUrl);
    await library(fresh);
    const offline = await receiver.tab();
    await offline.page.goto(origin);
    await offline.input.waitFor();
    const count = receiver.requests.length;
    await receiver.context.setOffline(true);
    for (const [url, verifyResult] of replays) {
      await offline.page.evaluate(hash => { location.hash = hash; }, new URL(url).hash);
      await verifyResult(offline);
    }
    assert.equal(receiver.requests.length, count);
    assert.ok(!receiver.requests.some(url => url.startsWith('/addresses/')));
    assert.deepEqual([...flow.failures, ...receiver.failures], []);
    console.log(`${mobile ? 'Mobile' : 'Desktop'}: 5/5 borough budget lines and 5/5 mapped projects, McKinley handoff, P D018 FY2027–30, 16 citation navigations, 11 ID-only shares and 11 offline replays passed. Shared and missing lines, unmapped project, citywide line, and invalid links passed. Three fixed data files downloaded once each, no private inputs in network requests.`);
  } finally {
    await receiver?.context.close();
    await flow.context.close();
  }
}

const server = live ? undefined : await preview({ preview: { host: '127.0.0.1', port: 4297, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME });
  console.log(`Headless Chrome ${browser.version()} at ${origin}`);
  for (const mobile of [false, true]) await verify(browser, mobile);
} finally {
  await browser?.close();
  if (server) await new Promise((done, reject) => server.httpServer.close(error => error ? reject(error) : done()));
}
