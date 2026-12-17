import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4221';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const askHcr = 'https://portal.hcr.ny.gov/app/ask';
const pdfBase = 'https://rentguidelinesboard.cityofnewyork.us/wp-content/uploads/2026/11/2025-DHCR-Bldg-File-';
const fixedAssets = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|building-records\/(?:PROVENANCE\.json|buildings-[a-f\d]{16}\.json\.gz)$|rent-stabilization\/(?:PROVENANCE\.json|registrations-[a-f\d]{16}\.json\.gz)$)/;
const privateText = /(?:10[01][ +]Post|342[ +]E[ +]146|131[ +]Amity|73-?21[ +]260|7[ +]Arlo|553[ +]W[ +]204|175[ +]Field|5-46[ +]51|\b(?:10034|10451|11201|11004|10301|10468|11101|8q)\b|40\.\d{4,}|-73\.\d{4,}|-74\.\d{4,})/i;
const draft = 'Is the building at [NYC address] on the rent-stabilized building list?';
const question = 'Is the building at 101 Post Ave, Manhattan 10034 on the rent-stabilized building list?';
const cases = [
  { street: '101 Post Ave', borough: 'Manhattan', zip: '10034', listing: '99–109 Post Ave', page: 211 },
  { street: '342 E 146 St', borough: 'Bronx', zip: '10451', listing: '342 E 146th St', page: 1 },
  { street: '131 Amity St', borough: 'Brooklyn', zip: '11201', listing: '131 Amity St', page: 1 },
  { street: '73-21 260 St', typed: '7321 260 St', borough: 'Queens', zip: '11004', listing: '73-21 260th St', page: 1 },
  { street: '7 Arlo Rd', borough: 'Staten Island', zip: '10301', listing: '7 Arlo Rd', page: 1 },
];

async function check(browser, width) {
  const mobile = width < 600;
  const press = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  let publisherNavigation;
  const requests = [];
  const blockedPublisherRequests = [];
  const errors = [];
  try {
    context.on('page', page => page.on('pageerror', error => {
      if (page.url().startsWith(origin)) errors.push(error.message);
    }));
    await context.addInitScript(mobile => {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
      Object.defineProperty(navigator, 'share', { configurable: true, value: mobile ? async ({ url }) => {
        window.sharedRentUrl = url;
      } : undefined });
      if (mobile) Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    }, mobile);
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin && publisherNavigation && request.isNavigationRequest() && url.href === publisherNavigation) {
        return route.continue();
      }
      const captured = { url, headers: await request.allHeaders(), method: request.method(), body: request.postData() };
      // Keep the external page's asset requests separate from app downloads.
      if (url.origin !== origin && publisherNavigation) {
        blockedPublisherRequests.push(captured);
        return route.abort();
      }
      requests.push(captured);
      return url.origin === origin && fixedAssets.test(url.pathname) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    assert.ok((await page.goto(origin))?.ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    const reply = page.getByRole('region', { name: 'Building records', exact: true });
    const rentSubmit = page.getByRole('button', { name: 'Check rent stabilization', exact: true });
    const select = async option => {
      if (mobile) return option.tap();
      const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
      for (let i = 0; i <= index; i++) await input.press('ArrowDown');
      await input.press('Enter');
    };

    await input.fill('rent stabilization');
    await select(page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option', { name: draft }));
    assert.equal(await input.inputValue(), draft);
    async function askWithAutocomplete({ street, typed = street, borough, zip }) {
      const prefix = `Is the building at ${typed}`;
      await input.fill(`${prefix} on the rent-stabilized building list?`);
      await input.evaluate((node, position) => node.setSelectionRange(position, position), prefix.length);
      await input.press('ArrowLeft');
      await input.press('ArrowRight');
      await select(page.getByRole('listbox', { name: 'Matching NYC addresses' })
        .getByRole('option', { name: new RegExp(`${street}.*${borough} ${zip}`, 'i') }));
      assert.equal(await input.inputValue(), draft.replace('[NYC address]', `${street}, ${borough} ${zip}`));
      await rentSubmit[press]();
    }
    const checkMap = async target => {
      await target.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await target.locator('.district-map-pin').count(), 1);
    };
    const checkListing = async (target, name = '99–109 Post Ave') => {
      await target.getByText(`Listed as ${name}`, { exact: true }).waitFor();
      await target.getByText('2025 building registrations · as of October 2026', { exact: true }).waitFor();
      await checkMap(target);
    };

    async function openPublisher(link, url, fragment = '') {
      assert.equal(await link.getAttribute('href'), url + fragment);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      publisherNavigation = url;
      const [popup, navigation] = await Promise.all([context.waitForEvent('page'),
        context.waitForEvent('request', { predicate: req => req.isNavigationRequest() && req.url() === url }), link[press]()]);
      try {
        assert.equal((await navigation.response()).status(), 200);
        assert.equal(await navigation.headerValue('referer'), null);
        assert.equal(navigation.method(), 'GET');
        assert.equal(navigation.postData(), null);
        assert.equal(new URL(navigation.url()).search, '');
        assert.doesNotMatch(navigation.url() + JSON.stringify(await navigation.allHeaders()), privateText);
        if (url === askHcr) {
          await popup.getByText(/Complete the form below if you are a tenant/).first().waitFor();
          assert.equal(await popup.evaluate(() => document.referrer), '');
          for (const name of ['street', 'unit', 'city', 'zip']) {
            assert.equal(await popup.locator(`input[name="${name}"]`).inputValue(), '');
          }
        }
      } finally {
        await popup.close();
        publisherNavigation = undefined;
      }
    }

    for (const sample of cases) {
      await askWithAutocomplete(sample);
      await checkListing(reply, sample.listing);
      const pdf = `${pdfBase}${sample.borough.replace(' ', '-')}.pdf`;
      await openPublisher(reply.getByRole('link', { name: `Rent Guidelines Board listing · page ${sample.page}` }), pdf, `#page=${sample.page}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(requests.filter(({ url }) => url.pathname.startsWith('/rent-stabilization/')).length, 2);
    assert.equal(requests.filter(({ url }) => url.pathname.startsWith('/building-records/')).length, 0);

    await input.fill('Is 553 W 204 St, Manhattan 10034 on the rent-stabilized building list?');
    await rentSubmit[press]();
    await checkListing(reply, '553 W 204th St');
    assert.equal(await reply.getByRole('link', { name: 'Rent Guidelines Board listing · page 211' }).getAttribute('href'),
      `${pdfBase}Manhattan.pdf#page=211`);

    for (const sample of [
      { street: '175 Field Pl', borough: 'Bronx', zip: '10468', status: /more than one possible tax lot/ },
      { street: '5-46 51 Ave', borough: 'Queens', zip: '11101', status: /couldn’t verify a listing for this address/ },
    ]) {
      await askWithAutocomplete(sample);
      await reply.getByText('Building listing unverified', { exact: true }).waitFor();
      await reply.getByText(sample.status).waitFor();
      assert.equal(await reply.getByRole('link', { name: /Rent Guidelines Board listing · page/ }).count(), 0);
      await checkMap(reply);
    }

    await input.fill('Is apartment 8Q at 101 Post Ave, Manhattan 10034 rent-stabilized?');
    await rentSubmit[press]();
    await checkListing(reply);
    await openPublisher(reply.getByRole('link', { name: 'Ask HCR', exact: true }), askHcr);

    async function share(includeAddress) {
      if (mobile) await page.evaluate(() => { window.sharedRentUrl = undefined; });
      const shareButton = reply.getByRole('button', { name: 'Share', exact: true });
      if (await shareButton.getAttribute('aria-expanded') !== 'true') await shareButton[press]();
      const checkbox = reply.getByRole('checkbox', { name: 'Include the exact address or location' });
      assert.equal(await checkbox.isChecked(), false);
      if (includeAddress) await checkbox[press]();
      await reply.getByRole('button', { name: 'Share link', exact: true })[press]();
      if (mobile) {
        await page.waitForFunction(() => Boolean(window.sharedRentUrl));
        return page.evaluate(() => window.sharedRentUrl);
      }
      await reply.getByText('Link copied.', { exact: true }).waitFor();
      return page.evaluate(() => navigator.clipboard.readText());
    }

    const publicLink = await share(false);
    const exactLink = await share(true);
    assert.doesNotMatch(decodeURIComponent(publicLink), privateText);
    assert.match(decodeURIComponent(exactLink), /101 Post Ave, Manhattan 10034/);
    assert.doesNotMatch(decodeURIComponent(exactLink), /8Q/);
    for (const [url, exact] of [[publicLink, false], [exactLink, true]]) {
      const recipient = await context.newPage();
      await recipient.goto(url);
      if (exact) {
        await checkListing(recipient.getByRole('region', { name: 'Building records', exact: true }));
        assert.equal(await recipient.getByRole('textbox', { name: 'Your question' }).inputValue(), question);
      }
      else {
        await recipient.getByText(/The shared link omitted the exact location/).waitFor();
        assert.equal(await recipient.getByRole('textbox', { name: 'Your question' }).inputValue(), draft);
      }
      await recipient.close();
    }

    await input.fill('Does the building at 101 Post Ave, Manhattan 10034 have any open housing violations?');
    await page.getByRole('button', { name: 'Check building records', exact: true })[press]();
    await reply.getByText('25 open HPD records', { exact: true }).waitFor();
    await reply.getByRole('button', { name: 'Check rent stabilization at this address' })[press]();
    await checkListing(reply);
    const beforeOffline = requests.length;
    await context.setOffline(true);
    await input.fill('Check the rent stabilization listing at 100 Post Ave, Manhattan 10034.');
    await rentSubmit[press]();
    await checkListing(reply, '100–102 Post Ave');
    assert.equal(requests.length, beforeOffline);

    for (const { url, headers, body, method } of requests) {
      assert.equal(url.origin, origin, url.href);
      assert.ok(fixedAssets.test(url.pathname), url.href);
      assert.equal(url.search + url.hash, '');
      assert.equal(body, null);
      assert.equal(method, 'GET');
      assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers), privateText);
    }
    for (const { url, headers, body } of blockedPublisherRequests) {
      assert.doesNotMatch(decodeURIComponent(url.href) + JSON.stringify(headers) + body, privateText);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ origin, width, chromium: browser.version(),
      listings: cases.map(({ borough, listing, page }) => ({ borough, listing, page, status: 200 })),
      alias: '553 W 204th St', unverifiedCases: 2, askHcr: 200, referrer: null, formPrefill: false, hpdRecords: 25,
      fixedRequests: requests.length, offlineRequests: 0, sharing: 'address opt-in, unit omitted' }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1',
      '--port', '4221', '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10000);
      server.stdout.on('data', output => { if (output.toString().includes(origin)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  for (const width of [1440, 390]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
