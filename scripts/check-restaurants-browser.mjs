import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4239';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const asset = /^\/(?:$|favicon\.ico$|search-performance\/$|(?:assets|data)\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f0-9]{16}\.json\.gz)$|restaurants\/(?:PROVENANCE\.json|grades-[a-f0-9]{16}\.json\.gz)$)/;
const privateInput = /360[ +]Adams|350[ +]5|234[ +]E[ +]149|120-55[ +]Queens|10[ +]Richmond|\b(?:11201|10118|10451|11415|10301)\b|\b(?:73|74|40)\.\d{4,}|Empanada Loca|Caribbean Soul Food|posted A grade|pending grade/i;
const address = '360 Adams St, Brooklyn 11201';
const names = ['Panera Bread', 'Norm’s Pizza', 'Cava', 'Dave’s Hot Chicken', 'Gregory’s Coffee'];
const ids = ['41648183', '50046718', '50088736', '50174079', '50051766'];
const source = id => `https://a816-health.nyc.gov/ABCEatsRestaurants/#!/Search/${id}`;
const boroughs = [
  { address: '350 5 Ave, Manhattan 10118', first: '50051486', name: 'State Grill And Bar' },
  { address: '234 E 149 St, Bronx 10451', first: '50097209', name: 'Kn Bakery' },
  { address: '120-55 Queens Blvd, Queens 11415', first: '41173179', name: 'La Rondine Pizza' },
  { address: '10 Richmond Ter, Staten Island 10301', first: '50131272', name: 'Steiny’s Pub' },
];

async function check(browser, width) {
  const mobile = width < 600;
  const action = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile,
    hasTouch: mobile, serviceWorkers: 'block' });
  const requests = [];
  const errors = [];
  try {
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const allowed = url.origin === origin && !url.search && asset.test(url.pathname) && request.method() === 'GET';
      requests.push({ url, headers: await request.allHeaders(), data: request.postData(), allowed });
      return allowed ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', error => errors.push(error.message));
    assert.ok((await page.goto(origin))?.ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    const submit = page.getByRole('button', { name: 'Find restaurant grades', exact: true });
    const reply = page.getByRole('region', { name: 'Restaurant inspection grades', exact: true });
    const map = reply.locator('.local-results-map');
    const list = reply.getByRole('region', { name: 'Matching restaurants' });
    const rows = list.locator('ol > li');

    const prefix = 'Which restaurants near ';
    const partial = '360 Adams St';
    const tail = ' have a posted A grade?';
    await input.fill(prefix + partial + tail);
    const caret = prefix.length + partial.length;
    await input.evaluate((element, cursor) => element.setSelectionRange(cursor, cursor), caret);
    await input.press('ArrowLeft');
    await input.press('ArrowRight');
    const suggestion = page.getByRole('listbox', { name: 'Matching NYC addresses' }).getByRole('option', { name: '360 Adams St Brooklyn 11201', exact: true });
    await suggestion.waitFor();
    if (mobile) await suggestion.tap();
    else {
      await input.press('ArrowDown');
      await input.press('Enter');
    }
    assert.equal(await input.inputValue(), prefix + address + tail);
    await submit[action]();

    async function checkA() {
      await reply.getByText('5 closest A-grade restaurant matches', { exact: true }).waitFor();
      await reply.getByText(/272 matches within half a mile/).waitFor();
      await map.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      const buttons = rows.locator('button');
      assert.deepEqual(await buttons.evaluateAll(elements => elements.map(element => element.lastChild.textContent)), names);
      const markers = map.locator('.local-marker');
      assert.deepEqual(await markers.evaluateAll(elements => elements.map(element => element.getAttribute('aria-label'))), names.map((name, index) => `${index + 1}. ${name}`));
      assert.equal(new Set(await markers.evaluateAll(elements => elements.map(element => element.getAttribute('style')))).size, 5);
      const links = rows.getByRole('link', { name: /^View official ABCEats record/ });
      assert.deepEqual(await links.evaluateAll(elements => elements.map(element => [element.href, element.rel])), ids.map(id => [source(id), 'noreferrer']));
      for (const row of await rows.all()) assert.match(await row.innerText(), /Grade A · Issued/);
    }

    await checkA();
    const panera = map.getByRole('button', { name: '1. Panera Bread', exact: true });
    if (mobile) await panera.tap();
    else {
      await panera.hover();
      await map.getByRole('tooltip').getByText('Grade A', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await panera.press('Enter');
    }
    await map.getByRole('region', { name: 'Panera Bread', exact: true }).getByText('Grade A', { exact: true }).waitFor();
    assert.equal(await rows.first().getAttribute('data-active'), 'true');

    async function run(question) {
      await reply.getByRole('button', { name: 'New question', exact: true })[action]();
      await input.fill(question);
      await submit[action]();
    }

    async function checkBorough(sample) {
      await run(prefix + sample.address + tail);
      await rows.first().getByRole('button', { name: sample.name, exact: true }).waitFor();
      await map.getByRole('button', { name: `1. ${sample.name}`, exact: true }).waitFor();
      assert.equal(await rows.first().getByRole('link').getAttribute('href'), source(sample.first));
      assert.match(await rows.first().innerText(), /Grade A · Issued/);
    }

    for (const sample of boroughs) await checkBorough(sample);
    await run('Panera Bread in Brooklyn');
    const branches = rows.getByRole('link', { name: /^View official ABCEats record/ });
    await branches.first().waitFor();
    const branchTargets = await branches.evaluateAll(elements => elements.map(element => element.href));
    assert.ok(branchTargets.length > 1);
    assert.equal(new Set(branchTargets).size, branchTargets.length);
    assert.ok(branchTargets.includes(source('41648183')));
    await run('Hasaki');
    await rows.first().getByText('Map location unavailable.', { exact: true }).waitFor();
    assert.equal(await map.count(), 0);
    assert.equal(await rows.first().getByRole('link').getAttribute('href'), source('40379628'));
    await run('No matching example permit qzxvwx');
    await reply.getByText('No restaurant matches in this snapshot', { exact: true }).waitFor();

    await run(`Which restaurants near ${address} have a pending grade?`);
    await rows.first().getByRole('button', { name: 'The Great Room' }).waitFor();
    assert.match(await rows.first().innerText(), /Grade pending/);
    assert.match(await rows.first().innerText(), /Reopening recorded Oct 14, 2026/);
    await run('What is the restaurant inspection grade for Empanada Loca Beer Garden?');
    await rows.first().getByText('Closure recorded', { exact: true }).waitFor();
    assert.match(await rows.first().innerText(), /Closure recorded · Nov 19, 2024/);
    assert.match(await rows.first().innerText(), /Previous grade A · Issued Mar 20, 2023/);
    await map.getByRole('button', { name: '1. Empanada Loca Beer Garden' }).waitFor();
    assert.equal(await map.locator('.district-map-pin').count(), 0);
    await run('Harry’s Caribbean Soul Food');
    await rows.first().getByText('Not yet graded', { exact: true }).waitFor();
    await rows.first().getByText('No inspection date on file.', { exact: true }).waitFor();
    await run('What is the restaurant inspection grade for Hana House / Bokki?');
    await rows.first().getByText('Grade A', { exact: true }).waitFor();
    assert.match(await rows.first().innerText(), /Issued Feb 26, 2024[\s\S]*Latest inspection date · May 28, 2025/);
    await run('Find restaurant inspection grades near me.');
    await reply.getByText('Which NYC street address or restaurant name should I check?', { exact: true }).waitFor();

    await context.setOffline(true);
    const before = requests.length;
    await run(prefix + address + tail);
    await checkA();
    for (const sample of boroughs) await checkBorough(sample);
    await run(prefix + address + tail);
    await checkA();
    assert.equal(requests.length, before);
    await context.setOffline(false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    const performance = await context.newPage();
    assert.ok((await performance.goto(`${origin}/search-performance/`))?.ok());
    await performance.getByRole('heading', { name: 'Retrieval accuracy', exact: true }).waitFor();
    const guide = performance.getByRole('region', { name: 'What you can ask AskNowNYC', exact: true });
    assert.equal(await guide.getByRole('listitem').count(), 9);
    for (const phrase of ['restaurant inspection grades', 'step-free stations', 'building records', 'free Wi-Fi', 'monthly district 311 counts', 'BikeStat', 'Playgrounds']) {
      await guide.getByText(phrase, { exact: false }).first().waitFor();
    }
    assert.ok(await performance.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await performance.close();
    assert.deepEqual(errors, []);
    assert.equal(requests.filter(({ url }) => /^\/restaurants\/grades-/.test(url.pathname)).length, 1);
    for (const request of requests) {
      assert.ok(request.allowed, request.url.href);
      assert.equal(request.data, null);
      assert.doesNotMatch(decodeURIComponent(request.url.href), privateInput);
      assert.doesNotMatch(JSON.stringify(request.headers), privateInput);
    }
    await context.unroute('**/*');
    const official = rows.first().getByRole('link', { name: /^View official ABCEats record/ });
    const publisher = new URL(source(ids[0]));
    const [popup, document] = await Promise.all([
      page.waitForEvent('popup'),
      context.waitForEvent('request', { predicate: request => request.isNavigationRequest() && request.url() === publisher.origin + publisher.pathname }),
      official[action](),
    ]);
    try {
      assert.equal((await document.response())?.status(), 200);
      assert.equal(await document.headerValue('referer'), null);
      assert.equal(document.postData(), null);
      assert.doesNotMatch(JSON.stringify(await document.allHeaders()), privateInput);
      await popup.getByRole('img', { name: 'Grade A', exact: true }).first().waitFor();
      assert.equal(popup.url(), publisher.href);
      assert.equal(await popup.evaluate(() => window.document.referrer), '');
    } finally { await popup.close(); }
    console.log(JSON.stringify({ width, aGradePermits: ids, fiveBoroughs: true, sameNameBranches: branchTargets.length, pendingAndReopened: true,
      closedOverOlderA: true, ungraded: true, sourceStatus: 200, guide: true, requests: requests.length, offlineRequests: 0 }));
  } finally { await context.close(); }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4239', '--strictPort']);
    await new Promise((ready, fail) => {
      const timer = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', output => {
        if (output.toString().includes(local)) {
          clearTimeout(timer);
          ready();
        }
      });
      server.once('exit', code => { clearTimeout(timer); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, headless: !process.env.ASKNOWNYC_HEADED });
  for (const width of [1440, 390]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
