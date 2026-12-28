import { observeRequests, offlineDataRequests } from './browser-request-audit.mjs';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dist = process.env.ASKNOWNYC_TEST_DIST ?? 'dist';
const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4198';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const shipped = new Set(['/', ...readdirSync(dist, { recursive: true }).map(file => '/' + file)]);

const drafts = [
  ['NYC laws', 'landlord heat', /landlord.*winter/i],
  ['Around your block', 'dining', /outdoor dining licenses/i],
  ['District maps', 'police prec', /police precinct/i],
  ['Outdoor heat', 'hottest historical', /how hot/i],
  ['BikeStat', 'e-bike tickets', /e-bike (?:tickets|summonses)/i],
  ['Find food', 'food bank saturday', /pantries.*saturdays/i],
  ['Find food', 'despensa solicitud', /SNAP/i],
  ['Street trees', 'tree species', /street trees/i],
  ['Playgrounds', 'wheelchair bathrooms', /accessible restrooms/i],
  ['Find public restrooms', 'changing table', /changing table/i],
  ['Find free Wi-Fi', 'wireless hotspot', /wi-fi|linknyc/i],
  ['Find step-free stations', 'subway no stairs', /step-free/i],
  ['Restaurant inspection grades', 'pending inspection', /pending grade/i],
  ['Find Open Streets', 'car free', /open streets|car-free streets/i],
  ['Public hearings', 'city record', /public hearings/i],
  ['Traffic crashes near you', 'cyclist collisions', /cyclist/i],
  ['Find a public computer', 'library desktop', /public computer/i],
  ['Park projects', 'parks reconstruction', /park projects/i],
  ['Trash and recycling pickup', 'garbage schedule', /trash and recycling pickup/i],
  ['Rain gardens near you', 'constructed bioswales', /rain gardens/i],
  ['Stormwater flooding', 'stormwater', /stormwater map/i],
  ['Neighborhood data and job training', 'broadband adoption', /broadband access/i],
  ['NYC laws', '311 re', /311 requests/i],
  ['NYC laws', 'community board budg', /adopted budget/i],
];

const civicCases = [
  { draft: 'Department of Housing Preservation and Development violations', address: '101 Post Ave, Manhattan 10034',
    option: /open housing violations|open HPD violations/i, button: 'Check building records', region: 'Building records',
    text: /25 open/, source: 'hpdonline.nyc.gov' },
  { draft: 'Department of Buildings variance permits on November 28, 2026', address: '360 Adams St, Brooklyn 11201',
    option: /November 28, 2026.*\[NYC address\]/, button: 'Check permits', region: 'After-hours construction',
    text: /DOB record B5770017/, source: 'ahv_permit_number=B5770017' },
  { draft: 'NYC311 count for Brooklyn CB 4 in October 2026', option: /311 requests.*October 2026/i,
    button: 'Check 311 count', region: 'District 311 activity', text: /5,143 311 service requests/, source: 'boardstat/district.html' },
  { draft: 'CB 4 budget for FY2027', option: /adopted budget.*Community Board 4.*FY2027/i,
    button: 'Check adopted budget', region: 'Community board budget', text: /\$349,003 adopted budget/, source: 'boards.html#board=474', board: true },
  { draft: 'Restl funding', direct: 'Restler funding', option: /Lincoln Restler.*District 33/,
    button: 'Find Council awards', region: 'Council funding in your district', text: /adopted designations.*Council District 33/i, source: 'Schedule-C-Final-3.pdf' },
  { draft: 'Which district does Restl represent?', direct: 'Which district does Lincoln Restler represent?', option: /Lincoln Restler.*District 33/,
    button: 'Show districts', region: 'District map', text: /Council District 33/, source: '872g-cjhh' },
  { draft: 'NYPD MVCs cyclists injured', address: '360 Adams St, Brooklyn 11201',
    direct: 'How many cyclists were injured in NYPD MVCs near 360 Adams St, Brooklyn 11201 in 2025?',
    option: /cyclists injured.*2025/, button: 'Find traffic crashes', region: 'Traffic crashes near you',
    text: /32 reported crashes/, metric: /^34 cyclists injured$/, source: 'h9gi-nx95' },
  { draft: 'ped injury MVCs', address: '360 Adams St, Brooklyn 11201', direct: 'Show ped injury MVCs near 360 Adams St, Brooklyn 11201 in 2025',
    option: /pedestrians injured.*2025/, button: 'Find traffic crashes', region: 'Traffic crashes near you',
    text: /reported crashes with pedestrian injuries/, metric: /^\d+ pedestrians injured$/, source: 'h9gi-nx95' },
  { draft: 'ISP policies LL 153 of 2025', direct: 'What must LL 153 of 2025 say about my ISP’s policies?',
    option: /What must NYC.*usage policies/, button: 'Search laws', region: 'Rule summary', text: /preliminary broadband plan must include/,
    citations: ['(b)(9)', '(e)'] },
  { draft: 'Liberty Link surveillance', direct: 'Can NYC’s Liberty Link broadband plan promote surveillance?',
    option: /Does NYC.*ban all City surveillance/, button: 'Search laws', region: 'Rule summary', text: /no blanket citywide surveillance ban/,
    citations: ['(h)', '(a)'] },
  { draft: 'Link kiosk', address: '360 Adams St, Brooklyn 11201', direct: 'Where is a free Link kiosk near 360 Adams St, Brooklyn 11201?',
    option: /LinkNYC kiosks/, button: 'Find Wi-Fi', region: 'Find free Wi-Fi', text: /280 Cadman Plaza West/, source: 'link.nyc/find-a-link' },
  { draft: 'DBN 15K261 funding', school: true, direct: 'How much funding did DBN 15K261 get in 2024–25?',
    option: /15K261/, button: 'Check neighborhood data', region: 'Public school funding', text: /\$6,662,318/,
    source: 'infohub.nyced.org' },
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
    const finishAudit = observeRequests(context, requests);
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
      const top = categories.getByRole('button', { name: category, exact: true });
      if (await top.count()) await top[action]();
      else {
        await firstCategory[action]();
        await page.getByRole('group', { name: 'Around your block tools' }).getByRole('button', { name: category, exact: true })[action]();
      }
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
    await page.waitForFunction(() => navigator.onLine);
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

    const playgrounds = page.getByRole('region', { name: 'Playgrounds near you' });
    const playgroundButton = page.getByRole('button', { name: 'Find playgrounds', exact: true });
    const restroomFilter = playgrounds.getByRole('checkbox', { name: 'Wheelchair-accessible restroom', exact: true });
    const playFilter = playgrounds.getByRole('checkbox', { name: 'Wheelchair-accessible play', exact: true });
    const playgroundDraft = 'wheelchair bathrooms';
    const playgroundQuery = `${playgroundDraft} near 360 Adams St, Brooklyn 11201`;
    async function checkPlaygrounds() {
      await restroomFilter.waitFor({ timeout: 3500 }).catch(async error => {
        throw new Error('Playground filters missing: ' + (await page.locator('.conversation-reply').allInnerTexts()).join('').slice(0, 180)
          + ' after ' + requests.slice(-3).map(r => r.url.pathname).join(', '), { cause: error });
      });
      assert.equal(await restroomFilter.isChecked(), true);
      assert.equal(await playFilter.isChecked(), false);
      await playgrounds.locator('.local-marker').first().waitFor({ state: 'attached' });
      const count = await playgrounds.locator('.playground-count').innerText();
      assert.match(count, /[1-9]\d* match(?:es)? · Closest is/);
      assert.match(await playgrounds.getByRole('link', { name: /NYC Open Data/ }).first().getAttribute('href'), /data\.cityofnewyork\.us/);
      await playgrounds.getByRole('button', { name: 'New question' })[action]();
      return count;
    }

    await typeIn('Playgrounds', playgroundDraft);
    const playgroundSuggestion = questions.getByRole('option', { name: 'Which playgrounds with wheelchair-accessible restrooms are near [NYC address]?', exact: true });
    await choose(questions, playgroundSuggestion);
    await page.keyboard.insertText('360 Adams St');
    await choose(addresses, address);
    await playgroundButton[action]();
    const playgroundResult = await checkPlaygrounds();

    const beforeReplay = requests.length;
    await context.setOffline(true);
    await typeIn('Playgrounds', playgroundQuery);
    await playgroundButton[action]();
    assert.equal(await checkPlaygrounds(), playgroundResult);
    assert.deepEqual(offlineDataRequests(requests, beforeReplay), [], 'A warmed direct playground lookup should make no requests offline');
    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine);

    await typeIn('Around your block', playgroundDraft);
    await checkActiveMenu(questions);
    const accessibleOptions = await questions.getByRole('option').allTextContents();
    assert.equal(accessibleOptions.length, 2);
    assert.match(accessibleOptions[0], /playgrounds.*accessible restrooms/i);
    assert.match(accessibleOptions[1], /accessible public restrooms/i);
    await prompt.fill(playgroundQuery);
    await page.getByRole('button', { name: 'Choose a tool', exact: true })[action]();
    const intent = page.getByRole('region', { name: 'One more detail' });
    await intent.getByText('Do you want playgrounds with accessible restrooms or any accessible public restroom?').waitFor();
    await intent.getByRole('button', { name: 'Playgrounds near you' }).waitFor();
    await intent.getByRole('button', { name: 'Find public restrooms' })[action]();
    const publicRestrooms = page.getByRole('region', { name: 'Find public restrooms' });
    await publicRestrooms.getByText(/Closest listed restroom is/).waitFor();
    assert.equal(await publicRestrooms.getByRole('checkbox', { name: /wheelchair/i }).isChecked(), true);
    await publicRestrooms.getByRole('button', { name: 'New question' })[action]();

    async function checkCivicResult(sample) {
      const composer = prompt.locator('xpath=ancestor::form');
      await composer.getByRole('button', { name: sample.button, exact: true })[action]();
      if (sample.board) {
        const clarification = page.getByRole('region', { name: 'One more detail' });
        await clarification.getByText(/Include the borough and board number/).waitFor();
        await clarification.getByRole('textbox', { name: 'Community board' }).fill('Brooklyn CB 4');
        await clarification.getByRole('button', { name: sample.button, exact: true })[action]();
      }
      const result = page.getByRole('region', { name: sample.region, exact: true });
      const text = await result.getByText(sample.text).first().innerText();
      const metric = sample.metric ? await result.getByText(sample.metric).first().innerText() : '';
      if (sample.source) await result.locator(`a[href*="${sample.source}"]`).first().waitFor({ state: 'attached' });
      if (sample.citations) {
        const buttons = result.locator('.answer-content .citation-button');
        assert.deepEqual(await buttons.allInnerTexts(), sample.citations.map(subdivision => `NYC Admin. Code § 23-314 ${subdivision}`));
        for (const citation of await buttons.all()) {
          const source = await citation.getAttribute('aria-controls');
          await citation[action]();
          const card = result.locator(`#${source}`);
          await card.locator('mark').waitFor();
          await card.getByRole('button', { name: 'Back to answer' })[action]();
        }
      }
      await result.getByRole('button', { name: 'New question' })[action]();
      return [text, metric];
    }

    const fromSuggestions = [];
    for (const sample of civicCases) {
      await typeIn('Around your block', sample.draft);
      const menu = sample.school ? page.getByRole('listbox', { name: 'Matching NYC schools' }) : questions;
      await choose(menu, menu.getByRole('option', { name: sample.option }).first());
      if (sample.address) {
        const street = sample.address.split(',')[0];
        await page.keyboard.insertText(street);
        await choose(addresses, addresses.getByRole('option', { name: new RegExp(street) }).first());
      }
      fromSuggestions.push(await checkCivicResult(sample));
    }

    const beforeCivicReplay = requests.length;
    await context.setOffline(true);
    for (const [index, sample] of civicCases.entries()) {
      const direct = sample.direct ?? `${sample.draft}${sample.address ? ` near ${sample.address}` : ''}`;
      await typeIn('Around your block', direct);
      assert.deepEqual(await checkCivicResult(sample), fromSuggestions[index], sample.draft);
    }
    await typeIn('Around your block', 'Sanchez funding');
    await checkActiveMenu(questions);
    assert.deepEqual((await questions.getByRole('option').allTextContents()).map(label => label.match(/District (\d+)/)?.[1]), ['14', '17']);
    await page.getByRole('button', { name: 'Find Council awards', exact: true })[action]();
    const ambiguousMember = page.getByRole('region', { name: 'Council funding in your district' });
    await ambiguousMember.getByText(/Which Council member.*Pierina Ana Sanchez.*Justin Sanchez/).waitFor();
    await ambiguousMember.getByRole('button', { name: 'New question' })[action]();
    await typeIn('Around your block', 'DSNY organics collection');
    await questions.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Check pickup', exact: true })[action]();
    const organics = page.getByRole('region', { name: 'Trash and recycling pickup', exact: true });
    await organics.getByText(/Check the official DSNY address lookup for compost and organics pickup/).waitFor();
    await organics.getByRole('link', { name: 'Check your address with DSNY' }).waitFor();
    await organics.getByRole('button', { name: 'New question' })[action]();
    assert.deepEqual(offlineDataRequests(requests, beforeCivicReplay), [], 'Warmed civic lookups should make no requests offline');
    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine);

    await typeIn('NYC laws', 'landlord heat');
    const heating = questions.getByRole('option', { name: 'How warm does my landlord have to keep my apartment in winter?', exact: true });
    await choose(questions, heating);
    assert.equal(await page.locator('.conversation-reply').count(), 0);
    if (mobile) await page.getByRole('button', { name: 'Search laws', exact: true }).tap();
    else await prompt.press('Enter');
    const law = page.getByRole('region', { name: 'Rule summary' });
    await law.getByText(/68°F/).first().waitFor().catch(async error => {
      throw new Error('After tapping search at ' + width + 'px: ' + (await page.locator('.conversation-reply').allInnerTexts()).join('').slice(0, 250), { cause: error });
    });
    await law.getByRole('button', { name: /Read.*27-2029/ }).first().waitFor();
    assert.ok(requests.some(({ url }) => /^\/assets\/search\.worker-/.test(url.pathname)));
    assert.deepEqual(errors, []);

    const manifest = requests.filter(request => request.url.pathname === '/addresses/manifest.json');
    assert.ok(manifest.length >= 1);
    await finishAudit();
    for (const { url, headers, method, body } of requests) {
      assert.equal(url.origin, origin);
      assert.ok(shipped.has(url.pathname), url.pathname);
      assert.equal(url.search, '');
      assert.equal(method, 'GET');
      assert.equal(body, null);
      assert.doesNotMatch(`${decodeURIComponent(url.href)} ${JSON.stringify(headers)}`,
        /360 Adams St|101 Post Ave|11201|10034|73\.9892|40\.6939|landlord heat|food bank saturday|which food pantries|wheelchair bathrooms|311 count|restler funding|ped injury|liberty link|isp policies|nypd mvcs/i);
    }
    console.log(JSON.stringify({ width, input: mobile ? 'touch' : 'keyboard', topics: drafts.length, catalogRequests: 0,
      totalRequests: requests.length, addressManifests: manifest.length, foodMatches: 3, heatCitation: '27-2029',
      playgroundResult, accessibleOptions: accessibleOptions.length, offlinePlaygroundRequests: 0, civicCases: civicCases.length, offlineCivicRequests: 0 }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', dist, '--host', '127.0.0.1', '--port', '4198', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', text => { if (text.toString().includes(origin)) { clearTimeout(timeout); ready(); } });
      server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  console.log(`Chromium ${browser.version()}`);
  for (const width of (process.env.ASKNOWNYC_AUDIT_WIDTH ?? '1440,390,320').split(',').map(Number)) await check(browser, width);
} finally {
  await browser?.close();
  server?.kill();
}
