import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4286').origin;
const official = 'https://council.nyc.gov/budget/wp-content/uploads/sites/54/2026/06/Fiscal-2027-Schedule-C-Final-3.pdf';
const allowed = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$)/;
const privateInput = /360[ +]Adams|120[ +]Broadway|2038[ +]Davidson|120-55[ +]Queens|1000R[ +]Richmond|476[ +]5[ +]Ave|40\.(?:6939|70836|8536|71364|64356|66821)|-7[34]\.(?:98921|01101|90856|82821|10168|98730)|\b(?:11201|10271|10453|11415|10310|11215)\b|s[aá]nchez|tenant services|housing preserv/i;
const sampleAddresses = [
  { text: '120 Broadway', borough: 'Manhattan', district: 1 },
  { text: '2038 Davidson Ave', borough: 'Bronx', district: 14 },
  { text: '120-55 Queens Blvd', borough: 'Queens', district: 29 },
  { text: '1000R Richmond Ter', borough: 'Staten Island', district: 49 },
];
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
      await context.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (request.isNavigationRequest() && url.origin + url.pathname === official && !url.search) return route.continue();
        // Chrome's PDF viewer loads browser-internal resources after the official navigation.
        if (url.protocol === 'chrome:' && url.hostname === 'resources'
          || url.protocol === 'chrome-extension:' && url.hostname === 'mhjfbmdgcfjbbpaeojofohoefgiehjai') return route.continue();
        requests.push({ url, method: request.method(), headers: await request.allHeaders(), body: request.postData() });
        return url.origin === origin && !url.search && allowed.test(url.pathname) ? route.continue() : route.abort();
      });
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: async ({ url }) => { window.sharedResult = url; } });
        Object.defineProperty(navigator, 'canShare', { value: () => true });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      assert.equal((await page.goto(origin)).status(), 200);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForLoadState('networkidle');
      const select = locator => mobile ? locator.tap() : locator.click();
      const input = page.getByRole('textbox', { name: 'Your question' });
      const submit = page.getByRole('button', { name: 'Find Council awards', exact: true });
      const reply = page.getByRole('region', { name: 'Council funding in your district' });
      const answer = reply.locator('.answer-card');
      const suggestions = page.getByRole('listbox', { name: 'Suggested questions' });
      const addresses = page.getByRole('listbox', { name: 'Matching NYC addresses' });
      const awardList = reply.getByRole('region', { name: 'Council funding awards' });
      const checkDistrict = async district => {
        await answer.getByText(new RegExp(`designations? · Council District ${district}$`)).waitFor();
        await reply.getByRole('img', { name: `Map of Council District ${district}` }).waitFor();
      };
      const ask = async question => {
        await input.fill(question);
        await select(submit);
      };

      const beforeAutocomplete = requests.length;
      await input.fill('FY27 Schedule C Sanch');
      const pierina = suggestions.getByRole('option', { name: /Pierina Ana Sanchez.*District 14/ });
      const justin = suggestions.getByRole('option', { name: /Justin Sanchez.*District 17/ });
      await pierina.waitFor();
      await justin.waitFor();
      assert.equal(requests.length, beforeAutocomplete, 'civic autocomplete should not make network requests');
      if (mobile) await select(justin);
      else {
        await input.press('ArrowDown');
        await input.press('ArrowDown');
        assert.equal(await justin.getAttribute('aria-selected'), 'true');
        await input.press('Enter');
      }
      assert.match(await input.inputValue(), /Council District 17/);
      await select(submit);
      await checkDistrict(17);

      await ask('Show the FY27 discretionary awards from Sanchez.');
      await answer.getByText(/Which Council member.*Pierina Ana Sanchez.*Justin Sanchez/).waitFor();
      assert.equal(await awardList.count(), 0);
      await select(reply.getByRole('button', { name: 'Edit question', exact: true }));
      await ask('Show the FY27 discretionary awards from Pierina Ana Sánchez.');
      await checkDistrict(14);
      await answer.getByText(/FY2027 Schedule C · Pierina Ana Sanchez/).waitFor();
      await ask('What Schedule C designations did Council District 33 make through HPD or HRA?');
      await answer.getByText(/Which one agency.*Housing Preservation.*Human Resources/).waitFor();
      assert.equal(await awardList.count(), 0);
      await ask('What FY2027 Schedule C awards go through the Department of Housing Preservation and Development in Restler’s district?');
      await checkDistrict(33);
      await answer.getByText('Department of Housing Preservation and Development', { exact: true }).waitFor();
      assert.ok(await awardList.getByText(/\$[\d,]+ · HPD/).first().isVisible());

      const prefix = 'What tenant services did the Council member for ';
      await input.fill(prefix + '360 Adams St');
      const adams = addresses.getByRole('option', { name: /360 Adams St.*Brooklyn/ });
      await select(adams);
      const addressQuestion = await input.inputValue();
      assert.match(addressQuestion, /360 Adams St, Brooklyn 11201/);
      await ask(addressQuestion + ' fund in FY2027?');
      await checkDistrict(33);
      const award = awardList.getByRole('listitem').filter({ hasText: /St\. Nick['’]s Alliance/ });
      await award.getByText(/\$5,000.*HPD/).waitFor();
      assert.equal(await awardList.getByText(/\$15,000/).count(), 0);
      const citation = award.getByRole('link', { name: 'FY2027 Schedule C · PDF page 20' });
      assert.equal(await citation.getAttribute('href'), official + '#page=20');
      assert.equal(await citation.getAttribute('rel'), 'noreferrer');
      const [pdf] = await Promise.all([
        context.waitForEvent('response', { predicate: response => response.url().split('#')[0] === official && response.request().isNavigationRequest() }),
        select(citation),
      ]);
      assert.equal(pdf.status(), 200);
      assert.match(await pdf.headerValue('content-type'), /application\/pdf/);
      assert.equal(await pdf.request().headerValue('referer'), null);
      for (const tab of context.pages()) if (tab !== page) await tab.close();

      await ask('Show Council District 37 FY2027 Schedule C awards for tenant services through HPD.');
      await checkDistrict(37);
      await award.getByText(/\$15,000.*HPD/).waitFor();
      assert.equal(await award.getByText(/\$5,000.*HPD/).count(), 0);
      assert.equal(await award.getByRole('link', { name: 'FY2027 Schedule C · PDF page 20' }).getAttribute('href'), official + '#page=20');
      await ask(addressQuestion + ' fund in FY2027?');
      await award.getByText(/\$5,000.*HPD/).waitFor();
      await select(reply.getByRole('button', { name: 'Share', exact: true }));
      const shared = new URL(await page.evaluate(() => window.sharedResult));
      assert.equal(shared.search, '');
      assert.match(decodeURIComponent(shared.hash), /Council District 33/);
      assert.doesNotMatch(decodeURIComponent(shared.hash), /360 Adams|11201|40\.6939/);
      await page.goto(shared.href);
      await checkDistrict(33);
      await award.getByText(/\$5,000.*HPD/).waitFor();

      for (const sample of sampleAddresses) {
        await input.fill(`Which FY27 Schedule C awards were designated by the Council member for ${sample.text}`);
        await select(addresses.getByRole('option', { name: new RegExp(`${sample.text}.*${sample.borough}`, 'i') }));
        await select(submit);
        await checkDistrict(sample.district);
        await awardList.getByRole('listitem').first().waitFor();
      }

      await input.fill('Which FY27 Schedule C awards were designated by the Council member for 476 5 Ave, Brooklyn');
      await select(addresses.getByRole('option', { name: /476 5 Ave.*Brooklyn/ }));
      await select(submit);
      await answer.getByText(/couldn’t verify one Council district/).waitFor();
      assert.equal(await awardList.count(), 0);
      assert.equal(await reply.getByRole('img').count(), 0);

      await context.setOffline(true);
      const beforeOffline = requests.length;
      await ask('What tenant services did Restler fund through HPD in FY 27?');
      await checkDistrict(33);
      await award.getByText(/\$5,000.*HPD/).waitFor();
      assert.equal(requests.length, beforeOffline, 'warmed lookup should work offline');
      for (const { url, method, headers, body } of requests) {
        assert.equal(url.origin, origin, url.href);
        assert.equal(url.search, '');
        assert.equal(method, 'GET');
        assert.equal(body, null);
        assert.ok(allowed.test(url.pathname), url.pathname);
        assert.doesNotMatch(decodeURIComponent(url.href), privateInput);
        assert.doesNotMatch(JSON.stringify(headers), privateInput);
      }
      console.log(`${mobile ? 'Mobile' : 'Desktop'} passed shared autocomplete, five boroughs, the boundary prompt, Sanchez follow-up, separate St. Nick’s Alliance awards, official PDF, private share, and warmed offline lookup (${requests.length} fixed asset requests).`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
