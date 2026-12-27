import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const liveOrigin = process.argv[2] ? new URL(process.argv[2]).origin : undefined;
const localAudit = !liveOrigin && process.env.ASKNOWNYC_BUS_MODE !== 'production';
const origin = liveOrigin ?? 'http://127.0.0.1:4295';
const publicPaths = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|bus-performance\/monthly-v1\.json\.gz$)/;
const auditPaths = /^\/(?:boundaries\/districts\.json|bus-performance\/b41-audit-v1\.json)$/;
const privateToken = /bus-check-private|360(?:\+|%20| )Adams/i;
const routes = [
  ['B41', 'Brooklyn', 'Local / Limited', '6.61', '6.74'],
  ['M15 SBS', 'Manhattan', 'Select Bus Service', '7.67', '7.66'],
  ['Bx12 SBS', 'Bronx', 'Select Bus Service', '9.23', '9.02'],
  ['Q44 SBS', 'Queens', 'Select Bus Service', '9.46', '9.50'],
  ['SIM1', 'Staten Island', 'Express', '16.32', '16.66'],
];

async function verify(browser, mobile) {
  const activate = mobile ? 'tap' : 'click';
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block',
  });
  const paths = [];
  const composerPaths = [];
  const violations = [];
  const errors = [];
  let page;
  try {
    await context.addInitScript(useTouchShare => {
      if (useTouchShare) {
        Object.defineProperty(navigator, 'share', { value: async ({ url }) => { window.busShare = url; } });
        Object.defineProperty(navigator, 'canShare', { value: () => true });
      } else {
        Object.defineProperty(navigator, 'share', { value: undefined });
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async url => { window.busShare = url; } } });
      }
    }, mobile);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      try {
        assert.equal(request.method(), 'GET');
        assert.equal(request.postData(), null);
        assert.equal(url.origin, origin);
        assert.equal(url.search, '');
        assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(await request.allHeaders()), privateToken);
        assert.ok(publicPaths.test(url.pathname) || localAudit && auditPaths.test(url.pathname), `Unexpected asset ${url.pathname}`);
      } catch (error) {
        violations.push(error.message);
        return route.abort();
      }
      paths.push(url.pathname);
      if (!request.serviceWorker() && request.frame().page() === page) composerPaths.push(url.pathname);
      return route.continue();
    });
    page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('websocket', socket => violations.push(`Unexpected WebSocket ${socket.url()}`));
    page.setDefaultTimeout(10_000);
    await page.goto(origin);
    const question = page.getByRole('textbox', { name: 'Your question' });
    const submit = page.locator('form.query button[type="submit"]');
    const reply = page.getByRole('region', { name: 'Bus performance', exact: true });
    const ask = async value => {
      await question.fill(value);
      await submit[activate]();
    };
    const reset = async () => reply.getByRole('button', { name: 'New question', exact: true })[activate]();
    async function replayShare(expectedQuestion, expectedAnswer, expectedDetail) {
      await page.evaluate(() => { delete window.busShare; });
      await reply.getByRole('button', { name: 'Share', exact: true })[activate]();
      await page.waitForFunction(() => typeof window.busShare === 'string');
      const link = new URL(await page.evaluate(() => window.busShare));
      assert.equal(link.origin, origin);
      assert.equal(link.pathname, '/');
      assert.equal(link.search, '');
      assert.match(link.hash, /^#question-v1=/);
      assert.doesNotMatch(decodeURIComponent(link.hash), privateToken);
      assert.deepEqual(JSON.parse(decodeURIComponent(link.hash.slice('#question-v1='.length))), {
        area: 'bus-performance', question: expectedQuestion,
      });
      const recipient = await context.newPage();
      recipient.on('pageerror', error => errors.push(error.message));
      recipient.on('websocket', socket => violations.push(`Unexpected WebSocket ${socket.url()}`));
      try {
        assert.equal((await recipient.goto(link.href))?.status(), 200);
        const result = recipient.getByRole('region', { name: 'Bus performance', exact: true });
        await result.getByText(expectedAnswer).waitFor();
        if (expectedDetail) await result.getByText(expectedDetail).waitFor();
      } finally {
        await recipient.close();
      }
    }

    await question.fill('compare bus speeds for M15');
    const suggestion = page.getByRole('option', { name: 'M15+ · Monthly bus speeds', exact: true });
    await suggestion.waitFor();
    if (mobile) await suggestion.tap();
    else {
      await question.press('ArrowDown');
      await question.press('ArrowDown');
      await question.press('Enter');
    }
    assert.match(await question.inputValue(), /on M15\+/);
    await submit[activate]();
    await reply.getByText(/M15 averaged 7\.66 mph/).waitFor();
    await reset();

    await ask('Did the B41 get faster after the Flatbush bus lanes opened?');
    const map = reply.getByRole('img', { name: 'B41 corridor map between 8 Av and Smith St' });
    if (localAudit) {
      await reply.getByText('The median B41 trip was 5m 12s shorter (31.2%).').waitFor();
      assert.match(await reply.innerText(), /16m 39s[\s\S]*569 trips over 15 days[\s\S]*11m 27s[\s\S]*597 trips over 14 days/);
      await map.locator('.local-map-corridor[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await reply.getByRole('link', { name: 'Catalin Lazia’s B41 Busway Explorer' }).getAttribute('href'), 'https://chromatika.net/experiments/B41/');
      const measurement = reply.getByRole('button', { name: '1. 8 Av', exact: true });
      if (mobile) await measurement.tap();
      else await measurement.press('Enter');
      await reply.getByText('Start of the measured stretch · Toward Downtown', { exact: true }).waitFor();
      await reply.getByRole('button', { name: 'Close map details' })[activate]();
      await reply.getByRole('button', { name: 'Other direction' })[activate]();
      await reply.getByText(/Smith St to 8 Av · Away from Downtown/).waitFor();
      assert.match(await reply.innerText(), /480 trips over 15 days[\s\S]*495 trips over 14 days/);
      await ask('Show me evening rush');
      await reply.getByText(/Smith St to 8 Av · Away from Downtown · Weekdays, 4–7 p\.m\./).waitFor();
      assert.match(await reply.innerText(), /528 trips over 15 days[\s\S]*558 trips over 14 days/);
      await replayShare('Compare B41 Flatbush busway trip times, away from downtown, evening rush.',
        /Smith St to 8 Av · Away from Downtown · Weekdays, 4–7 p\.m\./, /528 trips over 15 days/);
    } else {
      await reply.getByText(/For trip times on this stretch, open the B41 Busway Explorer/).waitFor();
      assert.equal(await reply.getByRole('link', { name: 'Open the B41 Busway Explorer' }).getAttribute('href'),
        'https://chromatika.net/experiments/B41/');
      assert.equal(await map.count(), 0);
    }
    await reset();

    for (const [route, borough, service, before, latest] of routes) {
      await ask(`Compare weekday bus speeds for ${route} in November 2025 and November 2026.`);
      const scope = `${service} · ${borough} · Weekdays · All published hours · Both directions`;
      await reply.getByText(scope, { exact: true }).waitFor();
      await reply.getByText(`${before} mph`, { exact: true }).waitFor();
      await reply.getByText(`${latest} mph`, { exact: true }).waitFor();
      const bars = reply.locator('.bus-bar-track > div');
      assert.equal(await bars.count(), 2);
      for (const bar of await bars.all()) assert.ok(await bar.evaluate(node => node.getBoundingClientRect().width) > 0);
      assert.equal(await reply.getByRole('link', { name: /MTA monthly bus speeds/ }).getAttribute('href'),
        'https://data.ny.gov/Transportation/MTA-Bus-Speeds-Beginning-2015/cudb-vcni');
      if (!localAudit) {
        await replayShare(`Show weekday bus speeds for ${route.toUpperCase()} in 2025-11 and 2026-11.`,
          await reply.locator('.bus-headline').innerText(), scope);
      }
      await reset();
    }

    await ask('Show Q44 bus speeds between November 2025 and November 2026.');
    await reply.getByText(/^Local \/ Limited · Queens/).waitFor();
    await reply.getByText(/^Select Bus Service · Queens/).waitFor();
    await reset();

    await ask('Show weekend off-peak bus speeds for M15 SBS in November 2026. bus-check-private');
    const monthlyScope = 'Select Bus Service · Manhattan · Weekends · Off-Peak · Both directions';
    await reply.getByText(monthlyScope, { exact: true }).waitFor();
    const monthlyHeadline = await reply.locator('.bus-headline').innerText();
    await replayShare('Show weekend off-peak bus speeds for M15 SBS in 2026-11.', monthlyHeadline, monthlyScope);
    await reset();

    await ask('What were weekend speeds on the T113 bus in November 2025 and November 2026?');
    await reply.getByText('No published row').waitFor();
    await reset();

    await ask('How fast was the B41 bus on December 3, 2026?');
    await reply.getByText(/can’t verify individual trip times, exact days/).waitFor();
    await reset();
    await ask('How fast was the Q44 bus in December 2026?');
    await reply.getByText(/outside that window/).waitFor();
    await reset();
    await ask('How fast do NYC buses go?');
    await reply.getByText(/Which NYC bus route should I check/).waitFor();
    await ask('SIM1');
    await reply.getByText(/SIM1 averaged 16\.66 mph/).waitFor();
    await reset();

    await ask('When is the next B41 bus near 360 Adams St?');
    const live = page.getByRole('link', { name: 'Open MTA Bus Time' });
    await live.waitFor();
    assert.equal(await live.getAttribute('href'), 'https://bustime.mta.info/');
    assert.equal(await live.getAttribute('rel'), 'noreferrer');

    const cold = await context.newPage();
    assert.equal((await cold.goto(origin))?.status(), 200);
    const warmRequestCount = composerPaths.length;
    // Reuse the loaded monthly and corridor data with the network disabled.
    await context.setOffline(true);
    await ask('Show weekday bus speeds on B41 in November 2026. bus-check-private');
    await reply.getByText(/B41 averaged 6\.74 mph/).waitFor();
    await reply.getByRole('button', { name: 'Weekends' })[activate]();
    await reply.getByText(/Weekends · All published hours/).waitFor();
    await reset();
    if (localAudit) {
      await ask('Did the B41 get faster after the Flatbush bus lanes opened?');
      await reply.getByText('The median B41 trip was 5m 12s shorter (31.2%).').waitFor();
      await map.waitFor();
    }
    assert.deepEqual(composerPaths.slice(warmRequestCount), [], 'The warm tab should make no offline requests');

    // Another tab has the app shell but has never loaded the bus data in this document.
    await cold.getByRole('textbox', { name: 'Your question' }).fill('How fast was the M15 SBS in November 2026?');
    await cold.locator('form.query button[type="submit"]')[activate]();
    await cold.getByRole('alert').filter({ hasText: 'The local bus snapshot couldn’t load.' }).waitFor();
    await context.setOffline(false);
    await cold.getByRole('button', { name: 'Retry bus lookup' })[activate]();
    await cold.getByText(/M15 averaged 7\.66 mph/).waitFor();
    await cold.close();

    const storage = await page.evaluate(async () => ({
      local: Object.keys(localStorage), session: Object.keys(sessionStorage),
      indexedDB: await indexedDB.databases(), caches: await caches.keys(), query: location.search, hash: location.hash,
    }));
    assert.deepEqual(storage, { local: [], session: [], indexedDB: [], caches: [], query: '', hash: '' });
    assert.deepEqual(await context.cookies(), []);
    assert.deepEqual(violations, []);
    assert.deepEqual(errors, []);
    const coverage = localAudit ? 'both B41 directions, map controls, two share replays' : 'B41 explorer handoff, six share replays';
    console.log(`${mobile ? 'Mobile' : 'Desktop'}: five boroughs, three service groups, ${coverage}, autocomplete, missing periods, live handoff, warm offline reuse, and uncached retry passed. ${paths.length} static requests and no question data in requests or browser storage.`);
  } finally {
    await context.close();
  }
}

const server = liveOrigin ? undefined : spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview',
  '--mode', localAudit ? 'bus-audit' : 'production', '--host', '127.0.0.1', '--port', '4295', '--strictPort'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let serverOutput = '';
if (server) for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { serverOutput += chunk; });
let browser;
try {
  for (let attempt = 0; server; attempt++) {
    try { if ((await fetch(origin)).ok) break; } catch {}
    if (server.exitCode !== null || attempt === 50) throw new Error(`Preview server did not start.\n${serverOutput}`);
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ headless: true, ...(process.env.ASKNOWNYC_CHROME ? { executablePath: process.env.ASKNOWNYC_CHROME } : {}) });
  console.log(`Headless Chrome ${browser.version()}`);
  await verify(browser, false);
  await verify(browser, true);
} finally {
  await browser?.close();
  server?.kill();
}
