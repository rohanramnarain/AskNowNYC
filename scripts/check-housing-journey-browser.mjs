import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4292';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
// Keep deliberate publisher clicks (including the public HPD ID) out of the lookup audit.
const sourcesOnly = process.argv.includes('--sources-only');
const address = '101 Post Ave, Manhattan 10034';
const draft = 'Check HPD records, rent stabilization, and tenant rights at [NYC address].';
const assets = /^\/(?:$|favicon\.ico$|assets\/[\w.-]+$|data\/(?:manifest|(?:passages|catalog)-[a-f\d]{16})\.json$|addresses\/(?:manifest\.json|nyc-oti-[\w.-]+\.tsv\.gz)$|boundaries\/districts\.json$|bikestat\/(?:PROVENANCE\.json|map-[a-f\d]{16}\.json\.gz)$|building-records\/(?:PROVENANCE\.json|buildings-[a-f\d]{16}\.json\.gz)$|rent-stabilization\/(?:PROVENANCE\.json|registrations-[a-f\d]{16}\.json\.gz)$)/;
const privateText = /post[ +]ave|manhattan|\b(?:10034|26984|1022190001|1064734)\b|(?:40|73)\.\d{4,}|tenant rights|my landlord|my apartment|pest inspections|open housing violations|lead paint investigation/i;
const topics = [
  ['Winter heat', '27-2029', /68°F/, /sixty-eight|68 degrees/i, '60410'],
  ['Hot water', '27-2031', /120°F/, /one hundred twenty degrees Fahrenheit/i, '236495'],
  ['Pest inspections', '27-2017.2', /once a year/, /at least once a year/i, '60256'],
  ['Lead paint reports', '27-2056.4', /in writing/, /provide a copy of any such report/i, '210583'],
];
const reply = page => page.locator('.composer > .conversation-reply').first();
const input = page => page.getByRole('textbox', { name: 'Your question' });
const saved = page => page.getByRole('group', { name: 'Saved place' });
const links = page => page.getByRole('region', { name: 'Housing at ' + address });
const button = (root, name) => root.getByRole('button', { name, exact: true });

async function check(browser, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 };
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  context.setDefaultTimeout(18_000);
  const activate = control => mobile ? control.tap() : control.press('Enter');
  const errors = [];
  const paths = [];
  let point;
  let replays = 0;
  let citations = 0;
  let missingSnapshot;
  let publisher;
  const sourceStatuses = [];
  try {
    if (!mobile) await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    await context.addInitScript(touch => {
      Object.defineProperty(navigator, 'share', { value: touch ? async ({ url }) => { window.shared = url; } : undefined });
      if (touch) Object.defineProperty(navigator, 'canShare', { value: () => true });
    }, mobile);
    context.on('page', view => view.on('pageerror', error => {
      if (view.url().startsWith(origin + '/')) errors.push(error.message);
    }));
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (publisher && url.origin !== origin) {
        // Allow just the document and same-origin redirects. Block scripts and trackers.
        let first = request;
        while (first.redirectedFrom()) first = first.redirectedFrom();
        if (first.url() === publisher && url.origin === new URL(publisher).origin
          && request.isNavigationRequest() && request.method() === 'GET'
          && request.postData() === null && !await request.headerValue('referer')
          && !privateText.test(decodeURIComponent(url.search) + JSON.stringify(await request.allHeaders()))) return route.continue();
        return route.abort();
      }
      if (url.origin !== origin || !assets.test(url.pathname) || url.search || request.method() !== 'GET'
        || request.postData() !== null || privateText.test(decodeURIComponent(url.href) + JSON.stringify(await request.allHeaders()))) {
        errors.push('Unexpected request ' + url.pathname);
        return route.abort();
      }
      paths.push(url.pathname);
      if (missingSnapshot && url.pathname.startsWith('/' + missingSnapshot + '/')) return route.abort();
      return route.continue();
    });

    const page = await context.newPage();
    const go = name => activate(button(links(page), name));
    const select = async option => {
      if (mobile) return option.tap();
      const index = await option.evaluate(node => [...node.parentElement.children].indexOf(node));
      for (let i = 0; i <= index; i++) await input(page).press('ArrowDown');
      await input(page).press('Enter');
    };
    async function verifyLink(root, name, target) {
      const link = root.getByRole('link', { name, exact: true });
      assert.equal(await link.getAttribute('href'), target);
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
      assert.equal(await link.getAttribute('target'), '_blank');
      if (!sourcesOnly) return;
      publisher = target.split('#')[0];
      const [popup, navigation] = await Promise.all([
        page.waitForEvent('popup'),
        context.waitForEvent('request', req => req.isNavigationRequest() && req.url() === publisher),
        activate(link),
      ]);
      try {
        assert.equal(await navigation.headerValue('referer'), null);
        let current = navigation;
        const redirects = [];
        while (current.redirectedTo()) {
          redirects.push((await current.response()).status());
          current = current.redirectedTo();
          assert.equal(new URL(current.url()).origin, new URL(publisher).origin);
          assert.equal(await current.headerValue('referer'), null);
        }
        const response = await current.response();
        assert.ok(response, 'Missing publisher response for ' + name);
        sourceStatuses.push({ url: target, redirects, status: response.status(), mitigation: response.headers()['cf-mitigated'] });
        if (!response.ok()) {
          process.exitCode = 1;
        } else if (name === 'Ask HCR') {
          for (const field of ['street', 'unit', 'city', 'zip']) {
            assert.equal(await popup.locator('input[name="' + field + '"]').inputValue(), '');
          }
        } else if (name.startsWith('Rent Guidelines Board')) {
          assert.match(response.headers()['content-type'], /application\/pdf/);
        }
      } finally {
        await popup.close();
        publisher = undefined;
      }
    }
    async function verifyBuilding(view, kind) {
      const result = reply(view);
      const heading = kind === 'overview' ? 'Housing overview' : 'Building records';
      await result.getByRole('heading', { name: heading, level: 2, exact: true }).waitFor();
      await links(view).waitFor();
      await saved(view).getByText(address, { exact: true }).waitFor();
      assert.ok((await input(view).inputValue()).includes(address));
      if (kind !== 'rent') {
        await result.getByText('25 open HPD records', { exact: true }).waitFor();
        const counts = kind === 'overview' ? '.housing-counts strong' : '.building-record-classes dd';
        assert.deepEqual(await result.locator(counts).allTextContents(), ['13', '7', '5', '0']);
        await verifyLink(result, 'Check current records at HPD Online', 'https://hpdonline.nyc.gov/hpdonline/building/26984/violations');
      }
      if (kind !== 'hpd') {
        await result.getByText('Listed as 99–109 Post Ave', { exact: true }).waitFor();
        await result.getByText(/lists cover buildings/).waitFor();
        await verifyLink(result, 'Rent Guidelines Board listing · page 211',
          'https://rentguidelinesboard.cityofnewyork.us/wp-content/uploads/2026/11/2025-DHCR-Bldg-File-Manhattan.pdf#page=211');
        await verifyLink(result, 'Ask HCR', 'https://portal.hcr.ny.gov/app/ask');
      }
      await result.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
      assert.equal(await result.locator('.district-map-pin').count(), 1);
      assert.ok(await view.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    async function verifyRule(view, [name, section, text, excerpt, sourceId], exact = true) {
      const result = reply(view);
      await result.getByRole('heading', { name: 'Rule summary' }).waitFor();
      const claims = result.locator('.answer-point');
      assert.match((await claims.allInnerTexts()).join(' '), text);
      assert.doesNotMatch(await input(view).inputValue(), /Post Ave|10034|26984/i);
      assert.equal(await saved(view).count(), Number(exact));
      assert.equal(await links(view).count(), Number(exact));
      if (exact) assert.equal(await button(links(view), name).getAttribute('aria-current'), 'true');
      const citation = claims.first().getByRole('button');
      assert.ok((await citation.innerText()).startsWith('NYC Admin. Code § ' + section));
      const id = await citation.getAttribute('aria-controls');
      await activate(citation);
      const card = result.locator('#' + id);
      // Wait for the citation's animation-frame focus move before pressing Enter again.
      await card.locator('summary:focus').waitFor();
      await card.locator('mark').waitFor();
      assert.match(await card.locator('mark').innerText(), excerpt);
      await verifyLink(card, 'Open legal reference',
        'https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCadmin/0-0-0-' + sourceId);
      await activate(button(card, 'Back to answer'));
      await result.locator('.citation-button:focus').waitFor();
      assert.equal(await card.isVisible(), false);
      assert.ok(await view.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      citations++;
    }

    async function share(kind) {
      const result = reply(page);
      const open = button(result, 'Share');
      const consent = result.getByRole('checkbox', { name: 'Include the exact address or location' });
      for (const exact of [false, true]) {
        await activate(open);
        assert.equal(await consent.isChecked(), false);
        if (exact) await consent.check();
        if (mobile) await page.evaluate(() => { window.shared = undefined; });
        const before = paths.length;
        await activate(button(result, 'Share link'));
        if (mobile) await page.waitForFunction(() => Boolean(window.shared));
        else await result.getByText('Link copied.', { exact: true }).waitFor();
        const url = new URL(await page.evaluate(touch => touch ? window.shared : navigator.clipboard.readText(), mobile));
        assert.equal(url.origin + url.pathname + url.search, origin + '/');
        assert.equal(paths.length, before);
        const payload = JSON.parse(decodeURIComponent(url.hash.slice('#question-v1='.length)));
        assert.equal(payload.area, kind === 'rule' ? 'laws' : 'building-records');
        if (exact) {
          assert.equal(payload.place.label, address);
          assert.deepEqual(Object.keys(payload.place).sort(), ['label', 'point']);
          point ??= payload.place.point;
          assert.deepEqual(payload.place.point, point);
          assert.equal(payload.buildingId, kind === 'overview' || kind === 'hpd' ? 26984 : undefined);
        } else {
          assert.doesNotMatch(JSON.stringify(payload), /Post Ave|10034|Manhattan|26984|1022190001|1064734|\d+\.\d+/i);
          assert.deepEqual(Object.keys(payload).sort(), kind === 'rule' ? ['area', 'question'] : ['area', 'edit', 'question']);
          if (kind === 'overview') assert.equal(payload.question, draft);
        }
        await activate(open);
        const recipient = await context.newPage();
        try {
          assert.ok((await recipient.goto(url.href)).ok());
          if (kind === 'rule') await verifyRule(recipient, topics[0], exact);
          else {
            if (!exact) {
              await recipient.getByText(/shared link omitted the exact location/).waitFor();
              assert.equal(await saved(recipient).count(), 0);
              assert.equal(await reply(recipient).count(), 0);
              await input(recipient).fill(payload.question.replace('[NYC address]', address));
              await input(recipient).press('Enter');
            }
            await verifyBuilding(recipient, kind);
          }
          replays++;
        } finally { await recipient.close(); }
      }
      await activate(open);
      assert.equal(await consent.isChecked(), false);
      await activate(open);
    }

    assert.ok((await page.goto(origin)).ok());
    await input(page).fill('housing journey');
    await select(page.getByRole('option', { name: draft }));
    assert.equal(await input(page).inputValue(), draft);
    await input(page).pressSequentially('101 Post Ave', { delay: 45 });
    await select(page.getByRole('option', { name: /101 Post Ave.*Manhattan 10034/ }));
    assert.equal(await input(page).inputValue(), draft.replace('[NYC address]', address));
    await activate(button(page, 'Check housing'));
    await verifyBuilding(page, 'overview');
    if (sourcesOnly) {
      for (const topic of topics) {
        await go(topic[0]);
        await verifyRule(page, topic);
      }
      assert.deepEqual(errors, []);
      console.log(JSON.stringify({ viewport, citations, sourceStatuses }));
      return;
    }
    if (process.env.ASKNOWNYC_SCREENSHOTS) await reply(page).screenshot({ path: process.env.ASKNOWNYC_SCREENSHOTS + '/housing-' + viewport.width + '.png' });
    assert.ok(!paths.some(path => path.startsWith('/data/')));
    await share('overview');
    await go('HPD records');
    await verifyBuilding(page, 'hpd');
    await share('hpd');
    await go('Check rent stabilization at this address');
    await verifyBuilding(page, 'rent');
    await share('rent');
    for (const topic of topics) {
      await go(topic[0]);
      await verifyRule(page, topic);
      if (topic === topics[0]) await share('rule');
    }
    const beforeOffline = paths.length;
    await context.setOffline(true);
    await go('Housing overview');
    await verifyBuilding(page, 'overview');
    await go('Pest inspections');
    await verifyRule(page, topics[2]);
    await go('Check rent stabilization at this address');
    await verifyBuilding(page, 'rent');
    await go('HPD records');
    await verifyBuilding(page, 'hpd');
    await input(page).fill('Is this building rent stabilized?');
    await input(page).press('Enter');
    await reply(page).getByText('Listed as 99–109 Post Ave').waitFor();
    await go('Winter heat');
    await verifyRule(page, topics[0]);
    await activate(button(page, 'Change place'));
    assert.equal(await saved(page).count(), 0);
    assert.equal(await input(page).inputValue(), draft);
    await input(page).fill(draft.replace('[NYC address]', '100 Post Ave, Manhattan 10034'));
    await input(page).press('Enter');
    await reply(page).getByText('Listed as 100–102 Post Ave', { exact: true }).waitFor();
    assert.doesNotMatch(await reply(page).innerText(), /101 Post Ave|99–109 Post Ave|26984/);
    await activate(button(page, 'Clear saved place'));
    assert.equal(await saved(page).count(), 0);
    assert.equal(await links(page).count(), 0);
    assert.equal(await input(page).inputValue(), '');
    assert.equal(paths.length, beforeOffline);
    await context.setOffline(false);

    for (const dataset of ['building-records', 'rent-stabilization']) {
      missingSnapshot = dataset;
      await page.reload();
      await input(page).fill(draft.replace('[NYC address]', address));
      await input(page).press('Enter');
      await reply(page).getByRole('alert').waitFor();
      const unaffected = dataset === 'building-records' ? 'Listed as 99–109 Post Ave' : '25 open HPD records';
      await reply(page).getByText(unaffected, { exact: true }).waitFor();
      assert.doesNotMatch(await reply(page).innerText(), /0 open HPD records|Building listing unverified/);
      missingSnapshot = undefined;
      await activate(button(reply(page), 'Retry lookup'));
      await verifyBuilding(page, 'overview');
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ viewport, replays, citations, fixedAssetRequests: paths.length, offlineRequests: 0, partialFailuresRecovered: 2 }));
  } catch (error) {
    console.error({ viewport, errors, sourceStatuses, publisher, lastRequests: paths.slice(-6), currentView: (await context.pages()[0]?.locator('main').innerText())?.slice(0, 600) });
    throw error;
  } finally { await context.close(); }
}

let browser;
let server;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4292', '--strictPort']);
    await new Promise((ready, fail) => {
      const timer = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', output => { if (output.toString().includes(local)) { clearTimeout(timer); ready(); } });
      server.once('exit', code => { clearTimeout(timer); fail(new Error('Preview exited: ' + code)); });
    });
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME || undefined });
  console.log('Chrome ' + browser.version());
  for (const mobile of [false, true]) await check(browser, mobile);
} finally {
  await browser?.close();
  server?.kill();
}
