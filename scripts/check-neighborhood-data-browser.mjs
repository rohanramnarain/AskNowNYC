import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const origin = process.argv[2] ? new URL(process.argv[2]).origin : 'http://127.0.0.1:4284';
const workforce = 'https://www.nyc.gov/employment/programs/workforce1';
const boroughData = 'https://povertyatlas.nyc.gov/data-tool?povertyIndicator=6&population=4&startYear=2024&endYear=2024&borough=1';
const live = new URL(origin).hostname === 'asknownyc.web.app';
const methodology = 'https://povertyatlas.nyc.gov/methodology';
const cityData = boroughData.replace('&borough=1', '');
const sources = [workforce, methodology, boroughData, cityData];
const allowed = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$)/;
const privateInput = /(?:360(?:\s|\+|%20)+adams|adams(?:\s|\+|%20)+st|\b11201\b|40\.69\d+|73\.98\d+|poverty threshold for two adults|where can i find free job training|oakland gardens)/i;
const thresholdQuestion = 'What was NYC’s poverty threshold for two adults and two children in 2024?';
const bronxQuestion = 'How did the Bronx poverty rate compare with NYC overall in 2024?';

const browser = await chromium.launch({ headless: true, ...(process.env.ASKNOWNYC_CHROME ? { executablePath: process.env.ASKNOWNYC_CHROME } : {}) });
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
      isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
    });
    const requests = [];
    const external = [];
    let page;
    try {
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: async ({ url }) => { window.sharedResult = url; } });
        Object.defineProperty(navigator, 'canShare', { value: () => true });
      });
      await context.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        const audit = { url: url.href, headers: await request.allHeaders(), method: request.method(), body: request.postData() };
        if (request.isNavigationRequest() && sources.includes(audit.url)) {
          external.push(audit);
          if (live) return route.continue();
          return route.fulfill({ body: 'Source link checked', contentType: 'text/plain' });
        }
        if (url.origin !== origin && !request.isNavigationRequest() && !request.serviceWorker()
          && request.frame().page() !== page) {
          return route.abort();
        }
        requests.push(audit);
        return url.origin === origin && !url.search && allowed.test(url.pathname) ? route.continue() : route.abort();
      });
      const sourceStatuses = new Map();
      page = await context.newPage();
      page.setDefaultTimeout(12_000);
      await page.goto(origin);
      const select = locator => mobile ? locator.tap() : locator.click();
      const composer = page.getByRole('textbox', { name: 'Your question' });
      const section = page.locator('.neighborhood-data-reply');
      async function ask(question) {
        await composer.fill(question);
        await select(page.getByRole('button', { name: 'Check neighborhood data', exact: true }));
      }
      async function answer(text) {
        await section.getByText(text).first().waitFor();
      }
      async function openSource(label, url) {
        const source = section.getByRole('link', { name: label, exact: true }).first();
        assert.equal(await source.getAttribute('href'), url);
        assert.equal(await source.getAttribute('rel'), 'noreferrer');
        const [popup, response] = await Promise.all([
          page.waitForEvent('popup'),
          live ? context.waitForEvent('response', { predicate: response => response.url() === url && response.request().isNavigationRequest() }) : undefined,
          select(source),
        ]);
        await popup.waitForLoadState('domcontentloaded');
        if (response) {
          const status = response.status();
          // Jobs NYC can reject automated Chrome even when the public program page is available.
          assert.ok(status === 200 || (url === workforce && status === 403), `${url} returned HTTP ${status}`);
          sourceStatuses.set(url, status);
        }
        assert.equal(popup.url(), url);
        assert.equal(await popup.evaluate(() => document.referrer), '');
        await popup.close();
      }

      await composer.fill('poverty threshold');
      await page.getByRole('option', { name: thresholdQuestion }).waitFor();
      await select(page.getByRole('option', { name: thresholdQuestion }));
      await select(page.getByRole('button', { name: 'Check neighborhood data', exact: true }));
      await answer('$51,978');
      await openSource('Poverty Atlas methodology', methodology);

      await ask(bronxQuestion);
      await answer('33.4% in the Bronx');
      await answer('24.3% citywide');
      await answer(/9\.1 percentage points above/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'chat overflows viewport');
      const bronxPin = section.getByRole('button', { name: '1. Bronx', exact: true });
      if (!mobile) {
        await bronxPin.hover();
        await section.getByRole('tooltip').getByText('33.4% in 2024').waitFor();
      }
      await select(bronxPin);
      await section.getByRole('heading', { name: 'Bronx', exact: true }).waitFor();
      await openSource('Poverty Atlas data', boroughData);
      await openSource('Citywide data', cityData);

      await ask('What was the 2024 NYC poverty rate in all five boroughs?');
      const table = section.getByRole('table');
      await table.getByRole('rowheader', { name: 'Staten Island', exact: true }).waitFor();
      assert.equal(await table.getByRole('rowheader').count(), 6);
      for (const borough of ['Bronx', 'Brooklyn', 'Manhattan', 'Queens', 'Staten Island']) {
        await section.getByRole('button', { name: new RegExp(`^\\d+\\. ${borough}$`) }).waitFor();
      }
      await ask(bronxQuestion.replace('2024', '2023'));
      await answer('31.0% in the Bronx');
      await answer('23.1% citywide');
      await answer(/7\.9 percentage points above/);
      await ask(bronxQuestion.replace('2024', '2023 and 2024'));
      await answer(/Choose one reporting year/);
      await ask(bronxQuestion.replace('2024', '2020'));
      await answer(/No rate is available/);
      await ask('What was the poverty rate in Oakland Gardens, Queens in 2024?');
      await answer(/choose a borough or enter a NYC street address/i);

      await composer.fill('What was the poverty rate near 360 Adams St');
      const suggestion = page.getByRole('option', { name: /360 Adams St.*Brooklyn/i }).first();
      await suggestion.waitFor();
      await select(suggestion);
      await select(page.getByRole('button', { name: 'Check neighborhood data', exact: true }));
      await answer('25.4% in Brooklyn');
      await select(section.getByRole('button', { name: 'Share', exact: true }));
      const handle = await page.waitForFunction(() => window.sharedResult);
      const shared = await handle.jsonValue();
      assert.doesNotMatch(decodeURIComponent(shared), privateInput);
      await page.goto(shared);
      await answer('25.4% in Brooklyn');

      await ask('Where can I find free job training near 360 Adams St, Brooklyn?');
      await answer(/Workforce1 offers free job search/);
      await openSource('Explore Workforce1 on Jobs NYC', workforce);

      const onlineCount = requests.length;
      await context.setOffline(true);
      await ask(bronxQuestion);
      await answer('33.4% in the Bronx');
      await section.getByRole('button', { name: '1. Bronx', exact: true }).waitFor();
      assert.equal(requests.length, onlineCount, 'warmed lookup made a request offline');
      assert.equal(external.length, sources.length);
      for (const request of [...requests, ...external]) {
        assert.equal(request.method, 'GET');
        assert.equal(request.body, null);
        assert.doesNotMatch(JSON.stringify(request), privateInput);
        if (sources.includes(request.url)) assert.equal(request.headers.referer, undefined);
        else assert.match(new URL(request.url).pathname, allowed);
      }
      console.log(`${mobile ? 'Mobile' : 'Desktop'} passed. ${requests.length} fixed asset GETs, ${sources.length} referrer-free source clicks${live ? ` (HTTP ${sources.map(url => sourceStatuses.get(url)).join(', ')})` : ''}, zero offline requests.`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
