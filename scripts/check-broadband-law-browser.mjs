import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4289';
const live = process.argv.includes('--live');
const origin = live ? 'https://asknownyc.web.app' : local;
const source = 'https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCadmin/0-0-0-231705';
const enacted = 'https://legistar.council.nyc.gov/LegislationDetail.aspx?GUID=1796A95A-4157-4070-A45C-3281D9637135&ID=7029043&Options=ID%7CText%7C&Search=1122';
const review = await readFile(new URL('../evaluation/b3/broadband-plan-independent-case-2026-12-19.md', import.meta.url), 'utf8');
const question = review.match(/^\*\*Exact question\*\*\s+> ([^\n]+)/m)?.[1];
assert.ok(question, 'The frozen review question is missing');
const surveillanceQuestion = 'Does NYC’s broadband plan law ban all City surveillance?';
const surveillanceClaims = [/preliminary, master, and updated.*consider, facilitate, or promote.*agencies uninvolved.*no blanket citywide surveillance ban/,
  /broadband service or network infrastructure.*video and data surveillance.*user data/];
const surveillanceCitations = [['(h)', /shall consider, facilitate, or otherwise promote/],
  ['(a)', /includes video surveillance or data surveillance/]];
const manifest = JSON.parse(await readFile(new URL('../dist/data/manifest.json', import.meta.url), 'utf8'));
const homepage = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
const expectedBundle = homepage.match(/<script type="module"[^>]* src="([^"]+)"/)?.[1];
assert.ok(expectedBundle, 'The build must include the home bundle');
const assets = await readdir(new URL('../dist/assets/', import.meta.url));
const files = new Set(['/', '/favicon.ico', '/data/manifest.json', '/data/' + manifest.passages, '/data/' + manifest.catalog,
  ...assets.map(asset => '/assets/' + asset)]);

async function verify(browser, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 };
  const activate = mobile ? 'tap' : 'click';
  const context = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, serviceWorkers: 'block' });
  const requests = [];
  const sourceRequests = [];
  const blocked = [];
  const errors = [];
  let openingSource = false;
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
    });
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = await request.allHeaders();
      const privateWords = /neighborhood.internet|my.building|broadband.plan|data.policies|city.surveillance|secondary.uses/i;
      if (openingSource && request.isNavigationRequest() && url.href === enacted && request.method() === 'GET'
        && request.postData() === null && !headers.referer && !privateWords.test(JSON.stringify(headers))) {
        sourceRequests.push(url.href);
        return route.continue();
      }
      if (openingSource && !request.isNavigationRequest() && request.frame().page() !== page) return route.abort();
      if (url.origin !== origin || url.search || !files.has(url.pathname) || request.method() !== 'GET' || request.postData() !== null
        || privateWords.test(decodeURIComponent(url.href) + JSON.stringify(headers))) {
        blocked.push(url.href);
        return route.abort();
      }
      requests.push(url.pathname);
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', error => errors.push(error.message));
    assert.equal((await page.goto(origin))?.status(), 200);
    const bundle = await page.locator('script[type="module"][src]').getAttribute('src');
    assert.equal(bundle, expectedBundle);
    const form = page.locator('form.query');
    const input = form.getByRole('textbox', { name: 'Your question' });
    const submit = form.locator('button[type="submit"]');
    const reply = page.locator('.composer > .conversation-reply').first();
    const heading = reply.getByRole('heading', { level: 2 });

    async function ask(text, button) {
      await input.fill(text);
      assert.equal(await input.inputValue(), text);
      assert.equal((await submit.innerText()).trim(), button);
      await submit[activate]();
      await reply.getByRole('button', { name: 'New question', exact: true }).waitFor();
    }

    async function checkAnswer(claims, provisions, openPublisher = false) {
      assert.equal(await heading.innerText(), 'Rule summary');
      const points = reply.locator('.answer-point');
      const answer = await points.allInnerTexts();
      assert.equal(answer.length, claims.length);
      const citations = [];
      for (const [index, [subdivision, evidence]] of provisions.entries()) {
        assert.match(answer[index], claims[index]);
        const control = points.nth(index).getByRole('button');
        const reference = `NYC Admin. Code § 23-314 ${subdivision}`;
        assert.equal(await control.innerText(), reference);
        const sourceId = await control.getAttribute('aria-controls');
        await control[activate]();
        const card = reply.locator(`#${sourceId}`);
        const quote = await card.locator('mark').innerText();
        assert.match(quote, evidence);
        const link = card.getByRole('link', { name: 'Open legal reference' });
        assert.equal(await link.getAttribute('href'), source);
        assert.equal(await link.getAttribute('rel'), 'noreferrer');
        const enactedLink = card.getByRole('link', { name: 'Read enacted law at NYC Council' });
        assert.equal(await enactedLink.getAttribute('href'), enacted);
        assert.equal(await enactedLink.getAttribute('rel'), 'noreferrer');
        if (openPublisher) {
          openingSource = true;
          const [popup, response] = await Promise.all([
            page.waitForEvent('popup'),
            context.waitForEvent('response', { predicate: result => result.url() === enacted && result.request().isNavigationRequest(), timeout: 15_000 }),
            enactedLink[activate](),
          ]);
          assert.equal(response.status(), 200);
          await popup.waitForLoadState('domcontentloaded');
          assert.match((await popup.locator('body').textContent()).replace(/\s+/g, ' '), evidence);
          await popup.close();
          openingSource = false;
        }
        citations.push({ reference, passageId: sourceId.slice(7), quote, source, enacted });
        await card.getByRole('button', { name: 'Back to answer' })[activate]();
      }
      return { answer, citations };
    }

    async function checkDisclosure(openPublisher = false) {
      await ask(question, 'Search laws');
      assert.match(await reply.locator('.result-state').innerText(), /Keyword matches/);
      const result = await checkAnswer([
        /preliminary broadband plan must include information about each internet provider’s usage policies/,
        /^The final internet master plan must also describe each provider’s usage policies\.\s*NYC Admin\. Code § 23-314 \(e\)$/,
      ], [['(b)(9)', /usage policies of each internet service provider/],
        ['(e)', /including the recommendations as set forth in paragraphs 1 through 13 of subdivision b/]], openPublisher);
      const scopeNote = await reply.locator('.answer-content > .answer-point:nth-of-type(2) + .inline-note').innerText();
      assert.equal(scopeNote, 'Neither provision tells you what your provider actually logs, keeps, or shares.');
      return { ...result, scopeNote };
    }

    await form.getByRole('button', { name: 'NYC laws', exact: true })[activate]();
    const disclosure = await checkDisclosure(live);
    await ask(surveillanceQuestion, 'Search laws');
    const restriction = await checkAnswer(surveillanceClaims, surveillanceCitations, live);
    assert.equal(await reply.locator('.answer-content .inline-note').count(), 0);
    await ask('What do § 23-314(a) and (h) actually limit?', 'Search laws');
    await checkAnswer(surveillanceClaims, surveillanceCitations);
    const fixedRequests = [...requests];

    await ask('NYC Administrative Code § 23-314(b)(9)', 'Search laws');
    assert.equal(await heading.innerText(), 'Citation lookup');
    assert.equal(await reply.locator('.source-citation').first().innerText(), disclosure.citations[0].reference);
    await ask('Does NYC’s broadband plan tell me what my provider actually keeps or shares?', 'Search laws');
    assert.ok(['Legal sources', 'More information needed'].includes(await heading.innerText()));
    assert.equal(await reply.locator('.answer-point').count(), 0);
    await ask('What percentage of NYC households had broadband access in 2024?', 'Check neighborhood data');
    await reply.getByRole('heading', { name: 'Broadband access', exact: true }).waitFor();
    assert.match(await reply.innerText(), /92\.8%/);
    const warmedRequests = requests.length;
    await context.setOffline(true);
    assert.deepEqual(await checkDisclosure(), disclosure);
    await ask('Can the City’s broadband plan promote police video surveillance?', 'Search laws');
    await checkAnswer(surveillanceClaims, surveillanceCitations);
    assert.equal(requests.length, warmedRequests);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(blocked, []);
    assert.deepEqual(errors, []);
    assert.deepEqual(sourceRequests, live ? Array(4).fill(enacted) : []);
    console.log(JSON.stringify({ origin, viewport, mobile, bundle, corpus: manifest.version, disclosure, restriction, fixedRequests,
      allRequests: requests.length, sourceNavigations: sourceRequests.length, otherExternalRequests: 0, offlineRequests: 0,
      controls: 'shared subdivision reference, exact citation, withheld provider claim, 92.8% citywide' }));
    return { disclosure, restriction };
  } finally {
    await context.close();
  }
}

const server = live ? undefined : spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4289', '--strictPort'],
  { stdio: ['ignore', 'pipe', 'inherit'] });
let browser;
try {
  if (server) await new Promise((ready, fail) => {
    const timeout = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
    server.stdout.on('data', output => {
      if (output.toString().includes(origin)) { clearTimeout(timeout); ready(); }
    });
    server.once('exit', code => { clearTimeout(timeout); fail(new Error(`Preview exited ${code}`)); });
  });
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME || undefined,
    args: ['--disable-background-networking'] });
  console.log(`Chromium ${browser.version()}`);
  const desktop = await verify(browser, false);
  const mobile = await verify(browser, true);
  assert.deepEqual(mobile, desktop);
} finally {
  await browser?.close();
  server?.kill();
}
