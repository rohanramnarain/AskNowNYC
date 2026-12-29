import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const live = process.argv.includes('--live');
const origin = live ? 'https://asknownyc.web.app' : 'http://127.0.0.1:4299';
const server = live ? undefined : await preview({ preview: { host: '127.0.0.1', port: 4299, strictPort: true } });
const awards = JSON.parse(readFileSync('src/city-awards/asset.json', 'utf8'));
const bids = JSON.parse(readFileSync('src/city-contracts/asset.json', 'utf8'));
const awardAsset = `/city-awards/${awards.file}`;
const bidAsset = `/city-contracts/${bids.file}`;
const release = `${awards.date.replaceAll('-', '')}.${awards.decodedSha256.slice(0, 12)}`;
const fragment = `#question-city-awards-v1=${release}:`;
const source = id => 'https://a856-cityrecord.nyc.gov/RequestDetail/' + id;
const passport = 'https://passport.cityofnewyork.us/page.aspx/en/bpm/process_manage_extranet/39202';
const boroughs = [
  ['Bronx', 'sewer reconstruction', '20260114011', '$5,096,110'],
  ['Brooklyn', 'Umma Park', '20260309005', '$1,707,401'],
  ['Manhattan', 'Carl Schurz Park', '20260206021', '$408,750'],
  ['Queens', 'park tree planting', '20260402009', '$3,430,000'],
  ['Staten Island', 'Freshkills South Park', '20260513007', '$19,428,098'],
];
const snowAwards = [
  ['20251230006', 'Riccelli Enterprises', '$2,361,876'],
  ['20260106008', 'Tri-State Site Materials', '$2,882,082'],
  ['20260106009', 'Bestway Carting', '$614,801'],
  ['20260108007', 'Jet Hauling', '$496,345'],
  ['20260108008', 'Dragonetti Brothers Landscaping', '$2,988,286'],
  ['20260121012', 'Perciballi Container Services', '$2,005,531'],
];
const original = '20260513005';
const cancelled = '20260522025';
const intent = '20260211018';
const renewal = '20260716018';
const citations = new Map([
  ...[...boroughs.map(([, , id, amount]) => [id, amount]), ...snowAwards.map(([id, , amount]) => [id, amount]),
    ['20250926032', '84625B0151'], ['20261201015', '84627B0037'], [intent, '06923P0015001R001'], [renewal, '$8,894,861'],
    ['20260302007', '$4,952,058'], ['20260101001', '$3,000,000'], [original, '$61,491.52'], [cancelled, 'CANCELLED'],
    ['20260128008', '81626Y0784'], ['20260511017', 'Alley Pond Environmental Center'], ['20250610025', '82725B0006'],
  ].map(([id, value]) => [source(id), value]), [passport, 'Queens Street Tree Planting'],
]);
const privateValues = /privatelookup|360[^a-z]*adams|84627b0037|84625b0151|qg-724m|20260402009|20250926032|20261201015|06923p0015001r001|82725b0006|umma park|freshkills south park/i;

async function session(browser, mobile) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  const requests = [];
  const outbound = [];
  const failures = [];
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
      const headers = await request.allHeaders();
      assert.equal(request.method(), 'GET');
      assert.equal(request.postData(), null);
      assert.equal(url.search + url.hash, '');
      assert.doesNotMatch(JSON.stringify(headers), privateValues);
      if (citations.has(url.href)) {
        assert.ok(request.isNavigationRequest());
        assert.equal(headers.referer, undefined);
        outbound.push(url.href);
        return await route.fulfill({ contentType: 'text/html', body: '<title>Official citation destination</title>' });
      }
      assert.equal(url.origin, origin);
      assert.doesNotMatch(decodeURIComponent(request.url()), privateValues);
      assert.ok([awardAsset, bidAsset].includes(url.pathname) || /^\/(?:$|favicon\.ico|assets\/[\w.-]+)$/.test(url.pathname), url.pathname);
      requests.push(url.pathname);
      await route.continue();
    } catch (error) {
      failures.push(error.message);
      await route.abort();
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => failures.push(error.message));
  page.on('websocket', () => failures.push('Unexpected websocket'));
  const field = page.getByRole('textbox', { name: 'Your question' });
  const awardsReply = page.getByRole('region', { name: 'City contract awards', exact: true });
  const bidsReply = page.getByRole('region', { name: 'City contract opportunities', exact: true });
  const press = mobile ? 'tap' : 'click';
  const button = (area, label) => area.getByRole('button', { name: label, exact: true });
  return { context, page, field, awardsReply, bidsReply, requests, outbound, failures, press,
    async askBid(question, id) {
      await field.fill(question);
      await button(page, 'Find City bids')[press]();
      await bidsReply.locator(`[data-notice-id="${id}"]`).waitFor();
    },
    async reset() {
      await button(awardsReply, 'New question')[press]();
      await awardsReply.waitFor({ state: 'hidden' });
    },
    async askAward(question) {
      await field.fill(question);
      await button(page, 'Check City awards')[press]();
      await awardsReply.locator('footer').waitFor();
    },
    async share(target) {
      await page.evaluate(() => { delete window.capturedShare; });
      await button(awardsReply, 'Share')[press]();
      await page.waitForFunction(() => window.capturedShare);
      const url = `${origin}/${fragment}${target}`;
      assert.deepEqual(await page.evaluate(() => window.capturedShare), mobile ? { title: 'AskNowNYC result', url } : url);
      return url;
    },
    async citation(name, url) {
      const link = awardsReply.getByRole('link', { name, exact: true });
      assert.equal(await link.getAttribute('href'), url);
      assert.equal(await link.getAttribute('target'), '_blank');
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      const [popup] = await Promise.all([page.waitForEvent('popup'), link[press]()]);
      await popup.waitForLoadState('domcontentloaded');
      assert.equal(popup.url(), url);
      await popup.close();
    },
  };
}

async function verifyCoverage(sender) {
  const { awardsReply, press } = sender;
  const shares = [];
  for (const [borough, topic, id, amount] of boroughs) {
    await sender.askAward(`Show City contract awards for ${topic} in ${borough}.`);
    const card = awardsReply.locator(`[data-award-notice="${id}"]`);
    await card.waitFor();
    const result = await card.innerText();
    assert.ok(result.includes(borough) && result.includes(amount), result);
    await sender.citation('Official City Record award notice', source(id));
    shares.push(await sender.share(`notice:${id}`));
    await sender.reset();
  }
  await sender.askAward('Show City contract awards for Umma Park in Queens.');
  await awardsReply.getByText(/^No matching notice in this snapshot/).waitFor();
  assert.equal(await awardsReply.getByRole('button', { name: 'Share', exact: true }).count(), 0);
  await sender.reset();

  await sender.askAward('Show City contract awards for emerald ash borer tree removal in Brooklyn and Staten Island.');
  const spanning = awardsReply.locator('[data-award-notice="20260302007"]');
  await spanning.waitFor();
  assert.match(await spanning.innerText(), /\$4,952,058[\s\S]*Brooklyn and Staten Island/);
  await sender.citation('Official City Record award notice', source('20260302007'));
  await sender.reset();

  await sender.askAward('Show City Record award notice 20260101001.');
  const citywide = awardsReply.locator('[data-award-notice="20260101001"]');
  await citywide.waitFor();
  assert.match(await citywide.innerText(), /\$3,000,000[\s\S]*Citywide/);
  await sender.citation('Official City Record award notice', source('20260101001'));
  await sender.reset();

  await sender.askAward('Show City contract awards for PIN 06923P0015001R001.');
  const choices = awardsReply.getByRole('list', { name: 'Matching award notices' });
  await choices.waitFor();
  assert.equal(await choices.getByRole('listitem').count(), 2);
  assert.match(await choices.innerText(), /Human Resources Administration/);
  assert.match(await choices.innerText(), /Dept\. of Social Svcs\/Human Resources Administration/);
  await choices.getByRole('button', { name: 'FJC Family Law Legal Services', exact: true })[press]();
  const intentCard = awardsReply.locator(`[data-award-notice="${intent}"]`);
  await intentCard.waitFor();
  assert.match(await intentCard.innerText(), /Intent to award[\s\S]*Amount unlisted/);
  await sender.citation('Official City Record intent notice', source(intent));
  shares.push(await sender.share(`notice:${intent}`));
  await sender.reset();
  await sender.askAward('Show City contract awards for PIN 06923P0015001R001.');
  await choices.getByRole('button', { name: 'FY27 Renewal - FJC Family Law Legal Services', exact: true })[press]();
  const renewalCard = awardsReply.locator(`[data-award-notice="${renewal}"]`);
  await renewalCard.waitFor();
  assert.match(await renewalCard.innerText(), /Published award amount · \$8,894,861/);
  await sender.citation('Official City Record award notice', source(renewal));
  shares.push(await sender.share(`notice:${renewal}`));
  await sender.reset();

  await sender.askAward('Who won City bid 82725B0006?');
  const multiple = awardsReply.getByRole('list', { name: 'Matching award notices' });
  await multiple.waitFor();
  assert.equal(await multiple.getByRole('listitem').count(), snowAwards.length);
  await sender.citation('Official City Record solicitation', source('20250610025'));
  for (const [id, vendor, amount] of snowAwards) {
    const listing = multiple.getByRole('listitem').filter({ hasText: vendor });
    assert.ok((await listing.innerText()).includes(amount));
    await sender.citation(`Official City Record award notice ${id}`, source(id));
  }
  shares.push(await sender.share('bid:20250610025'));
  await sender.reset();

  await sender.askAward(`Show City Record award notice ${original}.`);
  assert.match(await awardsReply.locator('.answer-card').innerText(), /Purchase cancelled[\s\S]*\$61,491\.52/);
  await sender.citation('Official City Record award notice', source(original));
  await sender.citation('Official City Record cancellation notice', source(cancelled));
  await sender.reset();
  await sender.askAward(`Show City Record award notice ${cancelled}.`);
  const cancellationCard = awardsReply.locator(`[data-award-notice="${cancelled}"]`);
  assert.match(await cancellationCard.innerText(), /Purchase cancelled/);
  shares.push(await sender.share(`notice:${cancelled}`));
  await sender.reset();
  await sender.askAward('Show City Record award notice 20260128008.');
  assert.match(await awardsReply.locator('.answer-card').innerText(), /Corrected intent to award[\s\S]*Amount unlisted/);
  await sender.citation('Official City Record intent notice', source('20260128008'));
  await sender.reset();
  await sender.askAward('Show City Record award notice 20260511017.');
  assert.match(await awardsReply.locator('.answer-card').innerText(), /Published award amount · \$0[\s\S]*Work area unverified/);
  await sender.citation('Official City Record award notice', source('20260511017'));
  await sender.reset();
  return shares;
}

async function verify(browser, mobile) {
  const sender = await session(browser, mobile);
  const { awardsReply, bidsReply, page, field, press } = sender;
  const oldAward = awardsReply.locator('[data-award-notice="20260402009"]');
  const awardText = /Dragonetti Brothers Landscaping Nursery & Florist[\s\S]*\$3,430,000/;
  const missingText = 'No matching award notice in this snapshot.';
  let receiver;
  try {
    await page.goto(origin);
    assert.equal(sender.requests.includes(awardAsset), false);
    await sender.askBid('When were bids due for City bid 84625B0151?', '20250926032');
    assert.equal(sender.requests.includes(awardAsset), false);
    const download = page.waitForResponse(origin + awardAsset);
    await bidsReply.getByRole('button', { name: 'See published awards', exact: true })[press]();
    await oldAward.waitFor();
    assert.match(await oldAward.innerText(), awardText);
    const response = await download;
    assert.equal(response.status(), 200);
    const bytes = await response.body();
    const packed = bytes[0] === 31 && bytes[1] === 139;
    const expectedDigest = packed ? createHash('sha256').update(readFileSync('public' + awardAsset)).digest('hex') : awards.decodedSha256;
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedDigest);
    if (response.headers()['content-length']) assert.equal(Number(response.headers()['content-length']), awards.gzipBytes);
    if (live) assert.match(response.headers()['cache-control'], /\bimmutable\b/);
    await sender.citation('Official City Record award notice', source('20260402009'));
    await sender.citation('Official City Record solicitation', source('20250926032'));
    const awardShare = await sender.share('notice:20260402009');
    await awardsReply.getByRole('button', { name: 'Open original bid', exact: true })[press]();
    await bidsReply.locator('[data-notice-id="20250926032"]').waitFor();
    await bidsReply.getByRole('button', { name: 'New question', exact: true })[press]();

    await field.fill('Who won the QG-724M Queens park tree-planting bid?');
    const suggestion = page.getByRole('listbox', { name: 'Matching City Record awards' }).getByRole('option', { name: /QG-724M.*Award/ });
    await suggestion.waitFor();
    if (mobile) await suggestion.tap();
    else {
      await field.press('ArrowDown');
      await field.press('Enter');
    }
    assert.equal(await field.inputValue(), 'Show City Record award notice 20260402009.');
    await page.getByRole('button', { name: 'Check City awards', exact: true })[press]();
    await oldAward.waitFor();
    assert.match(await oldAward.innerText(), awardText);
    await sender.reset();

    await sender.askBid('When are bids due for Queens tree planting bid 84627B0037? I’m at 360 Adams St. privatelookup', '20261201015');
    await bidsReply.getByRole('button', { name: 'See published awards', exact: true })[press]();
    await awardsReply.getByText(missingText, { exact: true }).waitFor();
    assert.match(await awardsReply.locator('.answer-card').innerText(), /84627B0037[\s\S]*QG-326M/);
    assert.doesNotMatch(await awardsReply.locator('.answer-card').innerText(), /QG-724M|Dragonetti|\$3,430,000/);
    assert.match(await awardsReply.locator('footer').innerText(), /through December 28, 2026/);
    await sender.citation('Official City Record solicitation', source('20261201015'));
    await sender.citation('PASSPort listing', passport);
    const bidShare = await sender.share('bid:20261201015');
    await sender.reset();
    await field.fill('Has Queens tree planting bid 84627B0037 been awarded?');
    await page.getByRole('button', { name: 'Check City awards', exact: true })[press]();
    await awardsReply.getByText(missingText, { exact: true }).waitFor();
    assert.deepEqual(sender.outbound, [source('20260402009'), source('20250926032'), source('20261201015'), passport]);
    const coverageShares = await verifyCoverage(sender);
    assert.deepEqual(new Set(sender.outbound), new Set(citations.keys()));
    for (const path of [bidAsset, awardAsset]) assert.equal(sender.requests.filter(request => request === path).length, 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    receiver = await session(browser, mobile);
    await receiver.page.goto(awardShare);
    await receiver.awardsReply.locator('[data-award-notice="20260402009"]').waitFor();
    assert.equal(await receiver.field.inputValue(), 'Show this shared City Record award result.');
    const cached = await receiver.page.evaluate(async () => (await (await caches.open('asknownyc-snapshots-v1')).keys())
      .map(request => new URL(request.url).pathname));
    assert.deepEqual(cached.sort(), [awardAsset, bidAsset].sort());
    const beforeOffline = receiver.requests.length;
    await receiver.context.setOffline(true);
    const replays = [bidShare, ...coverageShares, awardShare];
    for (const link of replays) {
      const [, kind, id] = new URL(link).hash.split(':');
      const exact = kind === 'notice' ? receiver.awardsReply.locator(`[data-award-notice="${id}"]`)
        : id === '20250610025' ? receiver.awardsReply.getByRole('list', { name: 'Matching award notices' })
          : receiver.awardsReply.getByText(missingText, { exact: true });
      await receiver.page.evaluate(url => { location.href = url; }, link);
      await exact.waitFor();
    }
    await receiver.page.evaluate(hash => { location.hash = hash; }, fragment + 'notice:20260402009&question=privatelookup');
    await receiver.page.getByText(/This result link is invalid/).waitFor();
    assert.equal(receiver.requests.length, beforeOffline);
    assert.deepEqual([...sender.failures, ...receiver.failures], []);
    console.log(`${mobile ? 'Mobile 390 × 844' : 'Desktop 1440 × 960'} passed five boroughs, both Queens bids, shared PIN choices, six separate snow awards, and notice status checks.`);
    console.log(`${sender.outbound.length} citation navigations without referrers and ${new Set(replays).size} exact shares with zero offline requests.`);
    console.log(`${sender.requests.length} fixed app GETs, one ${awards.gzipBytes} B award download, and one bid download.`);
  } finally {
    await sender.context.close();
    await receiver?.context.close();
  }
}

async function verifyOfficialLinks(browser) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await context.route('**/*', route => route.request().isNavigationRequest() && citations.has(route.request().url())
      ? route.continue() : route.abort());
    const page = await context.newPage();
    for (const [url, expected] of citations) {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
      assert.equal(response?.status(), 200, url);
      assert.ok((await page.locator('body').innerText()).toLowerCase().includes(expected.toLowerCase()), `${url} missing ${expected}`);
    }
    console.log(`${citations.size} official City Record and PASSPort citations returned HTTP 200 and matched their source text.`);
  } finally {
    await context.close();
  }
}

let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME });
  console.log(`Headless Chrome ${browser.version()} at ${origin}`);
  for (const mobile of [false, true]) await verify(browser, mobile);
  if (process.argv.includes('--sources')) await verifyOfficialLinks(browser);
} finally {
  await browser?.close();
  if (server) await new Promise((resolveClose, reject) => server.httpServer.close(error => error ? reject(error) : resolveClose()));
}
