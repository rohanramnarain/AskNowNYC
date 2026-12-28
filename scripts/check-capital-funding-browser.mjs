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
const origin = live ? 'https://asknownyc.web.app' : 'http://127.0.0.1:4296';
const asset = JSON.parse(readFileSync('src/capital-funding/asset.json', 'utf8'));
const path = '/capital-funding/' + asset.file;
const bytes = readFileSync('public' + path);
const { source, sourceSha256 } = JSON.parse(gunzipSync(bytes));
const bundle = readFileSync('dist/index.html', 'utf8').match(/src="([^"]+\.js)"/)[1];
const boroughCases = [
  { borough: 'Brooklyn', total: 285, question: 'What FY2027 capital funding went to McKinley Park Library in Brooklyn?',
    key: '2027-i-lb-cc0719-lb-d104', subId: 'LB CC0719', amount: '$1,000,000', sponsor: 'AVILÉS', pdfPage: 48 },
  { borough: 'Manhattan', total: 311, question: 'What was the FY2027 capital funding for NYPL security upgrades CD3 in Manhattan?',
    key: '2027-i-ln-cc0079-ln-d008', subId: 'LN CC0079', amount: '$250,000', sponsor: 'WILSON', pdfPage: 49 },
  { borough: 'Bronx', total: 199, question: 'Show FY2027 capital funding for City Island Branch HVAC and roof replacement in the Bronx.',
    key: '2027-i-ln-cc0330-ln-d008', subId: 'LN CC0330', amount: '$300,000', sponsor: 'ALDEBOL', pdfPage: 49 },
  { borough: 'Queens', total: 325, question: 'How much FY2027 capital funding went to the Middle Village Library renovation in Queens?',
    key: '2027-i-lq-cc1158-lq-d122', subId: 'LQ CC1158', amount: '$3,500,000', sponsor: 'SPEAKER', pdfPage: 50 },
  { borough: 'Staten Island', total: 92, question: 'Find the FY2027 capital funding for the NYPL technology refresh CD50 in Staten Island.',
    key: '2027-i-ln-cc1161-ln-d008', subId: 'LN CC1161', amount: '$250,000', sponsor: 'CARR', pdfPage: 49 },
];
const [brooklyn] = boroughCases;
const shareUrl = key => `${origin}/#question-capital-funding-v1=${key}`;
const citationUrl = pdfPage => `${source}#page=${pdfPage}`;
const downloadRoutes = /^\/(?:$|favicon\.[\w]+|assets\/[\w.-]+|addresses\/[\w.-]+|boundaries\/districts\.json|bikestat\/(?:PROVENANCE\.json|map-[\w.-]+\.json\.gz))$/;
const privateText = /6802|Fort.{0,5}Hamilton|360.{0,5}Adams|McKinley|highlawn|middle.{0,5}village|city.{0,5}island.{0,5}branch|technology.{0,5}refresh|nypl.{0,5}security|cc\d{4}/i;

async function session(browser, mobile) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  const requests = [];
  const failures = [];
  await context.addInitScript(touch => {
    Object.defineProperty(navigator, 'share', { value: touch ? async payload => { window.capturedShare = payload; } : undefined });
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async link => { window.capturedShare = link; } } });
  }, mobile);
  await context.route('**/*', async route => {
    const request = route.request();
    try {
      const url = new URL(request.url());
      if (url.href.split('#')[0] === source) {
        assert.equal(request.method(), 'GET');
        assert.equal(request.postData(), null);
        assert.equal((await request.allHeaders()).referer, undefined);
        // Verify link navigation in isolation. The optional source check retrieves the real PDF.
        await route.fulfill({ contentType: 'text/html', body: 'Official Council PDF navigation' });
        return;
      }
      assert.equal(url.origin, origin);
      assert.equal(request.method(), 'GET');
      assert.equal(request.postData(), null);
      assert.equal(url.search + url.hash, '');
      assert.ok(url.pathname === path || downloadRoutes.test(url.pathname), url.pathname);
      assert.doesNotMatch(JSON.stringify(await request.allHeaders()) + decodeURIComponent(request.url()), privateText);
      requests.push(url.pathname);
      await route.continue();
    } catch (error) {
      failures.push(error.message);
      await route.abort();
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => failures.push(error.message));
  page.on('websocket', () => failures.push('Unexpected websocket'));
  const input = page.getByRole('textbox', { name: 'Your question' });
  const reply = page.getByRole('region', { name: 'City capital funding', exact: true });
  const press = mobile ? 'tap' : 'click';
  return { context, page, input, reply, requests, failures, press,
    async ask(question) {
      await input.fill(question);
      await page.getByRole('button', { name: 'Find capital funding', exact: true })[press]();
    },
    async reset() {
      await reply.getByRole('button', { name: 'New question', exact: true })[press]();
      await reply.waitFor({ state: 'hidden' });
    },
    async share(key) {
      await page.evaluate(() => { delete window.capturedShare; });
      await reply.getByRole('button', { name: 'Share', exact: true })[press]();
      await page.waitForFunction(() => window.capturedShare);
      const url = shareUrl(key);
      assert.deepEqual(await page.evaluate(() => window.capturedShare), mobile ? { title: 'AskNowNYC result', url } : url);
      assert.equal(new URL(page.url()).hash, '');
      return url;
    },
  };
}

async function exactResult(session, { key, borough, amount, sponsor, subId, pdfPage }) {
  const { page, reply } = session;
  const record = reply.locator(`[data-capital-record="${key}"]`);
  await record.waitFor();
  const text = await record.innerText();
  assert.ok(text.includes(`· ${borough}\n`), text);
  assert.ok(text.includes(`${amount} · FY2027 adopted addition`), text);
  assert.ok(text.includes(`Sponsor · ${sponsor}`), text);
  assert.ok(text.includes(`Council Sub ID ${subId} · Budget line`), text);
  const citation = record.getByRole('link', { name: `Official Council budget · PDF page ${pdfPage}` });
  assert.equal(await citation.getAttribute('href'), citationUrl(pdfPage));
  assert.equal(await citation.getAttribute('rel'), 'noreferrer');
  assert.equal(await citation.getAttribute('target'), '_blank');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  return citation;
}

async function expectBrooklynMap(reply) {
  const map = reply.getByRole('img', { name: 'Capital project location' });
  await map.waitFor();
  await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
  assert.equal(await reply.locator('.local-marker').count(), 1);
}

async function followCitation({ context, press }, citation, pdfPage) {
  const opened = context.waitForEvent('page');
  await citation[press]();
  const sourcePage = await opened;
  await sourcePage.waitForURL(citationUrl(pdfPage));
  await sourcePage.close();
}

async function pickAddress({ page, input, press }, address) {
  const option = page.getByRole('listbox', { name: 'Matching NYC addresses' }).getByRole('option', { name: address });
  await option.waitFor();
  if (press === 'tap') await option.tap();
  else {
    const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
    for (let i = 0; i <= index; i++) await input.press('ArrowDown');
    await input.press('Enter');
  }
}

async function verify(browser, mobile) {
  const sender = await session(browser, mobile);
  const { context, page, input, reply, press, requests } = sender;
  let recipient;
  try {
    const homepage = await page.goto(origin);
    assert.equal(await page.locator('script[type="module"][src]').getAttribute('src'), bundle);
    if (live) assert.equal(homepage.headers()['referrer-policy'], 'no-referrer');
    assert.equal(requests.includes(path), false);
    await input.fill('capital funding McKinley');
    await page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option', { name: /McKinley Park Library/ }).first().waitFor();
    const draft = 'What FY2027 City capital funding is listed at 6802 Fort Hamilton Pkw';
    await input.fill(draft);
    await pickAddress(sender, /6802 Fort Hamilton Pkwy.*Brooklyn 11219/i);
    assert.match(await input.inputValue(), /6802 Fort Hamilton Pkwy, Brooklyn 11219/i);
    const response = page.waitForResponse(item => item.url() === origin + path);
    await page.getByRole('button', { name: 'Find capital funding', exact: true })[press]();
    const download = await response;
    assert.equal(download.status(), 200);
    const body = await download.body();
    const packed = body[0] === 31 && body[1] === 139;
    assert.equal(createHash('sha256').update(packed ? gunzipSync(body) : body).digest('hex'), asset.decodedSha256);
    if (download.headers()['content-length']) assert.equal(Number(download.headers()['content-length']), bytes.length);
    if (live) {
      assert.match(download.headers()['cache-control'], /\bimmutable\b/);
      assert.equal(download.headers()['content-type']?.split(';')[0], 'application/gzip');
    }
    const citation = await exactResult(sender, brooklyn);
    await expectBrooklynMap(reply);
    const pin = reply.getByRole('button', { name: /McKinley Park Library Renovation/i });
    await pin[press]();
    await reply.getByRole('button', { name: 'Close map details' }).waitFor();
    await followCitation(sender, citation, brooklyn.pdfPage);
    const shares = [await sender.share(brooklyn.key)];
    await sender.reset();

    for (const fixture of boroughCases) {
      await sender.ask(`Find FY2027 City capital funding in ${fixture.borough}.`);
      await reply.getByText(`Showing 12 of ${fixture.total} matches.`, { exact: false }).waitFor();
      assert.equal(await reply.getByRole('button', { name: 'Share', exact: true }).count(), 0);
      await sender.reset();
      await sender.ask(fixture.question);
      const citation = await exactResult(sender, fixture);
      if (fixture === brooklyn) await expectBrooklynMap(reply);
      else {
        assert.equal(await reply.getByRole('img', { name: 'Capital project location' }).count(), 0);
        await followCitation(sender, citation, fixture.pdfPage);
        shares.push(await sender.share(fixture.key));
      }
      await sender.reset();
    }

    recipient = await session(browser, mobile);
    await recipient.page.goto(shares[0]);
    await exactResult(recipient, brooklyn);
    await expectBrooklynMap(recipient.reply);
    // Use a second, already loaded shell to prove the cached data survives a new tab.
    const offline = await recipient.context.newPage();
    await offline.goto(origin);
    const offlineView = { page: offline, reply: offline.getByRole('region', { name: 'City capital funding', exact: true }) };
    const offlineInput = offline.getByRole('textbox', { name: 'Your question' });
    await offlineInput.waitFor();
    const count = recipient.requests.length;
    await recipient.context.setOffline(true);
    for (const [index, fixture] of boroughCases.entries()) {
      await offline.evaluate(hash => { location.hash = hash; }, new URL(shares[index]).hash);
      await exactResult(offlineView, fixture);
      assert.equal(await offlineInput.inputValue(), 'Show this shared City capital funding record.');
      if (fixture === brooklyn) await expectBrooklynMap(offlineView.reply);
    }
    assert.equal(recipient.requests.length, count);
    assert.ok(!recipient.requests.some(url => url.startsWith('/addresses/')));

    await sender.ask('Show FY2027 capital funding for Highlawn Library Upgrade.');
    await reply.getByRole('button', { name: /LB CC0766/ }).waitFor();
    await reply.getByRole('button', { name: /LB CC1076/ }).waitFor();
    assert.equal(await reply.getByRole('button', { name: 'Share', exact: true }).count(), 0);
    await reply.getByRole('button', { name: /LB CC1076/ })[press]();
    await reply.locator('[data-capital-record="2027-i-lb-cc1076-lb-d104"]').waitFor();
    await sender.share('2027-i-lb-cc1076-lb-d104');
    await sender.reset();
    await sender.ask('Show FY2028 capital funding for Hunts Point Food Distribution Center.');
    const outYear = reply.locator('[data-capital-record="2027-i-ed-cc0979-ed-d075"]');
    await outYear.waitFor();
    assert.match(await outYear.innerText(), /\$13,000,000 · FY2028 out-year amount in the FY2027 report[\s\S]*\$12,000,000 · FY2027 adopted addition/);
    await followCitation(sender, outYear.getByRole('link', { name: 'Official Council budget · PDF page 37' }), 37);
    await sender.reset();

    await input.fill('What FY2027 capital funding is listed at 360 Adams St, Brooklyn?');
    await pickAddress(sender, /360 Adams St.*Brooklyn 11201/i);
    await page.getByRole('button', { name: 'Find capital funding', exact: true })[press]();
    await reply.getByText('No matching funding record in this snapshot', { exact: true }).waitFor();
    assert.equal(await reply.getByRole('img', { name: 'Capital project location' }).count(), 0);
    await reply.getByRole('button', { name: 'Search funding records in Brooklyn' })[press]();
    await reply.getByText('Showing 12 of 285 matches.', { exact: false }).waitFor();
    await sender.reset();
    await sender.ask('Find FY2027 capital funding across NYC.');
    await reply.getByText('Showing 12 of 1213 matches.', { exact: false }).waitFor();
    await sender.reset();
    await sender.ask('Show the City capital funding record PW CC1276.');
    await reply.getByText(/Public Buildings · Borough unconfirmed/i).waitFor();
    await sender.reset();

    await page.evaluate(() => { location.hash = 'question-capital-funding-v1=2027-i-ed-cc9999-ed-d001'; });
    await reply.getByText('No matching funding record in this snapshot', { exact: true }).waitFor();
    assert.equal(await reply.getByRole('button', { name: 'Share', exact: true }).count(), 0);
    await page.evaluate(() => { location.hash += '&address=private'; });
    await page.getByText(/This result link is invalid/).waitFor();
    assert.equal(requests.filter(url => url === path).length, 1);
    assert.deepEqual([...sender.failures, ...recipient.failures], []);
    console.log(`${mobile ? 'Mobile' : 'Desktop'}: 5/5 boroughs and exact shares, 5/5 offline replays in a second tab, 6 citation clicks without a referrer, McKinley map, unverified address and borough fallback, repeated project, FY2028, and invalid shares passed. Catalog: one ${bytes.length.toLocaleString()}-byte gzip download. ${requests.length} fixed GETs in sender, zero offline requests.`);
  } finally {
    await recipient?.context.close();
    await context.close();
  }
}

const server = live ? undefined : await preview({ preview: { host: '127.0.0.1', port: 4296, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME });
  console.log(`Headless Chrome ${browser.version()} at ${origin}`);
  for (const mobile of [false, true]) await verify(browser, mobile);
  if (process.argv.includes('--sources')) {
    const context = await browser.newContext();
    try {
      const response = await context.request.get(source, { timeout: 20000 });
      assert.equal(response.status(), 200);
      assert.equal(createHash('sha256').update(await response.body()).digest('hex'), sourceSha256);
      console.log('The official Council PDF returned HTTP 200 and matched the audited edition.');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser?.close();
  if (server) await new Promise((done, reject) => server.httpServer.close(error => error ? reject(error) : done()));
}
