// Verify the local production build or the Firebase release on both layouts.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const live = process.argv.includes('--live');
const origin = live ? 'https://asknownyc.web.app' : 'http://127.0.0.1:4297';
const server = live ? undefined : await preview({ preview: { host: '127.0.0.1', port: 4297, strictPort: true } });
const buildFiles = new Set(readdirSync('dist', { recursive: true }).map(file => '/' + file));
const bundle = readFileSync('dist/index.html', 'utf8').match(/src="([^"]+\.js)"/)[1];
const asset = JSON.parse(readFileSync('src/council-bills/asset.json', 'utf8'));
const provenance = JSON.parse(readFileSync('public/council-bills/PROVENANCE.json', 'utf8'));
const snapshot = '/council-bills/' + asset.file;
const fragment = '#question-council-bill-v1=';
const broadband = 'Did the NYC broadband plan bill pass, and when did it become law?';
const stalled = 'What happened to Int. 0481-2024?';
const tracker = 'City Council bill tracker';
const privateMarker = /private-bill-9191|360(?:\+|%20| )adams|broadband plan bill pass|what happened to int/i;
const gateway = id => 'https://legistar.council.nyc.gov/gateway.aspx?M=L&ID=' + id;
const councilVote = 'https://legistar.council.nyc.gov/MeetingDetail.aspx?ID=1345815&GUID=8D120366-0E77-411F-9C1C-2644C1982FBD';
const committee = 'https://legistar.council.nyc.gov/MeetingDetail.aspx?ID=1291009&GUID=103599E6-9841-42F9-80DA-175CE33DC67A';
const enactedText = 'https://legistar.council.nyc.gov/View.ashx?M=F&ID=15015870&GUID=B7EC291A-03A4-4F62-85FB-176D69451FDE';

async function verify(browser, mobile) {
  const sessions = [];
  const broken = [];
  const change = mobile ? 'tap' : 'click';

  async function fresh() {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
      isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce',
    });
    sessions.push(context);
    const requests = [];
    let allowLegalAssets = false;
    await context.addInitScript(touch => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
      Object.defineProperty(navigator, 'share', { value: touch ? async value => { window.testShare = value; } : undefined });
      Object.defineProperty(navigator, 'canShare', { value: () => true });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => { window.testShare = value; } } });
    }, mobile);
    await context.route('**/*', async route => {
      const request = route.request();
      try {
        const url = new URL(request.url());
        assert.equal(request.method(), 'GET');
        assert.equal(request.postData(), null);
        assert.equal(url.origin, origin);
        assert.equal(url.search + url.hash, '');
        const headers = await request.allHeaders();
        assert.doesNotMatch(decodeURIComponent(request.url()) + JSON.stringify(headers), privateMarker);
        assert.ok(!headers.cookie && !headers.authorization);
        assert.ok(url.pathname === '/' || buildFiles.has(url.pathname), url.pathname);
        assert.ok(url.pathname === snapshot || /^\/(?:$|favicon\.ico|assets\/[\w.-]+)$/.test(url.pathname)
          || allowLegalAssets && /^\/data\/[\w.-]+$/.test(url.pathname), url.pathname);
        requests.push(url.pathname);
        await route.continue();
      } catch (error) {
        broken.push(error.message);
        await route.abort();
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(live ? 16000 : 9000);
    page.on('pageerror', error => broken.push(error.message));
    page.on('websocket', () => broken.push('Unexpected socket'));
    const field = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: tracker, exact: true });
    const submit = page.locator('form.query button[type=submit]');
    const lookup = async question => {
      await field.fill(question);
      assert.equal((await submit.innerText()).trim(), 'Find bill history');
      await submit[change]();
      await reply.locator('footer').waitFor();
    };
    const reset = async () => {
      await reply.getByRole('button', { name: 'New question', exact: true })[change]();
      await reply.waitFor({ state: 'hidden' });
    };
    const share = async id => {
      await reply.getByRole('button', { name: 'Share', exact: true })[change]();
      await page.waitForFunction(() => window.testShare);
      const captured = await page.evaluate(() => window.testShare);
      const url = origin + '/' + fragment + id;
      assert.deepEqual(captured, mobile ? { title: 'AskNowNYC result', url } : url);
      return url;
    };
    return { context, page, field, reply, requests, lookup, share, reset, enableLegalAssets: () => { allowLegalAssets = true; } };
  }

  async function cite(reply, label, url) {
    const source = reply.getByRole('link', { name: label, exact: true }).first();
    assert.equal(await source.getAttribute('href'), url);
    assert.equal(await source.getAttribute('target'), '_blank');
    assert.equal(await source.getAttribute('rel'), 'noreferrer');
  }

  async function confirmBroadband(reply) {
    await reply.getByText('Enacted as Local Law 153 of 2025', { exact: true }).waitFor();
    assert.equal(await reply.locator('[data-matter-id]').getAttribute('data-matter-id'), '72178');
    assert.equal(await reply.locator('.tracker-timeline li').count(), 12);
    assert.match(await reply.locator('.answer-card').innerText(), /Council approval on October 9, 2025[\s\S]*Enacted on November 8, 2025/);
    await cite(reply, 'Official bill text and history', gateway(72178));
    await cite(reply, 'Council meeting and vote', councilVote);
    await cite(reply, 'Published Local Law 153', enactedText);
    assert.match(await reply.locator('footer').innerText(), /2024–2026.*December 24, 2026/);
  }

  try {
    const sender = await fresh();
    await sender.page.goto(origin);
    assert.equal(await sender.page.locator('script[type="module"][src]').getAttribute('src'), bundle);
    assert.equal(sender.requests.filter(p => p === snapshot).length, 0);
    const snapshotResponse = sender.page.waitForResponse(response => response.url() === origin + snapshot);
    await sender.lookup(broadband);
    await confirmBroadband(sender.reply);
    const response = await snapshotResponse;
    assert.equal(response.status(), 200);
    const bytes = await response.body();
    if (live) {
      assert.match(response.headers()['cache-control'], /\bimmutable\b/);
      assert.equal(response.headers()['content-type']?.split(';')[0], 'application/gzip');
    }
    if (bytes[0] === 31 && bytes[1] === 139) {
      assert.equal(bytes.length, provenance.bytes);
      assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0, 16), asset.file.slice(6, 22));
    } else {
      assert.equal(bytes.length, provenance.decodedBytes);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.decodedSha256);
    }
    const shareBroadband = await sender.share(72178);
    assert.equal(sender.page.url(), origin + '/');
    await sender.reset();
    await sender.lookup(stalled);
    const stalledCard = sender.reply.locator('.answer-card');
    assert.match(await stalledCard.innerText(), /Laid over in committee on April 29, 2025\. Filed on December 31, 2025\. This record shows no Council passage/);
    assert.doesNotMatch(await stalledCard.innerText(), /Enacted as|Council approval on/);
    assert.equal(await sender.reply.locator('.tracker-timeline li').count(), 5);
    await cite(sender.reply, 'Official bill text and history', gateway(73049));
    await cite(sender.reply, 'Official meeting record', committee);
    await cite(sender.reply, 'Official filing history', gateway(73049));
    const shareStalled = await sender.share(73049);
    await sender.reset();
    await sender.lookup('Int. 481');
    await sender.reply.getByText('Which year’s bill? Choose a file number below.').waitFor();
    assert.equal(await sender.reply.getByRole('button', { name: 'Share', exact: true }).count(), 0);
    await sender.reply.getByRole('button', { name: /Int 0481-2024/ })[change]();
    assert.match(await sender.reply.locator('[data-matter-id]').getAttribute('data-matter-id'), /^73049$/);
    await sender.reset();
    for (const borough of ['Manhattan', 'Brooklyn', 'Queens', 'the Bronx', 'Staten Island']) {
      await sender.lookup(`I’m in ${borough}. Did Int. 1122-2024 pass the Council?`);
      assert.equal(await sender.reply.locator('[data-matter-id]').getAttribute('data-matter-id'), '72178');
      await sender.reset();
    }
    assert.equal(sender.requests.filter(p => p === snapshot).length, 1, 'The same on-device snapshot serves every query');
    assert.equal(sender.requests.some(p => p.includes('/addresses/')), false);

    const recipient = await fresh();
    await recipient.page.goto(shareBroadband);
    await confirmBroadband(recipient.reply);
    assert.equal(await recipient.field.inputValue(), 'Show this shared Council bill.');
    const cached = await recipient.page.evaluate(async () => {
      const cache = await caches.open('asknownyc-snapshots-v1');
      return (await cache.keys()).map(request => new URL(request.url).pathname);
    });
    assert.deepEqual(cached, [snapshot]);
    const onlineRequests = recipient.requests.length;
    await recipient.context.setOffline(true);
    await recipient.page.waitForFunction(() => !navigator.onLine);
    await recipient.page.evaluate(url => { location.href = url; }, shareStalled);
    await recipient.reply.locator('[data-matter-id="73049"]').waitFor();
    await recipient.page.evaluate(url => { location.href = url; }, shareBroadband);
    await confirmBroadband(recipient.reply);
    assert.equal(await recipient.field.inputValue(), 'Show this shared Council bill.');
    await recipient.page.evaluate(hash => { location.hash = hash; }, fragment + '999999999');
    await recipient.reply.getByText('This exact bill is unavailable in this snapshot.', { exact: true }).waitFor();
    assert.equal(await recipient.reply.getByRole('button', { name: 'Share', exact: true }).count(), 0);
    await recipient.page.evaluate(hash => { location.hash = hash; }, fragment + '72178&question=private-bill-9191');
    await recipient.page.getByText(/This result link is invalid/).waitFor();
    assert.equal(recipient.requests.length, onlineRequests);

    await recipient.context.setOffline(false);
    await recipient.page.waitForFunction(() => navigator.onLine);
    await recipient.page.evaluate(url => { location.href = url; }, shareBroadband);
    await confirmBroadband(recipient.reply);
    recipient.enableLegalAssets();
    await recipient.reply.getByRole('button', { name: 'Read Administrative Code § 23-314' })[change]();
    await recipient.page.getByText(/§ 23-314/).last().waitFor();
    assert.equal(await recipient.field.inputValue(), 'NYC Administrative Code § 23-314');
    assert.equal(new URL(recipient.page.url()).hash, '');
    await recipient.page.locator('.source-card').first().waitFor();
    assert.ok(await recipient.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.deepEqual(broken, []);
    console.log(mobile ? 'Mobile' : 'Desktop', 'passed both cited timelines, five boroughs, ambiguous year, exact ID shares, offline replay with zero requests, and the law handoff.');
    console.log('Snapshot response', bytes.length, 'bytes;', sender.requests.length, 'fixed public GETs for the sender flow.');
  } finally {
    await Promise.all(sessions.map(context => context.close()));
  }
}

async function verifyOfficialLinks(browser) {
  // Check the citation destinations in a clean context without a user draft or referrer.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const official = new URL(councilVote).origin;
  try {
    await context.route('**/*', route => route.request().isNavigationRequest()
      && new URL(route.request().url()).origin === official ? route.continue() : route.abort());
    const page = await context.newPage();
    for (const [href, expected] of [
      [gateway(72178), /Int 1122-2024/],
      [gateway(73049), /Int 0481-2024/],
      [councilVote, /Int 1122-2024/],
      [committee, /Int 0481-2024/],
    ]) {
      const response = await page.goto(href, { waitUntil: 'domcontentloaded' });
      assert.equal(response?.status(), 200, href);
      assert.equal(new URL(page.url()).origin, official);
      assert.match(await page.locator('body').innerText(), expected);
    }
    const published = await context.request.get(enactedText, { headers: { Range: 'bytes=0-1023' } });
    assert.ok([200, 206].includes(published.status()), 'Official enacted text responded');
    assert.match(published.headers()['content-type'], /application\/pdf/);
    assert.equal((await published.body()).subarray(0, 5).toString('ascii'), '%PDF-');
    console.log('Official citations opened: both bill histories, Council meeting, committee meeting, and enacted PDF.');
  } finally {
    await context.close();
  }
}

try {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME || undefined });
  try {
    console.log('Headless Chrome', browser.version(), origin, bundle);
    for (const mobile of [false, true]) await verify(browser, mobile);
    if (process.argv.includes('--sources')) await verifyOfficialLinks(browser);
  } finally {
    await browser.close();
  }
} finally {
  server?.httpServer.close();
}
