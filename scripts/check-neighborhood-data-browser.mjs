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
const broadbandEquity = 'https://equity.nyc.gov/domains/empowered-residents-and-neighborhoods/broadband-access-wired-or-mobile-access';
const broadbandCensus = 'https://www.census.gov/programs-surveys/acs/microdata/access.2024.html';
const broadbandPuma = 'https://data.cityofnewyork.us/City-Government/2020-Public-Use-Microdata-Areas-PUMAs-/pikk-p9nv';
const placementStory = 'https://workforcedata.nyc.gov/en/data-stories/industry-placements';
const placementDefinitions = 'https://workforcedata.nyc.gov/en/common-metrics-for-workforce-development';
const sources = [workforce, methodology, boroughData, cityData, broadbandEquity, broadbandCensus, broadbandPuma,
  placementStory, placementDefinitions];
const allowed = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|broadband\/areas-[a-f0-9]{16}\.json\.gz$)/;
const privateInput = /(?:adams[ +]st|350[ +]5[ +]ave|234[ +]e[ +]149|queens[ +]blvd|richmond[ +]ter|(?:70|72)[ +]4[ +]ave|\b(?:10118|10451|11201|11217|11415|10301)\b|(?:40|73|74)\.\d{4,}|poverty threshold for two adults|where can i find free job training|oakland gardens|how did broadband access near|what was broadband access in crown heights)/i;
const thresholdQuestion = 'What was NYC’s poverty threshold for two adults and two children in 2024?';
const bronxQuestion = 'How did the Bronx poverty rate compare with NYC overall in 2024?';
const broadbandQuestion = 'How did broadband access near 360 Adams St, Brooklyn compare with NYC overall in 2024?';
const placementExample = 'What share of retail job placements through participating workforce programs were full time?';
const placementQuestion = 'For clients 25+ from Q1 2017 to Q2 2025, what share of retail job placements were full time? This is for my placement-check notes.';
const placementComparison = 'Compare full-time and part-time workforce program placements across the six industries.';
const industrySplits = [
  ['Administrative and Waste Services', '88.0%', '12.0%'],
  ['Transportation and Warehousing', '87.3%', '12.7%'],
  ['Accommodation and Food Services', '77.1%', '22.9%'],
  ['Health Care and Social Assistance', '89.4%', '10.6%'],
  ['Retail Trade', '63.6%', '36.4%'],
  ['Professional and Technical Services', '90.9%', '9.1%'],
];
// Expected areas were matched against the original NYC Planning 26c geometry.
const otherBoroughs = [
  ['350 5 Ave, Manhattan 10118', 'Midtown, East Midtown, & Flatiron', '97.0%'],
  ['234 E 149 St, Bronx 10451', 'Melrose, Mott Haven, Longwood, & Hunts Point', '84.9%'],
  ['120-55 Queens Blvd, Queens 11415', 'Kew Gardens, Richmond Hill, & Woodhaven', '93.8%'],
  ['10 Richmond Ter, Staten Island 10301', 'North Shore', '93.4%'],
];
const nearbyBoundary = [
  ['70 4 Ave, Brooklyn 11217', 'Downtown Brooklyn & Fort Greene', '93.6%'],
  ['72 4 Ave, Brooklyn 11217', 'Park Slope & Carroll Gardens', '96.6%'],
];

const browser = await chromium.launch({ headless: true, ...(process.env.ASKNOWNYC_CHROME ? { executablePath: process.env.ASKNOWNYC_CHROME } : {}) });
console.log(`Headless Chrome ${browser.version()} at ${origin}`);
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
      async function placementAnswer([industry, fullTime, partTime]) {
        await section.getByRole('heading', { name: 'Workforce job placements' }).waitFor();
        await answer(`Of ${industry} job placements,`);
        await answer(`${fullTime} were full time`);
        await answer(`${partTime} were part time`);
        await answer(/clients age 25 and older, Q1 2017 through Q2 2025/);
      }
      async function comparePlacements() {
        await answer('6 industries');
        const table = section.getByRole('table', { name: 'Job placement shares within each industry' });
        assert.deepEqual(await table.locator('tbody tr').evaluateAll(rows =>
          rows.map(row => [...row.cells].map(cell => cell.textContent))), industrySplits);
      }
      async function sharePlacements(expectedQuestion) {
        await page.evaluate(() => { window.sharedResult = undefined; });
        await select(section.getByRole('button', { name: 'Share', exact: true }));
        const url = new URL(await (await page.waitForFunction(() => window.sharedResult)).jsonValue());
        assert.equal(url.origin, origin);
        assert.equal(url.search, '');
        const hash = decodeURIComponent(url.hash);
        assert.match(hash, expectedQuestion);
        assert.doesNotMatch(hash, /placement-check notes/);
        await page.goto(url.href);
      }
      async function checkBroadband(address, area, percent) {
        await ask(`How did broadband access near ${address} compare with NYC overall in 2024?`);
        await answer(`${percent} in ${area}`);
        await answer('92.8% citywide');
        const map = section.getByRole('img', { name: `Broadband access in ${area}`, exact: true });
        await map.waitFor();
        assert.match(await map.locator('.local-map-region').getAttribute('d'), /^M/);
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

      await ask('What was NYC citywide broadband access in 2024?');
      await answer('92.8% of NYC households');
      assert.equal(requests.some(request => new URL(request.url).pathname.startsWith('/broadband/')), false);
      await composer.fill('How did broadband access near 360 Adams St');
      const broadbandSuggestion = page.getByRole('option', { name: /360 Adams St.*Brooklyn/i }).first();
      await broadbandSuggestion.waitFor();
      await select(broadbandSuggestion);
      await select(page.getByRole('button', { name: 'Check neighborhood data', exact: true }));
      await answer('93.6% in Downtown Brooklyn & Fort Greene');
      await answer('92.8% citywide');
      await answer(/in 2024\. 0\.8 percentage points above/);
      const broadbandMap = section.getByRole('img', { name: 'Broadband access in Downtown Brooklyn & Fort Greene' });
      await broadbandMap.waitFor();
      assert.match(await broadbandMap.locator('.local-map-region').getAttribute('d'), /^M/);
      const pumaPin = section.getByRole('button', { name: '1. Downtown Brooklyn & Fort Greene', exact: true });
      if (!mobile) {
        await pumaPin.hover();
        await section.getByRole('tooltip').getByText('93.6% of households in 2024').waitFor();
        await pumaPin.press('Enter');
      } else {
        await select(pumaPin);
      }
      await section.getByRole('heading', { name: 'Downtown Brooklyn & Fort Greene', exact: true }).waitFor();
      await openSource('EquityNYC broadband', broadbandEquity);
      await openSource('U.S. Census Bureau · 2024 ACS data', broadbandCensus);
      await openSource('NYC Planning · Survey boundaries', broadbandPuma);
      await page.evaluate(() => { window.sharedResult = undefined; });
      await select(section.getByRole('button', { name: 'Share', exact: true }));
      const broadbandShare = await (await page.waitForFunction(() => window.sharedResult)).jsonValue();
      assert.doesNotMatch(decodeURIComponent(broadbandShare), privateInput);
      assert.match(decodeURIComponent(broadbandShare), /Downtown Brooklyn & Fort Greene in 2024/);
      await page.goto(broadbandShare);
      await answer('93.6% in Downtown Brooklyn & Fort Greene');
      await ask(broadbandQuestion.replace('2024', '2023'));
      await answer(/The local broadband snapshot covers 2024/);
      for (const sample of [...otherBoroughs, ...nearbyBoundary]) await checkBroadband(...sample);
      await ask('What was broadband access in Crown Heights in 2024?');
      await answer(/couldn’t match one published survey area/i);
      assert.equal(await section.getByRole('img').count(), 0);
      for (const [area, percent] of [['Crown Heights (North)', '92.9%'], ['Crown Heights (South)', '93.1%']]) {
        await ask(`What was broadband access in ${area} in 2024?`);
        await answer(`${percent} in ${area}`);
      }

      await composer.fill('retail placements');
      await select(page.getByRole('option', { name: placementExample }));
      const beforePlacements = requests.length;
      await select(page.getByRole('button', { name: 'Check neighborhood data', exact: true }));
      await placementAnswer(industrySplits[4]);
      await ask(placementQuestion);
      await placementAnswer(industrySplits[4]);
      await openSource('Workforce Data Portal · Industry placements', placementStory);
      await openSource('Common Metrics definitions', placementDefinitions);
      await sharePlacements(/Retail Trade.*Q1 2017 through Q2 2025/);
      await placementAnswer(industrySplits[4]);
      for (const split of industrySplits) {
        await ask(`What were the full-time and part-time shares of workforce program placements in ${split[0]}?`);
        await placementAnswer(split);
      }
      await ask(placementComparison);
      await comparePlacements();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'placements overflow viewport');
      await sharePlacements(/across the six industries/);
      await comparePlacements();
      await ask('How many retail job placements were full time?');
      await answer(/industry study publishes percentage shares/);
      await ask('What share of retail job placements in Brooklyn were full time?');
      await answer(/local industry split has no borough/);
      const placementRequests = requests.slice(beforePlacements);
      assert.equal(placementRequests.length, 1);
      assert.match(new URL(placementRequests[0].url).pathname, /^\/assets\/workforce-placements-snapshot-[\w-]+\.js$/);

      const onlineCount = requests.length;
      await context.setOffline(true);
      await ask(bronxQuestion);
      await answer('33.4% in the Bronx');
      await section.getByRole('button', { name: '1. Bronx', exact: true }).waitFor();
      await ask(broadbandQuestion);
      await answer('93.6% in Downtown Brooklyn & Fort Greene');
      await broadbandMap.waitFor();
      for (const sample of otherBoroughs) await checkBroadband(...sample);
      await ask(placementQuestion);
      await placementAnswer(industrySplits[4]);
      await ask(placementComparison);
      await comparePlacements();
      assert.equal(requests.length, onlineCount, 'warmed lookup made a request offline');
      assert.equal(external.length, sources.length);
      for (const request of [...requests, ...external]) {
        assert.equal(request.method, 'GET');
        assert.equal(request.body, null);
        assert.doesNotMatch(decodeURIComponent(request.url) + JSON.stringify(request.headers), privateInput);
        assert.doesNotMatch(decodeURIComponent(request.url) + JSON.stringify(request.headers), /retail(?:[ +]job)?[ +]placements|clients[ +]25|placement-check/i);
        if (sources.includes(request.url)) assert.equal(request.headers.referer, undefined);
        else assert.match(new URL(request.url).pathname, allowed);
      }
      console.log(`${mobile ? 'Mobile' : 'Desktop'} passed. ${requests.length} fixed asset GETs, ${sources.length} referrer-free source clicks${live ? ` (HTTP ${sources.map(url => sourceStatuses.get(url)).join(', ')})` : ''}, zero offline requests.`);
      console.log('All six individual workforce splits and comparison, retail and comparison share links, and warmed offline replay passed.');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
