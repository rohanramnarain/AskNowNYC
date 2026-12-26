import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const origin = process.argv[2] ? new URL(process.argv[2]).origin : 'http://127.0.0.1:4291';
const server = process.argv[2] ? undefined : await preview({ preview: { host: '127.0.0.1', port: 4291, strictPort: true } });
const privateMarker = /(?:private-guide-416|375(?:%20|[ +])+pearl|super(?:%20|[ +])+bowl)/i;

async function check(browser, width) {
  const isMobile = width < 600;
  const context = await browser.newContext({ viewport: { width, height: isMobile ? 844 : 960 },
    isMobile, hasTouch: isMobile, serviceWorkers: 'block' });
  const requests = [];
  const rejected = [];
  const errors = [];
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
    });
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const allowed = /^\/(?:$|assets\/[\w.-]+|favicon\.ico|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz))$/;
      if (url.origin !== origin || !allowed.test(url.pathname) || url.search || url.hash || request.method() !== 'GET'
        || request.postData() || privateMarker.test(request.url() + JSON.stringify(await request.allHeaders()))) {
        rejected.push(request.url());
        return route.abort();
      }
      requests.push(url.pathname);
      return route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin);
    const input = page.getByRole('textbox', { name: 'Your question' });
    const hint = page.locator('.composer-guidance');
    const shown = (kind, text) => page.locator(`.composer-guidance[data-guidance="${kind}"]`).getByText(text);
    const submit = page.locator('form.query button[type=submit]');
    assert.equal(await hint.getAttribute('role'), 'status');
    assert.equal(await hint.innerText(), '');

    await input.fill('Near 375 Pearl St');
    await shown('address', 'What would you like to know about this address?').waitFor();
    await input.fill('375 Pearl St');
    await shown('address', 'What would you like to know about this address?').waitFor();
    const address = page.getByRole('listbox', { name: 'Matching NYC addresses' })
      .getByRole('option', { name: /375 Pearl St.*Manhattan 10038/ });
    await address.waitFor();
    if (isMobile) await address.tap();
    else {
      const index = await address.evaluate(option => [...option.parentElement.children].indexOf(option));
      for (let i = 0; i <= index; i++) await input.press('ArrowDown');
      await input.press('Enter');
    }
    await shown('address', 'What would you like to know about this address?').waitFor();
    const addressDraft = await input.inputValue();
    assert.match(addressDraft, /375 Pearl St, Manhattan/);
    const question = addressDraft + ' — how much did the city pay for the HRA office lease?';
    await input.fill(question);
    await shown('matched', /Looks like Contract timeline/).waitFor();
    assert.equal((await submit.innerText()).trim(), 'Check contract timeline');
    assert.deepEqual(await input.evaluate(el => ({
      focused: document.activeElement === el, selection: el.selectionEnd, value: el.value,
    })), { focused: true, selection: question.length, value: question });

    await input.fill('how hot does it get outdoors?');
    await shown('prompt', /Which NYC street address or neighborhood/).waitFor();
    await input.fill('Accessible comfort stations near 360 Adams St');
    await shown('prompt', /Do you want playgrounds with accessible restrooms or any accessible public restroom/).waitFor();

    await input.fill('can you tell me');
    await shown('open', /Add a little more/).waitFor();
    await input.dispatchEvent('compositionstart');
    await input.fill('who won the super bowl last night private-guide-416');
    await page.waitForTimeout(800);
    assert.equal(await hint.innerText(), '');
    await input.dispatchEvent('compositionend');
    await shown('open', /No specific NYC tool matched yet/).waitFor();

    await input.fill('NYC Administrative Code § 27-2029');
    await shown('matched', /Looks like NYC laws/).waitFor();
    assert.equal((await submit.innerText()).trim(), 'Search laws');
    await input.fill('Where can I find a food pantry near 360 Adams St on Saturday?');
    await shown('matched', /Looks like Find food near you/).waitFor();
    assert.equal((await submit.innerText()).trim(), 'Find food sites');
    assert.equal(await page.locator('.conversation-reply').count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (process.env.GUIDANCE_SCREENSHOTS) {
      await page.locator('form.query').screenshot({ path: `.cache/b34/guidance-${width}.png` });
    }

    const mixedQuestion = 'Find food pantries or show public restrooms';
    const choice = page.getByRole('region', { name: 'One more detail', exact: true });
    const choicePrompt = choice.getByText('Which tool would you like to use first?', { exact: true });
    for (const activate of [() => submit[isMobile ? 'tap' : 'click'](), () => input.press('Enter')]) {
      await input.fill('');
      await input.fill(mixedQuestion);
      assert.equal((await submit.innerText()).trim(), 'Choose a tool');
      assert.equal(await input.evaluate(el => el === document.activeElement), true);
      const beforeChoice = requests.length;
      await activate();
      await choicePrompt.waitFor();
      assert.equal(await choicePrompt.evaluate(el => el === document.activeElement), true, 'Focus lands on the choice prompt');
      assert.equal(await choicePrompt.getAttribute('tabindex'), '-1');
      assert.equal(await input.inputValue(), mixedQuestion);
      await page.keyboard.press('Tab');
      assert.equal(await choice.getByRole('button', { name: 'Find food near you', exact: true })
        .evaluate(el => el === document.activeElement), true, 'The next Tab lands on the first choice');
      await page.keyboard.press('Tab');
      assert.equal(await choice.getByRole('button', { name: 'Find public restrooms', exact: true })
        .evaluate(el => el === document.activeElement), true, 'The second choice follows in the tab order');
      assert.equal(requests.length, beforeChoice, 'Showing choices does not start a lookup');
    }

    const beforeOffline = requests.length;
    await context.setOffline(true);
    await input.fill('what hours is the Open Street near 360 Adams St');
    await shown('matched', /Looks like Find Open Streets/).waitFor();
    await input.fill('Queens');
    await shown('address', /What would you like to know about this borough/).waitFor();
    assert.equal(requests.length, beforeOffline);
    assert.equal(new URL(page.url()).href, origin + '/');
    assert.doesNotMatch(await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } })), privateMarker);
    assert.deepEqual(rejected, []);
    assert.deepEqual(errors, []);
    console.log(width, 'passed address autocomplete, tool hints, choice focus and tab order, clarification, unknown, IME, layout, privacy and offline');
  } finally {
    await context.close();
  }
}

let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME || undefined });
  console.log('Headless Chrome', browser.version());
  for (const width of [1440, 390, 320]) await check(browser, width);
} finally {
  await browser?.close();
  server?.httpServer.close();
}
