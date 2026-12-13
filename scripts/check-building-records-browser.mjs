import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4210';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const official = id => `https://hpdonline.nyc.gov/hpdonline/building/${id}/violations`;
const fixedAssets = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|building-records\/(?:PROVENANCE\.json|buildings-[a-f\d]{16}\.json\.gz)$)/;
const privateFields = /(?:101[ +]post|2186[ +]cruger|132[ +]herkimer|166-05[ +]highland|10[12][02][ +]bay|111[ +]troutman|26984|60121|311287|663016|713522|713525|[-+]?\d{2}\.\d{4,})/i;
const samples = [
  ['101 Post Ave', 'Manhattan', '10034', 26984, [13, 7, 5, 0]],
  ['2186 Cruger Ave', 'Bronx', '10462', 60121, [30, 49, 51, 0]],
  ['132 Herkimer St', 'Brooklyn', '11216', 311287, [3, 6, 2, 0]],
  ['166-05 Highland Ave', 'Queens', '11432', 663016, [3, 27, 9, 0]],
  ['1012 Bay St', 'Staten Island', '10305', 713522, [2, 6, 0, 3]],
  ['1020 Bay St', 'Staten Island', '10305', 713525, [0, 0, 0, 0]],
];

async function check(browser, width) {
  const mobile = width < 600;
  const press = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile,
    hasTouch: mobile, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  const requests = [];
  const errors = [];
  let openingSource = false;
  try {
    context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    await context.addInitScript(mobile => {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
      Object.defineProperty(navigator, 'share', { configurable: true, value: mobile ? async data => {
        window.sharedBuildingUrl = data.url;
      } : undefined });
      if (mobile) Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    }, mobile);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (openingSource && url.origin !== origin) return route.continue();
      requests.push({ url, headers: await request.allHeaders(), body: request.postData(), method: request.method() });
      return url.origin === origin && fixedAssets.test(url.pathname) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    assert.ok((await page.goto(origin))?.ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: 'Building records', exact: true });
    const submit = page.getByRole('button', { name: 'Check building records', exact: true });
    const around = page.getByRole('button', { name: 'Around your block', exact: true });
    const category = page.getByRole('group', { name: 'Around your block tools' }).getByRole('button', { name: 'Building records', exact: true });
    const draft = 'Does the building at [NYC address] have any open housing violations?';
    const pick = async option => {
      if (mobile) return option.tap();
      const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
      for (let i = 0; i <= index; i++) await input.press('ArrowDown');
      await input.press('Enter');
    };
    await around[press]();
    await category[press]();
    await input.fill('hpd');
    const questionOption = page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option', { name: draft });
    await pick(questionOption);
    assert.equal(await input.inputValue(), draft);
    assert.equal(await input.evaluate(node => node.value.slice(node.selectionStart, node.selectionEnd)), '[NYC address]');

    async function ask(short, borough, zip, choose = true) {
      const prefix = `Does the building at ${short}`;
      await input.fill(`${prefix}${choose ? '' : `, ${borough} ${zip}`} have any open housing violations?`);
      if (choose) {
        await input.evaluate((node, position) => node.setSelectionRange(position, position), prefix.length);
        await input.press('ArrowLeft');
        await input.press('ArrowRight');
        const option = page.getByRole('listbox', { name: 'Matching NYC addresses' })
          .getByRole('option', { name: new RegExp(`${short}.*${borough} ${zip}`, 'i') });
        await pick(option);
        assert.match(await input.inputValue(), new RegExp(`${short}, ${borough} ${zip} have any open housing violations\\?`, 'i'));
      }
      await submit[press]();
    }

    async function checkBuilding([short, borough, zip, id, counts]) {
      const total = counts.reduce((sum, count) => sum + count, 0);
      await reply.getByText(total ? `${total} open HPD records` : '0 open HPD records in this snapshot', { exact: true }).waitFor();
      await reply.getByText(new RegExp(`HPD building ${id}$`)).waitFor();
      if (total) assert.deepEqual((await reply.locator('.building-record-classes dd').allTextContents()).map(Number), counts);
      const link = reply.getByRole('link', { name: 'Check current records at HPD Online' });
      assert.equal(await link.getAttribute('href'), official(id));
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      await reply.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await reply.locator('.district-map-pin').count(), 1);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      return link;
    }

    async function share(exact) {
      if (mobile) await page.evaluate(() => { window.sharedBuildingUrl = undefined; });
      const button = reply.getByRole('button', { name: 'Share', exact: true });
      if (await button.getAttribute('aria-expanded') === 'true') await button[press]();
      await button[press]();
      const consent = reply.getByRole('checkbox', { name: 'Include the exact address or location' });
      assert.equal(await consent.isChecked(), false);
      if (exact) await consent[press]();
      await reply.getByRole('button', { name: 'Share link', exact: true })[press]();
      if (mobile) {
        await page.waitForFunction(() => Boolean(window.sharedBuildingUrl));
        return page.evaluate(() => window.sharedBuildingUrl);
      }
      await reply.getByText('Link copied.', { exact: true }).waitFor();
      return page.evaluate(() => navigator.clipboard.readText());
    }

    for (const sample of samples) {
      await ask(...sample.slice(0, 3), sample === samples[0]);
      const link = await checkBuilding(sample);
      if (sample === samples[0]) {
        const beforeShare = requests.length;
        const publicLink = await share(false);
        const exactLink = await share(true);
        assert.equal(requests.length, beforeShare);
        assert.doesNotMatch(decodeURIComponent(publicLink), privateFields);
        assert.match(decodeURIComponent(publicLink), /\[NYC address\]/);
        assert.match(decodeURIComponent(exactLink), /"buildingId":26984/);
        for (const [url, exact] of [[publicLink, false], [exactLink, true]]) {
          const recipient = await context.newPage();
          await recipient.goto(url);
          if (exact) await recipient.getByText('25 open HPD records', { exact: true }).waitFor();
          else {
            await recipient.getByText(/The shared link omitted the exact location/).waitFor();
            assert.equal(await recipient.getByRole('textbox', { name: 'Your question' }).inputValue(), draft);
          }
          await recipient.close();
        }
        openingSource = true;
        const [popup, navigation] = await Promise.all([context.waitForEvent('page'),
          context.waitForEvent('request', { predicate: request => request.isNavigationRequest() && request.url() === official(26984) }), link[press]()]);
        try {
          assert.equal((await navigation.response()).status(), 200);
          assert.equal(await navigation.headerValue('referer'), null);
          await popup.getByText(/Open Violations/i).first().waitFor();
        } finally {
          await popup.close();
          openingSource = false;
        }
      }
      await reply.getByRole('button', { name: 'New question', exact: true })[press]();
      assert.equal(await input.inputValue(), '');
    }

    await ask('109 Post Ave', 'Manhattan', '10034', false);
    await checkBuilding(samples[0]);
    await ask('234 E 149 St', 'Bronx', '10451', false);
    await reply.getByText(/No active HPD building record matched/).waitFor();
    assert.equal(await reply.getByText('0 open HPD records in this snapshot', { exact: true }).count(), 0);
    await ask('111 Troutman St', 'Brooklyn', '11206', false);
    await reply.getByText(/HPD lists multiple buildings at this address/).waitFor();
    const choices = reply.locator('.building-record-choices button');
    assert.equal(await choices.count(), 2);
    await choices.first()[press]();
    await reply.getByRole('link', { name: 'Check current records at HPD Online' }).waitFor();

    const beforeOffline = requests.length;
    await context.setOffline(true);
    for (const sample of samples) {
      await ask(...sample.slice(0, 3), false);
      await checkBuilding(sample);
    }
    assert.equal(requests.length, beforeOffline);
    for (const { url, method, body, headers } of requests) {
      assert.equal(url.origin, origin);
      assert.ok(fixedAssets.test(url.pathname), url.href);
      assert.equal(url.search, '');
      assert.equal(url.hash, '');
      assert.equal(method, 'GET');
      assert.equal(body, null);
      assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers), privateFields);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ origin, width, cases: samples.map(([,, , id, counts]) => [id, counts]),
      sourceStatus: 200, fixedAssetRequests: requests.length, offlineRequests: 0, addressShare: 'opt-in' }));
  } finally { await context.close(); }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4210', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10000);
      server.stdout.on('data', text => { if (text.toString().includes(origin)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  console.log(`Chromium ${browser.version()}`);
  for (const width of [1440, 390]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
