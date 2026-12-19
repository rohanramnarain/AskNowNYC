import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4286').origin;
const noticeUrl = id => `https://a856-cityrecord.nyc.gov/RequestDetail/${id}`;
const brooklyn = { address: '360 Adams St', borough: 'Brooklyn', date: '2026-12-09', id: '20261124038',
  title: 'Brooklyn Borough President ULURP Hearing', venue: /209 Joralemon Street/, time: '6 p.m.' };
const samples = [
  { address: '120 Broadway', borough: 'Manhattan', date: '2026-12-02', id: '20261109025',
    title: 'City Planning Commission Public Hearing Ad', venue: /120 Broadway/, time: '10 a.m.' },
  { address: '2038 Davidson Ave', borough: 'Bronx', date: '2026-12-17', id: '20261204027',
    title: 'December 17, 2026 Public Hearing', venue: /2038 Davidson Avenue/, time: '6 p.m.', dateFollowUp: true },
  { address: '120-55 Queens Blvd', borough: 'Queens', date: '2026-12-03', id: '20261119036',
    title: "Queens Borough President's Land Use Public Hearing", venue: /120-55 Queens Boulevard/, time: '9:30 a.m.' },
  { address: '1000R Richmond Ter', borough: 'Staten Island', date: '2026-07-06', id: '20260617003',
    title: 'Citywide Public Input Sessions', venue: /Snug Harbor Great Hall/, sourceVenue: /1000 Richmond Terrace/, time: '5 p.m.' },
  { address: '1097 Bergen Ave', borough: 'Brooklyn', date: '2026-12-16', id: '20261202038',
    title: 'DECEMBER 16, 2026 MONTHLY BOARD MEETING', venue: /1097 Bergen Avenue/, time: '7 p.m.', corrected: true },
];
const sourceIds = new Set([brooklyn.id, ...samples.map(sample => sample.id), '20260916024', '20260813031', '20261008024']);
const allowed = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f0-9]{16}\.json\.gz)$)/;
const privateInput = /360[ +]Adams|120[ +]Broadway|2038[ +]Davidson|120-55[ +]Queens|1000R[ +]Richmond|1097[ +]Bergen|40\.(?:6939|70836|8536|71364|64356|62894)|-7[34]\.(?:98921|01101|90856|82821|10168|91567)|\b(?:11201|10271|10453|11415|10310|11234)\b|what public hearings were (?:near|in)/i;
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
    try {
      const requests = [];
      const external = [];
      await context.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        const headers = await request.allHeaders();
        if (request.isNavigationRequest() && url.origin === 'https://a856-cityrecord.nyc.gov'
          && /^\/RequestDetail\/\d{11}$/.test(url.pathname) && sourceIds.has(url.pathname.split('/').at(-1)) && !url.search) {
          external.push({ url, headers });
          return route.continue();
        }
        let opener;
        try { opener = await request.frame().page().opener(); } catch { /* worker request */ }
        if (opener) return route.abort();
        requests.push({ url, method: request.method(), headers, body: request.postData() });
        return url.origin === origin && !url.search && allowed.test(url.pathname) ? route.continue() : route.abort();
      });
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: async ({ url }) => { window.sharedResult = url; } });
        Object.defineProperty(navigator, 'canShare', { value: () => true });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(14_000);
      assert.equal((await page.goto(origin)).status(), 200);
      const select = locator => mobile ? locator.tap() : locator.click();
      const composer = page.getByRole('textbox', { name: 'Your question' });
      const submit = page.getByRole('button', { name: 'Find public hearings', exact: true });
      const reply = page.getByRole('region', { name: 'Public hearings', exact: true });
      const map = reply.getByRole('img', { name: 'Public hearings map' });
      const answer = reply.locator('.answer-card');
      const question = 'What public hearings were near 360 Adams St, Brooklyn on Dec 9, 2026?';

      async function ask(text) {
        await composer.fill(text);
        await select(submit);
      }
      async function openSource(item, id, sourceText) {
        const source = noticeUrl(id);
        const link = item.getByRole('link', { name: 'Official City Record notice' });
        assert.equal(await link.getAttribute('href'), source);
        const [popup, response] = await Promise.all([
          page.waitForEvent('popup'), context.waitForEvent('response', {
            predicate: response => response.url() === source && response.request().isNavigationRequest(),
          }), select(link),
        ]);
        assert.equal(response.status(), 200, source);
        assert.equal(await response.request().headerValue('referer'), null);
        await popup.getByText(sourceText, { exact: false }).first().waitFor();
        await popup.close();
      }
      async function checkPin(sample) {
        await map.waitFor();
        const marker = reply.locator('.local-marker').and(
          reply.getByRole('button', { name: new RegExp(`^\\d+\\. ${sample.title}$`, 'i') }));
        if (!mobile) {
          await marker.hover();
          await reply.getByRole('tooltip').getByText(sample.venue).waitFor();
        }
        await select(marker);
        const pin = reply.locator('.local-map-details');
        await pin.getByText(new RegExp(`^${sample.time.replaceAll('.', '\\.')}(?:–[^\n]+)? Eastern`)).first().waitFor();
        await pin.getByText(sample.venue).waitFor();
        if (sample.corrected) await pin.getByText(/Corrected notice/).waitFor();
        await openSource(pin, sample.id, sample.sourceVenue ?? sample.venue);
      }

      await composer.fill('What public hearings were near 360 Adams St');
      const suggestion = page.getByRole('listbox', { name: 'Matching NYC addresses' }).getByRole('option', { name: /360 Adams St.*Brooklyn/ });
      await suggestion.waitFor();
      if (mobile) await select(suggestion);
      else {
        await composer.press('ArrowDown');
        assert.equal(await suggestion.getAttribute('aria-selected'), 'true');
        await composer.press('Enter');
      }
      assert.match(await composer.inputValue(), /360 Adams St, Brooklyn 11201/);
      await composer.press('End');
      await composer.press('Space');
      await composer.pressSequentially('on Dec 9, 2026?');
      await select(submit);
      await answer.getByText(/6 p\.m\. Eastern.*209 Joralemon Street/).waitFor();
      await checkPin(brooklyn);

      await select(reply.getByRole('button', { name: 'Share', exact: true }));
      await select(reply.getByRole('button', { name: 'Share link', exact: true }));
      const url = new URL(await page.evaluate(() => window.sharedResult));
      assert.equal(url.search, '');
      assert.doesNotMatch(decodeURIComponent(url.hash), privateInput);
      assert.match(decodeURIComponent(url.hash), /20261124038/);
      await page.goto(url.href);
      await answer.getByText(/6 p\.m\. Eastern.*209 Joralemon Street/).waitFor();

      await ask('What public hearings were in Brooklyn on Dec 9, 2026?');
      await reply.getByText('Remote hearing', { exact: true }).first().waitFor();
      assert.equal(await reply.getByRole('button', { name: /^\d+\. / }).count(), 1);

      for (const sample of samples) {
        await composer.fill(`What public hearings were near ${sample.address}`);
        const suggestions = page.getByRole('listbox', { name: 'Matching NYC addresses' });
        await select(suggestions.getByRole('option', { name: new RegExp(`${sample.address}.*${sample.borough}`, 'i') }));
        if (sample.dateFollowUp) {
          await select(submit);
          await reply.getByText('Which date should I check for public hearings?').waitFor();
          await reply.getByLabel('Date', { exact: true }).fill(sample.date);
          await select(reply.getByRole('button', { name: 'Check this date' }));
        } else {
          const addressQuestion = await composer.inputValue();
          await ask(`${addressQuestion} on ${sample.date}?`);
        }
        await checkPin(sample);
      }

      const results = reply.getByRole('region', { name: 'Matching public hearings' });
      await ask('What public hearings were in Manhattan on October 15, 2026?');
      const corrected = results.getByRole('listitem').filter({ hasText: 'Corrected Ad El Barrio' });
      await corrected.getByText(/Corrected notice/).waitFor();
      assert.equal(await results.locator(`a[href="${noticeUrl('20260827020')}"]`).count(), 0);
      await openSource(corrected, '20260916024', /CORRECTED NOTICE/);

      await ask('What public hearings were in NYC on September 9, 2026?');
      const cancelled = reply.getByRole('region', { name: 'Cancelled hearings' });
      await cancelled.getByText(/10 a\.m\. Eastern.*Cancelled/).waitFor();
      assert.equal(await results.locator(`a[href="${noticeUrl('20260723022')}"]`).count(), 0);
      assert.equal(await reply.locator('.local-marker').and(reply.getByRole('button', { name: /511 West 171/ })).count(), 0);
      await openSource(cancelled, '20260813031', /THIS PUBLIC HEARING HAS BEEN CANCELED/);

      await ask('What public hearings were in NYC on November 10, 2026?');
      const later = results.getByRole('listitem').filter({ hasText: '511 West 171' });
      await later.getByText('Remote hearing', { exact: true }).waitFor();
      await openSource(later, '20261008024', /hearing will be held on November 10, 2026/i);

      await ask(question);
      await map.waitFor();
      await select(reply.getByRole('button', { name: 'New question', exact: true }));
      await context.setOffline(true);
      const count = requests.length;
      await ask(question);
      await answer.getByText(/6 p\.m\. Eastern.*209 Joralemon Street/).waitFor();
      await map.waitFor();
      assert.equal(requests.length, count, 'warmed offline replay made a network request');

      for (const { url, method, body, headers } of requests) {
        assert.equal(url.origin, origin);
        assert.equal(url.search, '');
        assert.equal(method, 'GET');
        assert.equal(body, null);
        assert.ok(allowed.test(url.pathname), url.pathname);
        assert.doesNotMatch(decodeURIComponent(url.href), privateInput);
        assert.doesNotMatch(JSON.stringify(headers), privateInput);
      }
      assert.equal(external.length, sourceIds.size);
      for (const { url, headers } of external) {
        assert.doesNotMatch(url.href, privateInput);
        assert.equal(headers.referer, undefined);
      }
      console.log(`${mobile ? 'Mobile' : 'Desktop'} passed five boroughs, ${external.length} source links, corrections, cancellation, remote hearings, private sharing and warmed offline replay (${requests.length} fixed app requests).`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
