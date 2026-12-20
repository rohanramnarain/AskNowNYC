// Run after npm run build. Add --sources for real HPD and NYC311 document requests.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const origin = process.argv.includes('--live') ? 'https://asknownyc.web.app' : 'http://127.0.0.1:4293';
const sources = [
  ['https://home4.nyc.gov/site/hpd/services-and-information/broadband-development-projects.page', /Neighborhood Internet.*New York Public Library.*GetConnected@hpd\.nyc\.gov/is],
  ['https://portal.311.nyc.gov/article/?kanumber=KA-03670', /AskNYPL.*917\D+275-6975/is],
];
const question = 'Where can I read the privacy policy that applies to Neighborhood Internet in my building?';
const privateText = /post[ +]ave|101.post|10034|apt.?5b|neighborhood.internet|privacy.policy|my.building|liberty.link/i;
const paths = new Set(['/', '/favicon.ico', ...(await readdir('dist/assets')).map(asset => '/assets/' + asset)]);
const input = page => page.getByRole('textbox', { name: 'Your question' });
const reply = page => page.getByRole('region', { name: 'Neighborhood Internet privacy' });
const button = (root, name) => root.getByRole('button', { name, exact: true });

async function verify(browser, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 };
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  context.setDefaultTimeout(15_000);
  const activate = control => mobile ? control.tap() : control.press('Enter');
  const errors = [];
  const downloads = [];
  const opened = [];
  let source;
  try {
    // Capture the exact payloads without touching the system clipboard, mail app or share sheet.
    await context.addInitScript(touch => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async text => { window.copied = text; },
      } });
      Object.defineProperty(navigator, 'share', { value: touch ? async data => { window.shared = data; } : undefined });
      if (touch) Object.defineProperty(navigator, 'canShare', { value: () => true });
    }, mobile);
    context.on('page', tab => tab.on('pageerror', error => {
      if (tab.url().startsWith(origin)) errors.push(error.message);
    }));
    await context.route('**/*', async route => {
      const req = route.request();
      const url = new URL(req.url());
      const headers = await req.allHeaders();
      const safe = req.method() === 'GET' && req.postData() === null
        && !privateText.test(decodeURIComponent(url.href) + JSON.stringify(headers));
      if (safe && source === url.href && req.isNavigationRequest() && !headers.referer) {
        opened.push(source);
        return route.continue();
      }
      // Block third-party subresources on the two independently operated pages.
      if (source && !req.isNavigationRequest() && req.frame().page() !== page) return route.abort();
      if (!safe || url.origin !== origin || url.search || !paths.has(url.pathname)) {
        errors.push('Unexpected request to ' + url.origin + url.pathname);
        return route.abort();
      }
      downloads.push(url.pathname);
      return route.continue();
    });
    const page = await context.newPage();
    assert.equal((await page.goto(origin)).status(), 200);
    const result = reply(page);
    const reset = () => activate(button(result, 'New question'));
    async function checkAnswer(tab) {
      const panel = reply(tab);
      await button(panel, 'Copy request').waitFor();
      const text = await panel.innerText();
      assert.match(text, /couldn’t verify which privacy policy covers your building/);
      assert.match(text, /building manager.*HPD’s Broadband team/s);
      assert.match(text, /New York Public Library operates Neighborhood Internet/);
      assert.doesNotMatch(text, /§|Post Ave|10034|5B|EquityNYC|Legal sources/);
      assert.deepEqual(await panel.locator('a').evaluateAll(links => links.map(link => link.href)), [
        'mailto:GetConnected@hpd.nyc.gov', 'tel:+19172756975', ...sources.map(([url]) => url),
      ]);
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    async function ask(text) {
      await input(page).fill(text);
      await activate(button(page, 'Find privacy contacts'));
      await checkAnswer(page);
      assert.equal(await input(page).inputValue(), text);
    }
    await ask(question);
    await reset();
    await activate(button(page, 'NYC laws'));
    await ask(question);
    await reset();
    await input(page).fill('Liberty Link priv');
    const option = page.getByRole('option', { name: question });
    await option.waitFor();
    if (mobile) await option.tap();
    else {
      await input(page).press('ArrowDown');
      await input(page).press('Enter');
    }
    assert.equal(await input(page).inputValue(), question);
    await activate(button(page, 'Find privacy contacts'));
    await checkAnswer(page);
    await reset();
    await ask('Where can I get the Neighborhood Internet privacy policy at 101 Post Ave, Manhattan 10034, Apt 5B?');
    await activate(button(result, 'Copy request'));
    await result.getByText('Request copied.').waitFor();
    const message = await page.evaluate(() => window.copied);
    assert.equal(message, await result.locator('blockquote').innerText());
    assert.match(message, /current privacy policy and terms of service.*effective dates/);
    await activate(button(result, 'Share'));
    const link = new URL(await page.evaluate(touch => touch ? window.shared.url : window.copied, mobile));
    assert.equal(link.origin, origin);
    assert.equal(link.pathname + link.search, '/');
    assert.deepEqual(JSON.parse(decodeURIComponent(link.hash.split('=')[1])), { area: 'neighborhood-data', question });
    const recipient = await context.newPage();
    await recipient.goto(link.href);
    await checkAnswer(recipient);
    assert.equal(await input(recipient).inputValue(), question);
    await recipient.close();

    for (const [url, evidence] of sources) {
      const anchor = result.locator('a[href="' + url + '"]');
      assert.equal(await anchor.getAttribute('rel'), 'noreferrer');
      assert.equal(await anchor.getAttribute('target'), '_blank');
      if (!process.argv.includes('--sources')) continue;
      source = url;
      const [popup, response] = await Promise.all([page.waitForEvent('popup'),
        context.waitForEvent('response', res => res.request().isNavigationRequest() && res.url() === url), activate(anchor)]);
      assert.equal(response.status(), 200);
      await popup.waitForLoadState('domcontentloaded');
      assert.match(await popup.locator('body').textContent(), evidence);
      await popup.close();
      source = undefined;
    }
    await reset();
    await context.setOffline(true);
    const before = downloads.length;
    await ask(question);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await activate(button(result, 'Copy request'));
    await result.getByText(/copy it manually/).waitFor();
    assert.equal(downloads.length, before);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ viewport, mobile, opened, fixedFiles: downloads.length, offlineRequests: 0,
      checks: 'default, laws, autocomplete, typed address, copy, shared replay, offline and manual copy' }));
  } finally {
    await context.close();
  }
}

const server = origin.startsWith('http:') && spawn(process.execPath,
  ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4293', '--strictPort'],
  { stdio: ['ignore', 'pipe', 'inherit'] });
let browser;
try {
  if (server) await new Promise((ready, fail) => {
    const timer = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
    server.stdout.on('data', output => {
      if (output.toString().includes(origin)) { clearTimeout(timer); ready(); }
    });
    server.once('exit', code => { clearTimeout(timer); fail(new Error('Preview exited ' + code)); });
  });
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME || undefined,
    args: ['--disable-background-networking'] });
  console.log('Chromium ' + browser.version());
  for (const mobile of [false, true]) await verify(browser, mobile);
} finally {
  await browser?.close();
  if (server) server.kill();
}
