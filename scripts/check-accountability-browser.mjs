import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';
import { checkRecordLinks } from './accountability-sharing.mjs';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const asset = JSON.parse(readFileSync('public/accountability/PROVENANCE.json', 'utf8'));
const path = '/accountability/' + asset.file;
const agenda = 'https://www.nyc.gov/assets/operations/downloads/pdf/rabrc/December-18-2026-Agenda.pdf';
const question = 'What reports did NYC propose dropping or publishing less often in December 2026?';
const reversal = 'Did the City Council reject the 911 report waiver?';

async function verify(browser, mobile, origin) {
  const layout = mobile ? 'mobile' : 'desktop';
  const tap = mobile ? 'tap' : 'click';
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block',
  });
  const paths = [];
  const errors = [];
  const marker = /private-probe|360(?:\+|%20| )Adams|reject the 911|publishing less often/i;
  let controls = false;
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    try {
      assert.equal(req.method(), 'GET');
      assert.equal(req.postData(), null);
      assert.equal(url.origin, origin);
      assert.equal(url.search, '');
      assert.doesNotMatch(decodeURIComponent(req.url()) + JSON.stringify(await req.allHeaders()), marker);
      if (url.pathname !== path && !(controls && url.pathname === '/boardstat/monthly-311.json')) {
        assert.match(url.pathname, /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$)/);
      }
      paths.push(url.pathname);
    } catch (err) {
      errors.push(err.message);
      return route.abort();
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('websocket', socket => errors.push('WebSocket ' + socket.url()));
  page.setDefaultTimeout(6000);
  const field = page.getByRole('textbox', { name: 'Your question' });
  const button = page.locator('form.query button[type="submit"]');
  const reply = page.getByRole('region', { name: 'NYC Government Accountability Tracker', exact: true });
  const reset = () => reply.getByRole('button', { name: 'New question', exact: true })[tap]();
  const ask = async value => {
    if (value) await field.fill(value);
    await button[tap]();
    await reply.locator('footer').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
  };
  const source = async (label, expected) => {
    const link = reply.getByRole('link', { name: label, exact: true });
    assert.equal(await link.getAttribute('href'), expected);
    assert.equal(await link.getAttribute('rel'), 'noreferrer');
    assert.equal(await link.getAttribute('target'), '_blank');
  };
  const choose = async (input, expected) => {
    await field.fill('');
    await field.pressSequentially(input, { delay: 30 });
    const first = page.getByRole('option').first();
    await first.waitFor();
    assert.match(await first.innerText(), expected);
    if (mobile) await first.tap();
    else {
      await field.press('ArrowDown');
      assert.equal(await first.getAttribute('aria-selected'), 'true');
      await field.press('Enter');
    }
    await page.getByRole('option').first().waitFor({ state: 'hidden' });
  };
  try {
    await page.goto(origin);
    await choose('RABRC', /What reports did NYC/);
    assert.equal(await field.inputValue(), question);
    assert.match(await button.innerText(), /Check records/);
    await ask();
    assert.match(await reply.innerText(), /dropping 12 reporting requirements and publishing 6 reports less often/);
    assert.match(await reply.innerText(), /Final outcome unverified/);
    await source('City agenda · December 18', agenda + '#page=1');
    await source('Page 2', agenda + '#page=2');
    const groups = reply.locator('.tracker-groups details');
    assert.equal(await groups.count(), 2);
    await reply.getByRole('button', { name: 'Show all 22 agenda items' })[tap]();
    assert.equal(await groups.count(), 4);
    for (const [index, count] of [12, 1, 6, 3].entries()) {
      const group = groups.nth(index);
      await group.locator('summary')[tap]();
      assert.equal(await group.locator('li:visible').count(), count);
    }
    assert.equal(await reply.locator('.tracker-warning').count(), 3);
    await source('Item 3a.viii · p. 1', agenda + '#page=1');
    await source('Item 3b.ix · p. 2', agenda + '#page=2');
    assert.match(await reply.innerText(), /Every 2 years → every 5 years/);
    assert.match(await reply.innerText(), /January 1 → February 1/);
    await reset();
    await choose('911 rep', /City Council reject/);
    assert.equal(await field.inputValue(), reversal);
    await ask();
    assert.match(await reply.innerText(), /rejected the waiver.*911 response-time/);
    assert.match(await reply.innerText(), /December 10, 2021.*4–3/);
    assert.match(await reply.innerText(), /April 14, 2022.*45–5/);
    await source('Administrative Code § 14-149(b)–(c)', 'https://law.beta.nyc/admin-code/sections/14-149');
    await source('Commission tally · p. 4', 'https://www.nyc.gov/assets/operations/downloads/pdf/rabrc/December-10-2021-Waiver-determination.pdf#page=4');
    await source('Council vote · p. 46', 'https://www.nyc.gov/assets/dcas/downloads/pdf/cityrecord/stated-meetings/2022/stated-meeting-2022-04-14.pdf#page=46');
    await source('Resolution 120-A', 'https://legistar.council.nyc.gov/LegislationDetail.aspx?ID=5534936&GUID=CBCC76B4-3647-4669-A7D7-7F270F280CEF');
    if (process.env.ASKNOWNYC_SCREENSHOTS) await reply.screenshot({ path: '.cache/b37-' + layout + '.png' });
    await reset();
    await choose('RABRC lead water', /Lead water service/);
    await ask();
    await source('Item 3a.iv · p. 1', agenda + '#page=1');
    await reset();
    await field.fill('RABRC 911 operat');
    const reports = page.getByRole('listbox', { name: 'Matching commission records' }).getByRole('option');
    await reports.nth(1).waitFor();
    assert.equal(await reports.count(), 2);
    await reports.nth(1)[tap]();
    await ask();
    assert.match(await reply.innerText(), /July 28, 2021/);
    assert.match(await reply.innerText(), /No decision at this step/);
    assert.doesNotMatch(await reply.innerText(), /45–5/);
    await reset();
    await ask('Did the City Council overturn the 911 waiver?');
    assert.match(await reply.innerText(), /45–5/);
    await reset();
    await ask('RABRC § 23-309(b)');
    assert.match(await reply.innerText(), /new or updated 311 request and complaint types/);
    assert.match(await reply.innerText(), /Final outcome unverified/);
    await reset();
    await ask('Which NYPD reporting requirements have been challenged?');
    assert.match(await reply.innerText(), /Which record do you want/);
    await reply.locator('summary').filter({ hasText: 'December 10, 2021' }).first()[tap]();
    assert.match(await reply.innerText(), /Resolution 120-A/);
    await reset();
    const tool = page.getByRole('button', { name: 'Government accountability', exact: true });
    await tool[tap]();
    await ask('December 18, 2026');
    assert.equal(await groups.count(), 4);
    await reset();
    await tool[tap]();
    await ask('§ 14-149(b)');
    assert.match(await reply.innerText(), /45–5/);
    await reset();
    await ask('What did the RABRC vote on in December 2026?');
    assert.equal(await groups.count(), 4);
    assert.match(await reply.innerText(), /Final outcome unverified/);
    assert.doesNotMatch(await reply.innerText(), /approved this|rejected this/);
    await reset();
    await ask('Which RABRC waivers did the Council approve?');
    const filter = reply.getByRole('searchbox');
    await filter.fill('private-probe');
    assert.equal(await groups.count(), 0);
    await filter.fill('Agency Compliance');
    assert.equal(await groups.count(), 1);
    await reply.locator('summary').first()[tap]();
    assert.match(await reply.innerText(), /approved this partial waiver/);
    await source('Scope · p. 14', 'https://www.nyc.gov/assets/operations/downloads/pdf/rabrc/Decemer-13-2024-waiver-determination.pdf#page=14');
    await reset();
    await ask('RABRC private-probe near 360 Adams St');
    assert.match(await reply.innerText(), /couldn’t verify a match/);
    await reset();
    assert.equal(paths.filter(p => p === path).length, 1);
    const storage = await page.evaluate(async () => ({
      local: Object.keys(localStorage), session: Object.keys(sessionStorage), db: await indexedDB.databases(),
      caches: await Promise.all((await caches.keys()).map(async name => {
        const cache = await caches.open(name);
        return Promise.all((await cache.keys()).map(async key => [key.url, (await (await cache.match(key)).arrayBuffer()).byteLength]));
      })),
      url: location.href,
    }));
    const bytes = await page.evaluate(url => performance.getEntriesByName(url)[0].encodedBodySize, origin + path);
    assert.equal(bytes, asset.bytes);
    // A server can return Content-Encoding: gzip, in which case the browser
    // has already decompressed the response when Cache Storage sees it.
    const cachedBytes = storage.caches[0]?.[0]?.[1];
    assert.ok([asset.bytes, asset.decodedBytes].includes(cachedBytes));
    assert.deepEqual(storage, { local: [], session: [], db: [], caches: [[[origin + path, cachedBytes]]], url: origin + '/' });
    assert.deepEqual(await context.cookies(), []);
    await page.reload({ waitUntil: 'networkidle' });
    await field.waitFor();
    const warm = paths.length;
    await context.setOffline(true);
    await ask('Did NYC try to stop reporting 911 response times?');
    assert.match(await reply.innerText(), /45–5/);
    assert.equal(await groups.count(), 2);
    await reset();
    await ask(question);
    assert.match(await reply.innerText(), /12 reporting requirements/);
    await reset();
    assert.deepEqual(paths.slice(warm), []);
    await context.setOffline(false);
    controls = true;
    await field.fill('How many 311 requests were made in Brooklyn CD 4 in October 2026?');
    await button[tap]();
    await page.locator('.boardstat-result').getByText(/5,143/).first().waitFor();
    await page.getByRole('button', { name: 'New question', exact: true }).first()[tap]();
    await field.fill('Which hearings were published in the City Record?');
    await button[tap]();
    await page.getByRole('heading', { name: 'Public hearings', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(layout, 'passed · both autocomplete modes, agenda, reversal, source targets, ambiguity, missed match, 311 and hearings, warm offline after reload, privacy · one download of', asset.bytes, 'bytes');
  } catch (error) {
    console.error(layout, errors, paths, (await page.locator('main').innerText()).slice(0, 1350));
    throw error;
  } finally {
    await context.close();
  }
}

const live = process.argv.includes('--live');
const origin = live ? 'https://asknownyc.web.app' : 'http://127.0.0.1:4297';
const server = live ? undefined : await preview({ preview: { host: '127.0.0.1', port: 4297, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME });
  console.log('Headless Chrome', browser.version());
  for (const mobile of [false, true]) {
    if (!process.argv.includes('--shares-only')) await verify(browser, mobile, origin);
    await checkRecordLinks(browser, mobile, origin, path);
  }
} finally {
  await browser?.close();
  server?.httpServer.close();
}
