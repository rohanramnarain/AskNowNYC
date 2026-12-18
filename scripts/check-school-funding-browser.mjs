import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const origin = process.argv[2] ? new URL(process.argv[2]).origin : 'http://127.0.0.1:4284';
const report = 'https://infohub.nyced.org/reports/government-reports/report-on-fair-student-funding/';
const workbook = 'https://infohub.nyced.org/docs/default-source/default-document-library/sy-2024-2025-report.xlsx';
const profile = 'https://www.schools.nyc.gov/schools/K261';
const points = 'https://data.cityofnewyork.us/d/jfju-ynrr';
const allowed = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$)/;
const privateInput = /314[ +]Pacific|333[ +]E[ +]4|121[ +]E[ +]3|335[ +]E[ +]152|80-55[ +]Cornish|555[ +]Page|\b(?:11201|10009|10451|11373|10307)\b|(?:40|73|74)\.\d{4,}|school funding near|Fair Student Funding did|Zipporiah Mil/i;
const samples = [
  { code: '01M015', address: '333 E 4 St', school: /Roberto Clemente/, amount: '$2,625,594' },
  { code: '07X001', address: '335 E 152 St', school: /Courtlandt School/, amount: '$5,126,080' },
  { code: '15K261', address: '314 Pacific St', school: /P\.S\. 261 Zipporiah Mills/, amount: '$6,662,318' },
  { code: '24Q007', address: '80-55 Cornish Ave', school: /Louis F\. Simeone/, amount: '$15,217,961' },
  { code: '31R006', address: '555 Page Ave', school: /Kivlehan School/, amount: '$6,972,393' },
];
const brooklyn = samples[2];

const browser = await chromium.launch({
  headless: true, ...(process.env.ASKNOWNYC_CHROME ? { executablePath: process.env.ASKNOWNYC_CHROME } : {}),
});
console.log(`Headless Chrome ${browser.version()} at ${origin}`);
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
      isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
    });
    const appRequests = [];
    const page = await context.newPage();
    page.setDefaultTimeout(14_000);
    try {
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: async ({ url }) => { window.sharedResult = url; } });
        Object.defineProperty(navigator, 'canShare', { value: () => true });
      });
      await context.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (request.isNavigationRequest() && [report, profile].includes(url.href)) return route.continue();
        // The official source opens in its own tab. Audit requests from the app, including workers.
        if (!request.serviceWorker() && !request.isNavigationRequest() && request.frame().page() !== page) return route.abort();
        appRequests.push({ url, method: request.method(), body: request.postData(), headers: await request.allHeaders() });
        return url.origin === origin && !url.search && allowed.test(url.pathname) ? route.continue() : route.abort();
      });
      assert.equal((await page.goto(origin)).status(), 200);
      const select = locator => mobile ? locator.tap() : locator.click();
      const composer = page.getByRole('textbox', { name: 'Your question' });
      const submit = page.getByRole('button', { name: 'Check neighborhood data', exact: true });
      const section = page.getByRole('region', { name: 'Public school funding' });
      const school = brooklyn.school;
      const list = section.getByRole('list', { name: 'Schools', exact: true });
      const nearbyMap = section.getByRole('img', { name: 'Map of nearby NYC public schools' });
      const nearbyQuestion = 'Show school funding near 314 Pacific St, Brooklyn in 2024–25';
      async function ask(question) {
        await composer.fill(question);
        await select(submit);
      }
      async function checkFunding({ school, amount } = brooklyn) {
        const answer = section.locator('.neighborhood-data-answer');
        await answer.getByText(amount, { exact: true }).waitFor();
        await answer.getByText('2024–25', { exact: true }).waitFor();
        await answer.getByText(school).waitFor();
        await section.getByRole('img', { name: school }).waitFor();
      }
      async function checkNearby(address) {
        await composer.fill(`Show school funding near ${address}`);
        const suggestion = page.getByRole('listbox', { name: 'Matching NYC addresses' })
          .getByRole('option', { name: new RegExp(address, 'i') }).first();
        await suggestion.waitFor();
        await select(suggestion);
        await select(submit);
        await nearbyMap.waitFor();
      }
      async function openCitation(label, url) {
        const link = section.getByRole('link', { name: label, exact: true });
        assert.equal(await link.getAttribute('href'), url);
        const [popup, response] = await Promise.all([
          page.waitForEvent('popup'),
          context.waitForEvent('response', { predicate: response => response.url() === url && response.request().isNavigationRequest() }),
          select(link),
        ]);
        assert.equal(response.status(), 200, url);
        assert.equal(await response.request().headerValue('referer'), null);
        await popup.waitForLoadState('domcontentloaded');
        return popup;
      }

      // Check both the typed school year and the autocomplete route.
      await composer.fill('School funding for Zipporiah Mil');
      const schoolSuggestion = page.getByRole('listbox', { name: 'Matching NYC schools' }).getByRole('option', { name: /15K261/ });
      await schoolSuggestion.waitFor();
      if (mobile) await select(schoolSuggestion);
      else {
        await composer.press('ArrowDown');
        assert.equal(await schoolSuggestion.getAttribute('aria-selected'), 'true');
        await composer.press('Enter');
      }
      assert.match(await composer.inputValue(), /15K261/);
      await select(submit);
      await checkFunding();
      await ask('How much Fair Student Funding did P.S. 261 in Brooklyn receive in 2024–25?');
      await checkFunding();

      const popup = await openCitation('NYC Public Schools · Fair Student Funding report', report);
      assert.equal(await popup.getByRole('link', { name: 'SY 2024-2025 Report' }).evaluate(link => link.href), workbook);
      await popup.close();
      const schoolProfile = await openCitation('NYC Public Schools · School profile', profile);
      await schoolProfile.getByRole('heading', { name: school }).first().waitFor();
      await schoolProfile.close();
      assert.equal(await section.getByRole('link', { name: 'Download the 2024–25 funding workbook' }).getAttribute('href'), workbook);
      assert.equal(await section.getByRole('link', { name: 'NYC Open Data · School Point Locations' }).getAttribute('href'), points);

      for (const sample of samples) {
        await checkNearby(sample.address);
        assert.ok(await section.getByRole('button', { name: /^\d+\. / }).count());
        await select(list.getByRole('button', { name: sample.school }));
        await checkFunding(sample);
        await section.locator('.neighborhood-data-answer').getByText(new RegExp(sample.code)).waitFor();
      }
      await checkNearby('121 E 3 St');
      const sharedPin = section.getByRole('button', { name: /2 schools at building M063/ });
      await select(sharedPin);
      const pinDetails = section.locator('.local-map-details');
      await pinDetails.getByText(/01M063 · \$3,067,871/).waitFor();
      await pinDetails.getByText(/01M363 · \$3,249,030/).waitFor();
      await ask('School funding for P.S. 007');
      await section.getByText('Which school should I check?').waitFor();
      await list.getByText(/19K007/).waitFor();
      await select(list.getByRole('button', { name: samples[3].school }));
      await checkFunding(samples[3]);
      await ask('School funding for 97K369');
      await section.getByText(/has no published Fair Student Funding amount/).waitFor();
      assert.equal(await section.getByRole('img').count(), 0);
      await ask('School funding for 15K261 in 2023–24');
      await section.getByText(/snapshot covers 2024–25/).waitFor();

      await checkNearby(brooklyn.address);
      await select(list.getByRole('button', { name: school }));
      await checkFunding(brooklyn);
      await select(section.getByRole('button', { name: 'Share', exact: true }));
      const share = new URL(await (await page.waitForFunction(() => window.sharedResult)).jsonValue());
      assert.equal(share.origin, origin);
      assert.equal(share.search, '');
      assert.match(decodeURIComponent(share.hash), /15K261.*2024–25/);
      assert.doesNotMatch(decodeURIComponent(share.hash), /314[ +]Pacific|11201/i);
      await page.goto(share.href);
      await checkFunding();

      const onlineCount = appRequests.length;
      assert.equal(appRequests.filter(request => /\/assets\/school-funding-2024-25\.json-.+\.gz$/.test(request.url.pathname)).length, 1);
      for (const request of appRequests) {
        assert.equal(request.method, 'GET');
        assert.equal(request.body, null);
        assert.equal(request.url.origin, origin);
        assert.equal(request.url.search, '');
        assert.match(request.url.pathname, allowed);
        assert.doesNotMatch(decodeURIComponent(request.url.href) + JSON.stringify(request.headers), privateInput);
      }
      await context.setOffline(true);
      await ask(nearbyQuestion);
      await nearbyMap.waitFor();
      await select(list.getByRole('button', { name: school }));
      await checkFunding();
      assert.equal(appRequests.length, onlineCount);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      console.log(`${mobile ? 'Mobile' : 'Desktop'} passed. Five boroughs, P.S. 261 at $6,662,318, shared pins, ambiguity, unavailable funding, and unsupported years. Report and school profile HTTP 200 without referrers. Share replay, ${onlineCount} fixed GETs, zero offline requests.`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
