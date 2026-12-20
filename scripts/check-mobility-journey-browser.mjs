import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4291';
const target = process.argv.slice(2).find(arg => !arg.startsWith('--'));
const origin = target ? new URL(target).origin : local;
const checkSources = process.argv.includes('--sources');
const address = '360 Adams St, Brooklyn 11201';
const assets = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|step-free\/(?:PROVENANCE\.json|stations-[a-f\d]{16}\.json\.gz)$|restrooms\/(?:PROVENANCE\.json|restrooms-[a-f\d]{16}\.json\.gz)$|public-seating\/(?:PROVENANCE\.json|seats-[a-f\d]{16}\.json\.gz)$)/;
const privateText = /360[ +]adams|brooklyn|11201|\b(?:40|73)\.\d{4,}|step-free stations near|public restrooms near|where can i sit/i;
const tools = {
  'step-free': { heading: 'Find step-free stations', link: 'Step-free stations', source: 'https://www.mta.info/accessibility/stations' },
  restrooms: { heading: 'Find public restrooms', link: 'Accessible restrooms', source: 'https://data.cityofnewyork.us/d/i7jb-7jku' },
  'public-seating': { heading: 'Find a place to sit', link: 'Places to sit', source: 'https://data.cityofnewyork.us/d/esmy-s8q5' },
};
const input = page => page.getByRole('textbox', { name: 'Your question' });
const nearby = page => page.getByRole('group', { name: 'Also near ' + address });
const output = (page, area) => page.getByRole('region', { name: tools[area].heading, exact: true });

async function check(browser, mobile) {
  const viewport = { width: mobile ? 390 : 1440, height: mobile ? 844 : 960 };
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  const errors = [];
  const paths = [];
  const openedSources = [];
  const sourceResponses = [];
  let expectedSource;
  const activate = button => mobile ? button.tap() : button.press('Enter');
  try {
    if (!mobile) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    await context.addInitScript(isMobile => {
      Object.defineProperty(navigator, 'share', { value: isMobile ? async ({ url }) => { window.sharedUrl = url; } : undefined });
      if (isMobile) Object.defineProperty(navigator, 'canShare', { value: () => true });
    }, mobile);
    context.on('page', page => page.on('pageerror', err => {
      if (new URL(page.url()).origin === origin) errors.push(err.message);
    }));
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const headers = await request.allHeaders();
      const safeGet = request.method() === 'GET' && request.postData() === null
        && !privateText.test(decodeURIComponent(url.href) + JSON.stringify(headers));
      if (expectedSource && request.isNavigationRequest() && url.href === expectedSource && safeGet && !headers.referer) {
        openedSources.push(url.href);
        return route.continue();
      }
      // Only the publisher document is needed. Skip scripts, images and trackers in the popup.
      if (expectedSource && !request.isNavigationRequest() && request.frame().page() !== page) return route.abort();
      if (url.origin !== origin || !assets.test(url.pathname) || url.search || !safeGet) {
        errors.push('Unexpected request: ' + url.pathname);
        return route.abort();
      }
      paths.push(url.pathname);
      return route.continue();
    });

    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    assert.ok((await page.goto(origin)).ok());
    await input(page).fill('Find step-free stations near 360 Adams St');
    const option = page.getByRole('option', { name: '360 Adams St Brooklyn 11201', exact: true });
    if (mobile) await option.tap();
    else {
      const index = await option.evaluate(el => [...el.parentElement.children].indexOf(el));
      for (let n = 0; n <= index; n++) await input(page).press('ArrowDown');
      await input(page).press('Enter');
    }
    await activate(page.getByRole('button', { name: 'Find stations', exact: true }));

    async function verify(view, area, { backed = false, combined = false } = {}) {
      const reply = output(view, area);
      await nearby(view).waitFor();
      assert.equal(await nearby(view).getByRole('button').count(), 2);
      assert.ok((await input(view).inputValue()).includes(address));
      await view.getByRole('group', { name: 'Saved place' }).getByText(address, { exact: true }).waitFor();
      if (area === 'step-free') {
        await reply.getByText('Borough Hall is the closest listed match').waitFor();
        assert.match(await reply.locator('.answer-card').innerText(), /4, 5 · Both directions/);
        if (combined) {
          await nearby(view).getByText(/Columbus Park Modular · 7 a.m. to 10 p.m. daily/).waitFor();
          await nearby(view).getByText(/Adams Street.*Seat type unknown.*Installation unverified.*212 Montague Street/).waitFor();
        } else assert.equal(await nearby(view).locator('.mobility-preview').count(), 0);
      } else if (area === 'restrooms') {
        await reply.getByText('Closest listed restroom is Columbus Park Modular').waitFor();
        await reply.locator('.answer-card').getByText('7 a.m. to 10 p.m. daily').waitFor();
        assert.ok(await reply.getByRole('checkbox', { name: 'Wheelchair-accessible' }).isChecked());
        await reply.getByRole('heading', { name: '4 public restrooms', exact: true }).waitFor();
      } else {
        const answer = reply.locator('.answer-card');
        await answer.getByText(backed ? '212 Montague Street' : 'Adams Street', { exact: true }).waitFor();
        assert.match(await answer.innerText(), backed ? /Backed bench.*0\.09 mi/ : /Seat type unknown.*Installation unverified.*0\.05 mi/);
      }
      await reply.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await reply.locator('a[href="' + tools[area].source + '"]').last().getAttribute('rel'), 'noreferrer');
      assert.ok(await view.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }

    const go = area => activate(nearby(page).getByRole('button', { name: tools[area].link, exact: true }));
    async function openSource(area, url, verifyResponse) {
      if (!checkSources) return;
      const link = output(page, area).locator('a[href="' + url + '"]').first();
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      assert.equal(await link.getAttribute('target'), '_blank');
      expectedSource = url;
      const [popup, request] = await Promise.all([
        page.waitForEvent('popup'),
        context.waitForEvent('request', req => req.isNavigationRequest() && req.url() === url),
        activate(link),
      ]);
      try {
        await popup.waitForLoadState('domcontentloaded');
        assert.equal(await popup.evaluate(() => document.referrer), '');
        let last = request;
        while (last.redirectedTo()) last = last.redirectedTo();
        const response = await last.response();
        const status = response?.status();
        sourceResponses.push({ url, status });
        // MTA sometimes refuses headless clients. Report the failure and still check the other sources.
        if (status !== 200) {
          console.error('Source unavailable in headless Chrome:', status, url);
          process.exitCode = 1;
          return;
        }
        if (verifyResponse) await verifyResponse(response);
      } finally {
        await popup.close();
        expectedSource = undefined;
      }
    }
    async function openSeat(id, subtype) {
      await openSource('public-seating', 'https://data.cityofnewyork.us/resource/esmy-s8q5.json?siteid=' + id, async response => {
        const [row] = await response.json();
        assert.equal(row.siteid, id);
        assert.equal(row.asset_subtype, subtype);
      });
    }
    let originPoint;
    async function checkSharing(area, backed = false) {
      const reply = output(page, area);
      const share = reply.getByRole('button', { name: 'Share', exact: true });
      for (const exact of [false, true]) {
        if (exact) await activate(share);
        if (mobile) await page.evaluate(() => { window.sharedUrl = undefined; });
        await activate(share);
        const consent = reply.getByRole('checkbox', { name: 'Include the exact address or location' });
        assert.equal(await consent.isChecked(), false);
        if (exact) await consent.check();
        const before = paths.length;
        await activate(reply.getByRole('button', { name: 'Share link', exact: true }));
        if (mobile) await page.waitForFunction(() => Boolean(window.sharedUrl));
        else await reply.getByText('Link copied.', { exact: true }).waitFor();
        const url = new URL(await page.evaluate(m => m ? window.sharedUrl : navigator.clipboard.readText(), mobile));
        assert.equal(url.origin + url.pathname + url.search, origin + '/');
        assert.equal(paths.length, before);
        const payload = JSON.parse(decodeURIComponent(url.hash.slice('#question-v1='.length)));
        assert.equal(payload.area, area);
        if (area === 'step-free') assert.match(payload.question, /accessible restrooms, and places to sit/);
        if (exact) {
          assert.equal(payload.place.label, address);
          assert.ok(payload.question.includes(address));
          assert.equal(payload.place.point.length, 2);
          originPoint ??= payload.place.point;
          assert.deepEqual(payload.place.point, originPoint);
        } else {
          assert.deepEqual(Object.keys(payload).sort(), ['area', 'edit', 'question']);
          assert.equal(payload.edit, true);
          assert.match(payload.question, /\[NYC address\]/);
          assert.doesNotMatch(payload.question, /360|Adams|11201|Brooklyn|Montague|Columbus|Borough Hall|\d+\.\d+/i);
        }
        const recipient = await context.newPage();
        try {
          await recipient.goto(url.href);
          if (!exact) {
            await recipient.getByText(/shared link omitted the exact location/).waitFor();
            assert.equal(await nearby(recipient).count(), 0);
            await input(recipient).fill(payload.question.replace('[NYC address]', address));
            await input(recipient).press('Enter');
          }
          await verify(recipient, area, { backed, combined: area === 'step-free' });
        } finally {
          await recipient.close();
        }
      }
      await activate(share);
      await activate(share);
      assert.equal(await reply.getByRole('checkbox', { name: 'Include the exact address or location' }).isChecked(), false);
      await activate(share);
    }

    await verify(page, 'step-free');
    assert.ok(!paths.some(path => /^\/(?:restrooms|public-seating)\//.test(path)));
    // Start the combined question from the default composer, with no saved place.
    await page.reload();
    assert.equal(await page.getByRole('group', { name: 'Saved place' }).count(), 0);
    await input(page).fill('mobility journey');
    const suggestion = page.getByRole('option', { name: /step-free stations, accessible restrooms, and places to sit/i });
    if (mobile) await suggestion.tap();
    else await suggestion.click();
    const draft = await input(page).inputValue();
    assert.match(draft, /near \[NYC address\]/);
    assert.equal(await input(page).evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), '[NYC address]');
    await input(page).pressSequentially('360 Adams St', { delay: 45 });
    assert.equal(await input(page).inputValue(), draft.replace('[NYC address]', '360 Adams St'));
    await option.waitFor().catch(async error => {
      console.error({ errors, recentRequests: paths.slice(-6), options: await page.getByRole('option').allTextContents() });
      throw error;
    });
    if (mobile) await option.tap();
    else await option.click();
    await activate(page.getByRole('button', { name: 'Find stations', exact: true }));
    await verify(page, 'step-free', { combined: true });
    await openSource('step-free', tools['step-free'].source);
    await openSource('step-free', 'https://www.mta.info/elevator-escalator-status');
    await openSource('step-free', 'https://data.ny.gov/Transportation/MTA-Subway-Stations/39hk-dx4f');
    await checkSharing('step-free');
    await go('restrooms');
    await verify(page, 'restrooms');
    const record = new URLSearchParams({ $where: ":id = 'row-at6b-zkvm.k5hr'", $select: '*, :id as row_id' });
    await openSource('restrooms', 'https://data.cityofnewyork.us/resource/i7jb-7jku.json?' + record, async response => {
      const [row] = await response.json();
      assert.equal(row.facility_name, 'Columbus Park Modular');
      assert.equal(row.hours_of_operation, '7am-10pm');
      assert.equal(row.accessibility, 'Fully Accessible');
    });
    await checkSharing('restrooms');
    await go('public-seating');
    await verify(page, 'public-seating');
    await openSeat('SEAT.2023.0524', undefined);
    await output(page, 'public-seating').getByRole('checkbox', { name: 'With a back' }).check();
    await verify(page, 'public-seating', { backed: true });
    await openSeat('SEAT.2026.0840', 'BACKED 2.0');
    await checkSharing('public-seating', true);

    const beforeOffline = paths.length;
    await context.setOffline(true);
    for (const area of ['restrooms', 'step-free', 'public-seating']) {
      await go(area);
      await verify(page, area);
    }
    const shortcuts = page.getByRole('group', { name: 'Around your block tools' });
    await activate(shortcuts.getByRole('button', { name: 'Find step-free stations', exact: true }));
    await verify(page, 'step-free');
    assert.equal(paths.length, beforeOffline);
    await activate(page.getByRole('button', { name: 'Clear saved place' }));
    assert.equal(await input(page).inputValue(), '');
    assert.equal(await nearby(page).count(), 0);
    assert.equal(await page.getByRole('group', { name: 'Saved place' }).count(), 0);
    await input(page).fill(draft.replace('[NYC address]', address));
    await input(page).press('Enter');
    await verify(page, 'step-free', { combined: true });
    assert.equal(paths.length, beforeOffline);
    assert.deepEqual(errors, []);
    assert.equal(openedSources.length, checkSources ? 6 : 0);
    console.log(JSON.stringify({ viewport, stations: 'Borough Hall', restroom: 'Columbus Park Modular',
      backedBench: '212 Montague Street', combinedPreviews: true, shareReplays: 6, sourceNavigations: openedSources.length,
      sourceResponses, fixedAssetGets: paths.length, offlineRequests: 0 }));
  } finally {
    await context.close();
  }
}

let server;
let browser;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4291', '--strictPort']);
    await new Promise((ready, fail) => {
      const timer = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', output => { if (output.toString().includes(local)) { clearTimeout(timer); ready(); } });
      server.once('exit', code => { clearTimeout(timer); fail(new Error('Preview exited: ' + code)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, headless: true });
  console.log('Chrome ' + browser.version());
  for (const mobile of [false, true]) await check(browser, mobile);
} finally {
  await browser?.close();
  server?.kill();
}
