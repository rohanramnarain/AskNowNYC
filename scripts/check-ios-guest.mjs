import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { webkit, devices } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const origin = 'https://asknownyc-bundle.test';
const bundleDir = resolve('.cache/ios-dist');
const contentTypes = {
  '.html': 'text/html', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.css': 'text/css', '.json': 'application/json', '.gz': 'application/gzip',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.png': 'image/png',
  '.csv': 'text/csv', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
};
const address = /360 Adams St.*Brooklyn/i;
const heat = 'It’s 60°F in my apartment at midnight in January. Does it matter that it’s warm outside?';
const playground = 'Find playgrounds near 360 Adams St, Brooklyn';
const browser = await webkit.launch({ headless: true });

try {
  const context = await browser.newContext({ ...devices['iPhone 15'], offline: true, serviceWorkers: 'block' });
  const unexpected = [];
  const served = new Set();
  const errors = [];

  // Serve only app files, as the native bundle would, with a clean offline context.
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== 'GET' || url.search
      || !/^\/[\w./-]*$/.test(url.pathname) || url.pathname.includes('..') || request.postData()) {
      unexpected.push(request.url());
      return route.abort();
    }
    const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    try {
      const body = await readFile(bundleDir + path);
      served.add(path);
      await route.fulfill({ body, contentType: contentTypes[extname(path)] ?? 'application/octet-stream' });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      unexpected.push(path);
      await route.fulfill({ status: 404 });
    }
  });

  await context.addInitScript(() => {
    window.guestTest = { shares: [], cancel: false, copies: [] };
    Object.defineProperty(window, 'webkit', { value: { messageHandlers: { bridge: {} } }, configurable: true });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText(text) { window.guestTest.copies.push(text); return Promise.resolve(); } },
    });
    window.Capacitor = {
      PluginHeaders: [
        { name: 'Share', methods: [{ name: 'share', rtype: 'promise' }] },
        { name: 'PhoneInputs', methods: [
          ...['locate', 'dictate', 'stopDictation', 'removeListener'].map(name => ({ name, rtype: 'promise' })),
          { name: 'addListener', rtype: 'callback' },
        ] },
      ],
      nativeCallback(plugin, method, options, callback) {
        if (plugin === 'PhoneInputs' && method === 'addListener') window.guestTest.partial = callback;
        return '1';
      },
      nativePromise(plugin, method, options) {
        if (plugin === 'PhoneInputs') {
          if (method === 'locate') return Promise.resolve({ latitude: 40.6939, longitude: -73.98921 });
          if (method === 'dictate') return new Promise(done => {
            window.guestTest.done = done;
            window.guestTest.partial({ text: 'Which playgrounds are near me?' });
          });
          if (method === 'stopDictation') window.guestTest.done({ text: 'Which playgrounds are near me?' });
          return Promise.resolve({});
        }
        window.guestTest.shares.push({ plugin, method, options });
        return window.guestTest.cancel ? Promise.reject(new Error('Share canceled')) : Promise.resolve({});
      },
    };
  });

  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  const input = page.getByRole('textbox', { name: 'Your question' });
  const chatUrl = page.url();
  const directory = page.getByRole('region', { name: 'Browse city tools' });
  const doc = await page.evaluateHandle(() => document);
  const send = page.getByRole('button', { name: 'Ask', exact: true });
  const assertSameChat = async () => {
    assert.equal(page.url(), chatUrl);
    assert.ok(await doc.evaluate(original => original === document));
    assert.equal(await input.count(), 1);
    await directory.waitFor();
  };
  await input.waitFor();
  assert.equal(await directory.getByRole('listitem').count(), 36);
  assert.equal(await directory.locator('.phone-category').count(), 4);
  await page.getByRole('button', { name: 'My watchlist' }).tap();
  await page.getByRole('button', { name: 'Close watchlist' }).tap();
  // Type directly into the launch screen, with no category selected.
  const greyedQuestion = await input.getAttribute('placeholder');
  // WebKit can ellipsize a placeholder without reporting it as scrollable.
  // Measure its rendered lines in a separate block with the same text metrics.
  async function assertWholeQuestion(label) {
    const fit = await input.evaluate(el => {
      const block = document.createElement('div');
      const style = getComputedStyle(el);
      for (const property of ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing',
        'padding', 'border', 'box-sizing', 'direction', 'word-spacing']) {
        block.style.setProperty(property, style.getPropertyValue(property));
      }
      Object.assign(block.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere', width: style.width });
      block.textContent = (el.value || el.placeholder) + '\u200b';
      el.parentNode.appendChild(block);
      const needed = Math.round(block.getBoundingClientRect().height);
      block.remove();
      return { needed, height: Math.round(el.getBoundingClientRect().height), scroll: el.scrollHeight, visible: el.clientHeight };
    });
    assert.ok(fit.height + 1 >= fit.needed && fit.scroll <= fit.visible + 1, label + ' ' + JSON.stringify(fit));
    return fit.height;
  }
  const normalViewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 680 });
  await assertWholeQuestion('narrow iPhone placeholder');
  await page.getByRole('button', { name: 'Use suggested question' }).tap();
  assert.equal(await input.inputValue(), greyedQuestion);
  await assertWholeQuestion('accepted apartment question with clear button');
  const longDraft = 'Which playgrounds near my apartment have accessible bathrooms, seating and a step-free subway station nearby? ';
  await input.fill((longDraft.repeat(3) + '\n' + longDraft + 'What about weekends?').trim());
  const tallHeight = await assertWholeQuestion('multiline paste');
  await page.setViewportSize(normalViewport);
  await assertWholeQuestion('resized viewport');
  await page.evaluate(() => document.documentElement.style.fontSize = '125%');
  await assertWholeQuestion('larger type');
  // iOS can scale body text to roughly three times its default size.
  await page.setViewportSize({ width: 320, height: 680 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '312%';
    document.documentElement.setAttribute('data-large-chat', '');
  });
  await assertWholeQuestion('largest iOS text at 320px');
  const askBounds = await send.boundingBox();
  assert.ok(askBounds && askBounds.x >= 0 && askBounds.x + askBounds.width <= 321, JSON.stringify(askBounds));
  await page.evaluate(() => {
    document.documentElement.style.removeProperty('font-size');
    document.documentElement.removeAttribute('data-large-chat');
  });
  await page.setViewportSize(normalViewport);
  await input.fill('Heat?');
  assert.ok(await assertWholeQuestion('shortened draft') < tallHeight);
  assert.equal(await page.locator('.conversation-reply').count(), 0);
  await input.fill(heat);
  assert.equal(await page.getByRole('group', { name: 'Suggested locations' }).count(), 0);
  await send.tap();
  const answer = page.locator('.answer-content');
  await answer.getByText(/62°F/).first().waitFor();
  await page.getByText(/This is not legal advice/).first().waitFor();
  await assertSameChat();
  await answer.getByRole('button', { name: /27-2029/ }).first().tap();
  const citation = page.locator('details[open]').getByRole('link', { name: 'Open legal reference' });
  assert.match(await citation.getAttribute('href'), /^https:\/\/codelibrary\.amlegal\.com\//);
  await page.getByRole('button', { name: 'New question', exact: true }).tap();

  await directory.getByRole('button', { name: /^Browse Public spaces/i }).tap();
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Public spaces');
  await directory.getByRole('button', { name: 'Playgrounds near you', exact: true }).tap();
  assert.ok(await input.evaluate(el => document.activeElement === el));
  await assertSameChat();
  await input.fill('Find playgrounds');
  const templates = page.getByRole('list', { name: 'Suggested questions' });
  const template = templates.getByRole('button', { name: /playgrounds/i }).first();
  await template.tap();
  assert.match(await input.inputValue(), /playgrounds.+\[NYC address\]/i);
  assert.ok(await input.evaluate(el => document.activeElement === el));
  await input.fill(playground);
  const addresses = page.getByRole('list', { name: 'Matching NYC addresses' });
  const suggestion = addresses.getByRole('button', { name: address }).first();
  await suggestion.waitFor().catch(async error => {
    const form = await page.locator('form.query').innerText();
    throw new Error(`Address suggestions failed. Composer: ${form}. Requests: ${[...served].join(', ')}. Page errors: ${errors.join(', ')}.`, { cause: error });
  });
  // Sequential focus must reach suggestions without dismissing them when the input blurs.
  await input.press('Alt+Tab');
  const clear = page.getByRole('button', { name: 'Clear question' });
  assert.ok(await clear.evaluate(element => element === document.activeElement));
  await page.keyboard.press('Alt+Tab');
  assert.ok(await addresses.getByRole('button').first().evaluate(element => element === document.activeElement));
  assert.ok(await suggestion.evaluate(element => element === document.activeElement));
  await suggestion.press('Enter');
  await send.tap();
  const reply = page.getByRole('region', { name: 'Playgrounds near you' });
  await reply.getByRole('img', { name: /Playgrounds map near/ }).waitFor();
  const list = reply.getByRole('region', { name: 'Matching playgrounds' });
  const firstPlayground = list.getByRole('button', { name: 'Van Voorhees Playground', exact: true });
  await firstPlayground.press('Enter');
  assert.equal(await firstPlayground.getAttribute('aria-pressed'), 'true');
  await list.getByRole('link', { name: /NYC Parks details/ }).first().waitFor();

  await assertSameChat();
  const shareButton = reply.getByRole('button', { name: 'Share', exact: true });
  const shareLink = reply.getByRole('button', { name: 'Share link', exact: true });
  await shareButton.tap();
  await shareLink.tap();
  await page.waitForFunction(() => window.guestTest.shares.length === 1);
  const first = await page.evaluate(() => window.guestTest.shares[0]);
  assert.equal(first.plugin, 'Share');
  assert.equal(first.method, 'share');
  const publicLink = new URL(first.options.url);
  assert.equal(publicLink.origin, 'https://asknownyc.web.app');
  assert.equal(publicLink.search, '');
  assert.doesNotMatch(decodeURIComponent(publicLink.hash), /360 Adams|-73\.98921|40\.6939/);
  await reply.getByRole('checkbox', { name: 'Include the exact address or location' }).check();
  await shareLink.tap();
  await page.waitForFunction(() => window.guestTest.shares.length === 2);
  const exact = new URL(await page.evaluate(() => window.guestTest.shares[1].options.url));
  assert.equal(exact.origin, publicLink.origin);
  assert.equal(exact.search, '');
  assert.match(decodeURIComponent(exact.hash), address);

  await page.evaluate(() => { window.guestTest.cancel = true; });
  await shareLink.tap();
  await page.waitForFunction(() => window.guestTest.shares.length === 3);
  await shareLink.waitFor({ state: 'visible' });
  await page.waitForFunction(() => !document.querySelector('.share-answer-button')?.disabled);
  assert.deepEqual(await page.evaluate(() => window.guestTest.copies), []);

  await reply.getByRole('button', { name: 'New question', exact: true }).tap();
  assert.match(await input.getAttribute('placeholder'), /landlord/);
  await directory.getByRole('button', { name: 'Street trees near you', exact: true }).tap();
  await input.fill('How many street trees are near 360 Adams St, Brooklyn?');
  await page.getByRole('list', { name: 'Matching NYC addresses' }).getByRole('button', { name: address }).first().tap();
  await send.tap();
  await page.getByText(/78 confirmed street trees/).first().waitFor();

  await page.getByRole('button', { name: 'New question', exact: true }).tap();
  await page.getByRole('button', { name: 'Use my location', exact: true }).tap();
  await page.getByRole('group', { name: 'Saved place' }).getByText('Current location').waitFor();
  await page.getByRole('button', { name: 'Dictate question' }).tap();
  await page.waitForFunction(() => document.querySelector('#question').value === 'Which playgrounds are near me?');
  await page.getByRole('button', { name: 'Stop dictation' }).tap();
  assert.equal(await page.locator('.conversation-reply').count(), 0);
  await send.tap();
  await reply.getByRole('img', { name: /Playgrounds map near/ }).waitFor();
  await assertSameChat();
  await page.evaluate(() => { window.guestTest.cancel = false; });
  await reply.getByRole('button', { name: 'Share', exact: true }).tap();
  await reply.getByRole('button', { name: 'Share link', exact: true }).tap();
  await page.waitForFunction(() => window.guestTest.shares.length === 4);
  assert.doesNotMatch(decodeURIComponent(await page.evaluate(() => window.guestTest.shares[3].options.url)), /-73\.989|40\.693/);
  const benchmark = page.getByRole('link', { name: 'Search Performance', exact: true }).first();
  assert.equal(await benchmark.getAttribute('href'), '/search-performance/index.html');
  await benchmark.tap();
  await page.waitForURL(origin + '/search-performance/index.html');
  assert.deepEqual(unexpected, []);
  assert.deepEqual(errors, []);
  assert.ok(served.has('/addresses/manifest.json') && served.has('/data/manifest.json'));
  assert.ok(served.has('/playgrounds/PROVENANCE.json'));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log(`WebKit ${browser.version()}: single-screen chat, largest text layout, 36 tools, cold offline laws, keyboard navigation for address suggestions, question suggestions, playground map, street trees, simulated GPS and dictation, benchmark navigation, and native share payload checks passed. ${served.size} fixed bundled paths and no outbound requests.`);
} finally {
  await browser.close();
}
