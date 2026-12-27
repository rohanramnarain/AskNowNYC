// B36 smoke test. One cold citywide file per layout. Observe requests without
// Playwright routing so Chrome's HTTP cache and the app cache both work.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { addressCases, selectAddress } from './address-examples.mjs';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4173').origin;
assert.ok(origin === 'https://asknownyc.web.app' || /^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
const read = file => readFileSync('dist/' + file, 'utf8');
const bundle = read('index.html').match(/src="([^"]+\.js)"/)[1];
const manifest = JSON.parse(read('addresses/manifest.json'));
const pack = '/addresses/' + manifest.asset;
assert.ok(manifest.schema === 2 && manifest.bytes < 3_000_000 && manifest.count === 967870);
const publicPaths = new Set(['/', '/favicon.ico', '/addresses/manifest.json', pack,
  ...readdirSync('dist/assets').map(name => '/assets/' + name)]);
// The DSNY collection map uses the same citywide boundary file for every address.
const pickupPaths = new Set(['/boundaries/districts.json',
  ...readdirSync('dist/trash-pickup').map(name => '/trash-pickup/' + name)]);
const sensitive = /where can i sit|trash and recycling pickup|101 post|851 grand|360 adams|89-?27 118|219-?55 67|10 richmond|8122 3 ave|\b(?:10034|10451|11201|11418|11364|10301|11209)\b|\b(?:40|73|74)\.\d{4,}/i;

async function verify(browser, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 };
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile,
    reducedMotion: 'reduce', serviceWorkers: 'block' });
  const events = [], checks = [], errors = [];
  let pickup = false;
  context.on('request', request => {
    const url = new URL(request.url());
    events.push(url.pathname);
    if (!publicPaths.has(url.pathname) && !(pickup && pickupPaths.has(url.pathname))) errors.push('Unexpected path');
    checks.push(request.allHeaders().then(headers => {
      if (request.method() !== 'GET' || request.postDataBuffer() !== null || url.origin !== origin ||
          url.search || url.hash || headers.range ||
          sensitive.test(decodeURIComponent(url.href + JSON.stringify(headers)).replaceAll('+', ' '))) {
        errors.push('Unexpected or private request');
      }
    }).catch(() => errors.push('Header check failed')));
  });
  context.on('requestfailed', () => errors.push('Failed request'));
  context.on('response', response => {
    if (![200, 304].includes(response.status())) errors.push('Unexpected HTTP status ' + response.status());
  });
  async function open() {
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', error => errors.push(error.name));
    page.on('websocket', () => errors.push('Unexpected socket'));
    await page.goto(origin);
    assert.equal(await page.locator('script[type=module][src]').getAttribute('src'), bundle);
    return page;
  }
  const count = () => events.filter(path => path === pack).length;
  const replay = async page => {
    for (const [, , prompt, label] of addressCases) await selectAddress(page, prompt, label);
    assert.equal(page.url(), origin + '/');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(count(), 1);
  };
  try {
    const cold = await open();
    assert.equal(events.filter(path => path.startsWith('/addresses/')).length, 0);
    await replay(cold);
    const worker = cold.workers().find(w => w.url().includes('/address.worker-'));
    assert.ok(worker);
    const timing = await worker.evaluate(path => performance.getEntriesByName(location.origin + path)
      .map(e => ({ encoded: e.encodedBodySize, decoded: e.decodedBodySize, transfer: e.transferSize })), pack);
    assert.equal(timing.length, 1);
    assert.ok(timing[0].encoded > 0 && timing[0].decoded === manifest.bytes);
    const file = await cold.evaluate(async path => {
      const res = await caches.match(path);
      const bytes = await res.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return { bytes: bytes.byteLength, sha256: Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join(''),
        cache: res.headers.get('cache-control'), type: res.headers.get('content-type') };
    }, pack);
    assert.equal(file.sha256, manifest.sha256);
    assert.equal(file.bytes, manifest.bytes);
    if (origin.startsWith('https:')) {
      assert.match(file.cache, /immutable/);
      assert.match(file.type, /application\/gzip/);
    }
    await cold.close();

    // A new page starts a new worker. The app must reuse the disk snapshot.
    const warm = await open();
    await replay(warm);
    const onlineCount = events.length;
    await context.setOffline(true);
    await warm.waitForFunction(() => !navigator.onLine);
    await replay(warm);
    assert.equal(events.length, onlineCount, 'Autocomplete made an offline request');
    await context.setOffline(false);
    await warm.waitForFunction(() => navigator.onLine);
    // Pickup is joined by position within this file. A stale release would lose the route.
    pickup = true;
    const field = warm.getByRole('textbox', { name: 'Your question' });
    await field.fill('When is trash and recycling pickup at 8122 3 Ave, Brooklyn 11209?');
    await warm.locator('form.query button[type=submit]')[mobile ? 'tap' : 'click']();
    await warm.locator('.conversation-reply').getByText('3102D', { exact: true }).waitFor();
    await warm.locator('.district-map-pin').first().waitFor();
    assert.equal(count(), 1);
    const storage = await warm.evaluate(async () => JSON.stringify([localStorage, sessionStorage,
      (await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(key => key.url)))).flat()]));
    assert.ok(!sensitive.test(decodeURIComponent(storage)));
    await Promise.all(checks);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ viewport, chrome: browser.version(), bundle, cold: addressCases.length,
      warm: addressCases.length, offline: addressCases.length, downloads: count(), ...timing[0],
      cache: file.cache, checksum: 'matched', pickup: '3102D', requests: events.length, privateRequests: 0 }));
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME,
  args: ['--disable-background-networking'] });
try {
  for (const mobile of [false, true]) await verify(browser, mobile);
} finally { await browser.close(); }
