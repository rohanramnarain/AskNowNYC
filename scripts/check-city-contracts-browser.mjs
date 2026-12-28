import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const live = process.argv.includes('--live');
const origin = live ? 'https://asknownyc.web.app' : 'http://127.0.0.1:4298';
const server = live ? undefined : await preview({ preview: { host: '127.0.0.1', port: 4298, strictPort: true } });
const asset = JSON.parse(readFileSync('src/city-contracts/asset.json', 'utf8'));
const bundle = readFileSync('dist/index.html', 'utf8').match(/src="([^"]+\.js)"/)[1];
const snapshot = '/city-contracts/' + asset.file;
const catalogBytes = readFileSync('public' + snapshot);
const fragment = '#question-city-contract-v1=';
const source = id => 'https://a856-cityrecord.nyc.gov/RequestDetail/' + id;
const passport = id => 'https://passport.cityofnewyork.us/page.aspx/en/bpm/process_manage_extranet/' + id;
const deadlineQuestion = 'When are bids due for Queens tree planting bid 84627B0037?';
const boroughCases = [
  ['Manhattan', 'elevator modernization', '20261208017', '80627B0009', /January 11, 2027 at 1:00 p\.m\./],
  ['Bronx', 'street tree planting', '20261201017', '84627B0040', /December 30, 2026 at 10:30 a\.m\./],
  ['Brooklyn', 'street tree planting', '20261201019', '84627B0034', /December 30, 2026 at 10:30 a\.m\./],
  ['Queens', 'tree planting', '20261201015', '84627B0037', /December 29, 2026 at 10:30 a\.m\./],
  ['Staten Island', 'sidewalks', '20260824035', '85027B0013', /September 21, 2026 at 2:00 p\.m\.[\s\S]*September 24, 2026 at 2:00 p\.m\./],
];
const routeFailures = [];

async function session(browser, mobile) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce',
    timezoneId: 'America/Los_Angeles',
  });
  const requests = [];
  await context.addInitScript(touch => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
    Object.defineProperty(navigator, 'share', { value: touch ? async payload => { window.capturedShare = payload; } : undefined });
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async link => { window.capturedShare = link; } } });
  }, mobile);
  await context.route('**/*', async route => {
    const request = route.request();
    try {
      const url = new URL(request.url());
      assert.equal(url.origin, origin);
      assert.equal(request.method(), 'GET');
      assert.equal(request.postData(), null);
      assert.equal(url.search + url.hash, '');
      assert.ok(url.pathname === snapshot || /^\/(?:$|favicon\.ico|assets\/[\w.-]+)$/.test(url.pathname), url.pathname);
      assert.doesNotMatch(JSON.stringify(await request.allHeaders()) + decodeURIComponent(request.url()),
        /private-adams|360[ +]adams|84627B0037|004202700003|20261201015|20260811020|20261124040/i);
      requests.push(url.pathname);
      await route.continue();
    } catch (error) {
      routeFailures.push(error.message);
      await route.abort();
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror', error => routeFailures.push(error.message));
  page.on('websocket', () => routeFailures.push('Unexpected websocket'));
  const field = page.getByRole('textbox', { name: 'Your question' });
  const reply = page.getByRole('region', { name: 'City contract opportunities', exact: true });
  const press = mobile ? 'tap' : 'click';
  const button = label => reply.getByRole('button', { name: label, exact: true });
  return { context, page, field, reply, requests, button, press,
    async ask(question, id) {
      await field.fill(question);
      const submit = page.getByRole('button', { name: 'Find City bids', exact: true });
      await submit[press]();
      await reply.locator('footer').waitFor();
      if (id) await reply.locator(`[data-notice-id="${id}"]`).waitFor();
      return reply.locator('.answer-card').innerText();
    },
    async reset() {
      await button('New question')[press]();
      await reply.waitFor({ state: 'hidden' });
    },
    async share(id) {
      await page.evaluate(() => { delete window.capturedShare; });
      await button('Share')[press]();
      await page.waitForFunction(() => window.capturedShare);
      const url = `${origin}/${fragment}${id}`;
      assert.deepEqual(await page.evaluate(() => window.capturedShare), mobile ? { title: 'AskNowNYC result', url } : url);
      return url;
    },
  };
}

async function citation(reply, name, url) {
  const link = reply.getByRole('link', { name, exact: true });
  assert.equal(await link.getAttribute('href'), url);
  assert.equal(await link.getAttribute('target'), '_blank');
  assert.equal(await link.getAttribute('rel'), 'noreferrer');
}

async function verify(browser, mobile) {
  const sender = await session(browser, mobile);
  let recipient;
  try {
    await sender.page.goto(origin);
    assert.equal(await sender.page.locator('script[type="module"][src]').getAttribute('src'), bundle);
    assert.equal(sender.requests.includes(snapshot), false);
    await sender.page.getByRole('button', { name: 'Find City contract opportunities', exact: true }).waitFor();
    const response = sender.page.waitForResponse(item => item.url() === origin + snapshot);
    const queens = await sender.ask(`${deadlineQuestion} I’m at 360 Adams St, Brooklyn.`, '20261201015');
    assert.match(queens, /Published deadline · December 29, 2026 at 10:30 a\.m\./);
    assert.match(queens, /Bid opening · December 29, 2026 at 11:30 a\.m\./);
    assert.match(await sender.reply.locator('footer').innerText(), /snapshot dated December 28, 2026/i);
    await citation(sender.reply, 'Official City Record notice', source('20261201015'));
    await citation(sender.reply, 'PASSPort listing', passport('39202'));
    const download = await response;
    assert.equal(download.status(), 200);
    const bytes = await download.body();
    const packed = bytes[0] === 31 && bytes[1] === 139;
    const expectedDigest = packed ? createHash('sha256').update(catalogBytes).digest('hex') : asset.decodedSha256;
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedDigest);
    if (download.headers()['content-length']) assert.equal(Number(download.headers()['content-length']), catalogBytes.length);
    if (live) {
      assert.match(download.headers()['cache-control'], /\bimmutable\b/);
      assert.equal(download.headers()['content-type']?.split(';')[0], 'application/gzip');
    }
    const queensShare = await sender.share('20261201015');
    await sender.reset();

    assert.match(await sender.ask('Was City bid 004202700003 extended?', '20260923001'),
      /Extended deadline · October 30, 2026 at 5:00 p\.m\.[\s\S]*Previous published deadline · September 30, 2026 at 5:00 p\.m\./);
    await sender.button('Open the earlier notice')[sender.press]();
    await sender.reply.locator('[data-notice-id="20260811020"]').waitFor();
    assert.match(await sender.reply.locator('.answer-card').innerText(), /Deadline superseded by a later notice/);
    const earlierShare = await sender.share('20260811020');
    await sender.button('Open the revised notice')[sender.press]();
    await sender.reply.locator('[data-notice-id="20260923001"]').waitFor();
    await sender.reset();
    assert.match(await sender.ask('Find City bid 85626B0010.', '20260821028'), /Extended deadline · January 14, 2027 at 10:00 a\.m\./);
    await sender.reset();
    assert.match(await sender.ask('Find City bid 84627B0023.', '20261005024'), /November 6, 2026 at 10:30 a\.m\. · Date passed/);
    await sender.reset();

    assert.match(await sender.ask('Was City bid 85726B0064 cancelled?', '20260710019'), /Bid cancelled[\s\S]*Deadline printed on this notice was September 3/);
    await citation(sender.reply, 'Official City Record notice', source('20260710019'));
    await sender.reset();
    assert.match(await sender.ask('Was City bid 522189 cancelled?', '20261124040'), /Bid cancelled[\s\S]*January 4, 2027 at 11:00 a\.m\./);
    const cancellationShare = await sender.share('20261124040');
    await sender.reset();
    assert.match(await sender.ask('Find open City bids for Breukelen-Sheepshead.'), /couldn’t find a matching notice/);
    assert.equal(await sender.button('Share').count(), 0);
    await sender.reset();
    for (const [borough, topic, id, pin, deadline] of boroughCases) {
      await sender.ask(`Find City bids for ${topic} in ${borough}.`);
      const record = sender.reply.locator(`[data-notice-id="${id}"]`);
      if (!await record.count()) await sender.reply.getByRole('button', { name: new RegExp(pin) })[sender.press]();
      await record.waitFor();
      assert.match(await record.innerText(), deadline, borough);
      assert.match(await record.innerText(), new RegExp(`\\b${borough} · Published`), borough);
      await citation(sender.reply, 'Official City Record notice', source(id));
      if (borough === 'Staten Island') await citation(sender.reply, 'Later PASSPort round', passport('38333'));
      await sender.reset();
    }
    assert.match(await sender.ask('Find City bids for catch basin modernization in Staten Island.', '20261130020'), /Brooklyn and Staten Island/);
    await sender.reset();
    assert.match(await sender.ask('Find City bid 82627B0001.', '20261218015'), /Citywide work/);
    assert.equal(sender.requests.filter(path => path === snapshot).length, 1);
    assert.ok(await sender.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    recipient = await session(browser, mobile);
    await recipient.page.goto(queensShare);
    await recipient.reply.locator('[data-notice-id="20261201015"]').waitFor();
    assert.equal(await recipient.field.inputValue(), 'Show this shared City Record solicitation.');
    const cached = await recipient.page.evaluate(async () => (await (await caches.open('asknownyc-snapshots-v1')).keys())
      .map(request => new URL(request.url).pathname));
    assert.deepEqual(cached, [snapshot]);
    const requestsBefore = recipient.requests.length;
    await recipient.context.setOffline(true);
    for (const [link, id] of [[earlierShare, '20260811020'], [cancellationShare, '20261124040']]) {
      await recipient.page.evaluate(url => { location.href = url; }, link);
      await recipient.reply.locator(`[data-notice-id="${id}"]`).waitFor();
    }
    await recipient.page.evaluate(hash => { location.hash = hash; }, fragment + '99999999999');
    await recipient.reply.getByText('This exact City Record notice is unavailable in this snapshot.').waitFor();
    await recipient.page.evaluate(hash => { location.hash = hash; }, fragment + '20261201015&question=private-adams');
    await recipient.page.getByText(/This result link is invalid/).waitFor();
    assert.equal(recipient.requests.length, requestsBefore);
    assert.deepEqual(routeFailures, []);
    console.log(`${mobile ? 'Mobile 390 × 844' : 'Desktop 1440 × 960'} passed all five boroughs, the citywide and multi-borough fixtures, extensions, cancellations, and exact shares.`);
    console.log(`${sender.requests.length} fixed GETs for the sender flow. ${catalogBytes.length} catalog bytes, one transfer per profile, zero offline requests.`);
  } finally {
    await sender.context.close();
    await recipient?.context.close();
  }
}

async function verifyOfficialLinks(browser) {
  const links = [
    ...boroughCases.map(([, , id, pin]) => [source(id), new RegExp(pin)]),
    [source('20260923001'), /October 30|10\/30\/2026/],
    [source('20260821028'), /85626B0010/],
    [source('20260710019'), /Bid Cancelled/i],
    [source('20261124040'), /Cancelled/i],
    [passport('39202'), /Queens Street Tree Planting/i],
    [passport('38333'), /Prior Notice Sidewalks/i],
  ];
  const allowed = new Set(links.map(([url]) => url));
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await context.route('**/*', async route => {
      const request = route.request();
      if (!request.isNavigationRequest() || !allowed.has(request.url())) return route.abort();
      assert.equal((await request.allHeaders()).referer, undefined);
      await route.continue();
    });
    const page = await context.newPage();
    for (const [href, expected] of links) {
      const response = await page.goto(href, { waitUntil: 'domcontentloaded', timeout: 20000 });
      assert.equal(response?.status(), 200, href);
      assert.match(await page.locator('body').innerText(), expected, href);
    }
    console.log(`${links.length} official City Record and PASSPort citations opened in a clean profile.`);
  } finally {
    await context.close();
  }
}

let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME });
  console.log(`Headless Chrome ${browser.version()} at ${origin}, ${bundle}`);
  for (const mobile of [false, true]) await verify(browser, mobile);
  if (process.argv.includes('--sources')) await verifyOfficialLinks(browser);
} finally {
  await browser?.close();
  await new Promise((resolveClose, reject) => server ? server.httpServer.close(error => error ? reject(error) : resolveClose()) : resolveClose());
}
