import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4198';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const assetPath = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|foodscape\/(?:PROVENANCE\.json|sites-[\da-f]{16}\.json)$|bikestat\/(?:PROVENANCE\.json|map-[\da-f]{16}\.json\.gz)$)/;

const drafts = [
  ['NYC laws', 'landlord heat', /landlord.*winter/i],
  ['Around your block', 'dining', /outdoor dining licenses/i],
  ['District maps', 'police prec', /police precinct/i],
  ['Outdoor heat', 'hottest historical', /how hot/i],
  ['BikeStat', 'e-bike tickets', /e-bike (?:tickets|summonses)/i],
  ['Find food', 'food bank saturday', /pantries.*saturdays/i],
  ['Street trees', 'tree species', /street trees/i],
  ['Playgrounds', 'wheelchair bathrooms', /accessible restrooms/i],
  ['NYC laws', '311 re', /311 requests/i],
  ['NYC laws', 'community board budg', /adopted budget/i],
];

async function check(browser, width) {
  const mobile = width < 600;
  const action = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  try {
    const requests = [];
    const errors = [];
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
    });
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      requests.push({ url, headers: await request.allHeaders(), method: request.method(), body: request.postData() });
      return url.origin === origin ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15_000);
    assert.ok((await page.goto(origin))?.ok());
    await page.getByText(/selected sections · Snapshot/).waitFor();
    const prompt = page.getByRole('textbox', { name: 'Your question' });
    const categories = page.getByRole('group', { name: 'What to search' });
    const questions = page.getByRole('listbox', { name: 'Suggested questions' });
    const addresses = page.getByRole('listbox', { name: 'Matching NYC addresses' });
    const firstCategory = categories.getByRole('button').first();
    assert.equal(await firstCategory.innerText(), 'Around your block');
    assert.equal(await firstCategory.getAttribute('aria-pressed'), 'true');
    await page.getByRole('group', { name: 'Around your block tools' }).waitFor();
    await page.getByRole('button', { name: 'Search nearby', exact: true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const lawAssets = requests.filter(({ url }) => url.pathname === '/data/manifest.json' || /^\/assets\/search\.worker-/.test(url.pathname));
    assert.equal(lawAssets.length, 0, 'The homepage shows coverage without starting the law worker');

    async function typeIn(category, draft) {
      await prompt.fill('');
      await categories.getByRole('button', { name: category, exact: true })[action]();
      await prompt.fill(draft);
    }

    async function checkActiveMenu(menu) {
      await menu.waitFor();
      assert.equal(await page.getByRole('listbox').count(), 1);
      assert.equal(await prompt.getAttribute('aria-controls'), await menu.getAttribute('id'));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    async function choose(menu, option) {
      await checkActiveMenu(menu);
      if (mobile) {
        await option.tap();
      } else {
        const index = await option.evaluate(el => Array.from(el.parentElement.children).indexOf(el));
        for (let step = 0; step <= index; step++) await prompt.press('ArrowDown');
        assert.equal(await prompt.getAttribute('aria-activedescendant'), await option.getAttribute('id'));
        assert.equal(await option.getAttribute('aria-selected'), 'true');
        await prompt.press('Enter');
      }
    }

    const beforeCatalog = requests.length;
    await context.setOffline(true);
    for (const [category, draft, expected] of drafts) {
      await typeIn(category, draft);
      await checkActiveMenu(questions).catch(async error => {
        const form = await prompt.evaluate(element => element.form.getAttribute('aria-label'));
        throw new Error(`At ${width}px, ${category} did not show suggestions for “${draft}” (${form}).`, { cause: error });
      });
      const options = questions.getByRole('option');
      assert.match(await options.first().innerText(), expected);
      assert.ok((await options.count()) <= 5);
      assert.equal(await addresses.count(), 0);
    }
    await typeIn('NYC laws', 'super bowl');
    assert.equal(await page.getByRole('listbox').count(), 0);
    await typeIn('NYC laws', 'landlord heat');
    if (!mobile) {
      await prompt.press('ArrowUp');
      assert.equal(await prompt.getAttribute('aria-activedescendant'), await questions.getByRole('option').last().getAttribute('id'));
      await prompt.press('Tab');
      await questions.waitFor({ state: 'hidden' });
      await prompt.focus();
      await prompt.press('Escape');
      await questions.waitFor({ state: 'hidden' });
      assert.equal(await prompt.inputValue(), 'landlord heat');
      assert.equal(await prompt.getAttribute('aria-activedescendant'), null);
    }

    await typeIn('Find food', 'food bank saturday');
    const pantry = questions.getByRole('option', { name: 'Which food pantries near [NYC address] serve on Saturdays?', exact: true });
    await choose(questions, pantry);
    assert.equal(await prompt.inputValue(), 'Which food pantries near [NYC address] serve on Saturdays?');
    assert.equal(await prompt.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), '[NYC address]');
    assert.equal(await page.getByRole('listbox').count(), 0);
    assert.equal(await page.locator('.conversation-reply').count(), 0, 'Choosing a question fills the draft');
    await page.getByRole('button', { name: 'Find food sites', exact: true })[action]();
    assert.equal(await prompt.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), '[NYC address]');
    assert.equal(await page.locator('.conversation-reply').count(), 0, 'An empty address slot stays in the composer');
    assert.equal(requests.length, beforeCatalog, 'Question matching and template selection must work offline without requests');

    await context.setOffline(false);
    await page.keyboard.insertText('360 Adams St');
    const address = addresses.getByRole('option', { name: /360 Adams St.*Brooklyn 11201/ });
    await choose(addresses, address);
    assert.equal(await prompt.inputValue(), 'Which food pantries near 360 Adams St, Brooklyn 11201 serve on Saturdays?');
    await page.getByRole('button', { name: 'Find food sites', exact: true })[action]();
    const food = page.getByRole('region', { name: 'Food help near you' });
    await food.getByText('3 sites match the published schedule', { exact: true }).waitFor();
    await food.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    await food.getByText(/Closest match.*NEXT STEP COMMUNITY CHURCH/).waitFor();
    await food.getByRole('button', { name: 'New question', exact: true })[action]();

    await typeIn('NYC laws', 'landlord heat');
    const heating = questions.getByRole('option', { name: 'How warm does my landlord have to keep my apartment in winter?', exact: true });
    await choose(questions, heating);
    assert.equal(await page.locator('.conversation-reply').count(), 0);
    if (mobile) await page.getByRole('button', { name: 'Search laws', exact: true }).tap();
    else await prompt.press('Enter');
    const law = page.getByRole('region', { name: 'Rule summary' });
    await law.getByText(/68°F/).first().waitFor();
    await law.getByRole('button', { name: /Read.*27-2029/ }).first().waitFor();
    assert.equal(requests.filter(({ url }) => /^\/assets\/search\.worker-/.test(url.pathname)).length, 1);
    assert.deepEqual(errors, []);

    const manifest = requests.filter(request => request.url.pathname === '/addresses/manifest.json');
    assert.equal(manifest.length, 1);
    for (const { url, headers, method, body } of requests) {
      assert.equal(url.origin, origin);
      assert.match(url.pathname, assetPath);
      assert.equal(url.search, '');
      assert.equal(method, 'GET');
      assert.equal(body, null);
      assert.doesNotMatch(`${decodeURIComponent(url.href)} ${JSON.stringify(headers)}`,
        /360 Adams St|11201|73\.9892|40\.6939|landlord heat|food bank saturday|which food pantries/i);
    }
    console.log(JSON.stringify({ width, input: mobile ? 'touch' : 'keyboard', topics: drafts.length, catalogRequests: 0,
      totalRequests: requests.length, addressManifests: manifest.length, foodMatches: 3, heatCitation: '27-2029' }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4198', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', text => { if (text.toString().includes(origin)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  console.log(`Chromium ${browser.version()}`);
  for (const width of [1440, 390, 320]) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
