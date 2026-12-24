import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';

const question = 'How much did the City pay for the HRA office lease at 375 Pearl St, Manhattan?';
const referrerCheck = /(?:375[ +]pearl|manhattan|ct1[-\s]?856[-\s]?2018540156[12]|85621I0115001|PRIVATE-RIVER-421|101[ +]post|161[ +]st|360[ +]adams|sutphin|richmond[ +]ter|sabey|M01415768)/i;
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const expectedAsset = /^\/assets\/375-pearl-evidence-[a-zA-Z0-9_-]+\.json$/;
const coverage = /This pilot covers the verified HRA office lease/;
const separateWork = /I couldn’t verify a contract or funding for that separate work/;
const misses = [
  ['Show the NYPD office lease at 375 Pearl St, Manhattan.', coverage],
  ['Show the DSNY lease registration at 375 Pearl St, Manhattan.', coverage],
  ['Show the DOF lease amendment at 375 Pearl St, Manhattan.', coverage],
  ['Show the HRA furniture contract at 375 Pearl St, Manhattan.', coverage],
  ['Show the office lease at 375 Pearl St, Manhattan with North River Properties LLC.', coverage],
  ['What was the Verizon lease at 375 Pearl St, Manhattan?', /Which lease\? This address has separate leases/],
  ['How much did the City pay for the lease at 375 Pearl St, Manhattan?', /Which lease\? This address has separate leases/],
  ['Show the Intergate successor contract at 375 Pearl St, Manhattan.', coverage],
  ['Show the office lease at 375 Pearl St, Manhattan with Sabey Data Center Properties II LLC.', separateWork],
  ['Show the office lease contracts for 375 Pearl St, Brooklyn.', coverage],
  ['Find the HRA office lease at 1 E 161 St, Bronx.', coverage],
  ['Find the HRA office lease at 360 Adams St, Brooklyn.', coverage],
  ['Find the HRA office lease at 89-17 Sutphin Blvd, Queens.', coverage],
  ['Find the HRA office lease at 10 Richmond Ter, Staten Island.', coverage],
  ['Look up CT1-856-20185401562.', coverage],
  ['Did City payments for the HRA office lease fund data center work at 375 Pearl St?', separateWork],
  ['What does the data center contract at 375 Pearl St, Manhattan say?', separateWork],
  ['Show the contract for permit M01415768-I1-GC at 375 Pearl St, Manhattan.', separateWork],
  ['Show the sprinkler contract at 375 Pearl St, Manhattan.', separateWork],
  ['What was recorded in version 7 of CT1-856-20185401561?', /couldn’t verify the version you requested/],
  ['How much did HRA pay under CT1-856-20185401561 in 2020?', /Ask for a single fiscal year/],
];

async function checkSourceLink(page, context, link, where, body) {
  assert.equal(await link.getAttribute('href'), where);
  assert.equal(await link.getAttribute('rel'), 'noreferrer');
  const requestUrl = new URL(where, page.url());
  requestUrl.hash = '';
  let observed = false;
  const recordClick = async route => {
    const request = route.request();
    assert.equal(request.method(), 'GET');
    assert.equal(request.url(), requestUrl.href);
    assert.equal((await request.allHeaders()).referer, undefined);
    observed = true;
    await body(route);
  };
  await context.route(requestUrl.href, recordClick, { times: 1 });
  const [popup] = await Promise.all([page.waitForEvent('popup'), link.click()]);
  try {
    await popup.waitForLoadState('domcontentloaded');
    assert.ok(observed);
  } finally {
    await popup.close();
  }
}

export async function checkContractTimeline(browser, width, { session, origin, live }) {
  const { context, page, press, requests, errors } = await session(browser, width, undefined, referrerCheck);
  const reply = page.getByRole('region', { name: 'Contract timeline', exact: true });
  const input = page.getByRole('textbox', { name: 'Your question' });
  const submit = button(page, 'Check contract timeline');
  const catalog = await readFile('evaluation/b32/375-pearl-evidence.json', 'utf8');
  const source = JSON.parse(catalog);
  const caseHeading = reply.getByRole('heading', { name: 'HRA office lease at 375 Pearl St, Manhattan' });
  const ask = async prompt => { await input.fill(prompt); await submit[press](); };
  try {
    assert.ok((await page.goto(origin))?.ok());
    await ask(question + ' My note is PRIVATE-RIVER-421.');
    await caseHeading.waitFor();
    const cards = reply.locator('.contract-stages > li');
    const [original, latest, payments] = await cards.all();
    assert.equal(await cards.count(), 3);
    assert.match(await original.innerText(), /Original registration\s+\$211,126,467\.17/);
    assert.match(await original.innerText(), /Jan 31, 2039/);
    assert.match(await latest.innerText(), /Version 12\s+\$24,139,703\.40/);
    assert.match(await latest.innerText(), /Jan 1, 2020/);
    assert.match(await payments.innerText(), /Payments under this contract ID\s+\$24,136,703\.26/);
    assert.match(await payments.innerText(), /62 published spending rows/);
    assert.match(await payments.innerText(), /separate data center work/);
    assert.match(await reply.innerText(), /successor contract ID and full lease payment total remain unverified/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(page.url(), origin + '/');

    const [asset] = requests.filter(path => expectedAsset.test(path));
    assert.ok(asset);
    assert.equal(requests.filter(path => expectedAsset.test(path)).length, 1);
    assert.ok(!requests.some(path => /\/(?:addresses|permit-history|building-records)\//.test(path)));
    for (const [card, label] of [[original, 'Checkbook version 1 capture'], [latest, 'Checkbook version 12 capture'], [payments, 'Checkbook payment capture']]) {
      const sourceLink = card.getByRole('link', { name: label, exact: true });
      assert.equal(await sourceLink.getAttribute('href'), asset);
      assert.equal(await sourceLink.getAttribute('rel'), 'noreferrer');
    }
    await checkSourceLink(page, context, latest.getByRole('link', { name: 'Checkbook version 12 capture' }),
      asset, async route => {
        const response = await route.fetch({ maxRedirects: 0 });
        assert.equal(response.status(), 200);
        assert.equal((await response.body()).toString('utf8'), catalog);
        assert.match(response.headers()['content-type'], /application\/json/);
        if (live) {
          assert.equal(response.headers()['referrer-policy'], 'no-referrer');
          assert.match(response.headers()['cache-control'], /immutable/);
        }
        await route.fulfill({ response });
      });
    await checkSourceLink(page, context, original.getByRole('link', { name: 'Comptroller’s FY2018 report' }),
      source.sources.fy2018Report, route => route.fulfill({ contentType: 'text/plain', body: 'PDF source link intercepted for privacy check' }));
    await checkSourceLink(page, context, original.getByRole('link', { name: 'City Record office lease notice' }),
      source.sources.cityRecordHraNotice, route => route.fulfill({ contentType: 'text/plain', body: 'City Record link intercepted for privacy check' }));
    await checkSourceLink(page, context, reply.getByRole('link', { name: 'DCAS records request instructions' }),
      'https://www.nyc.gov/site/dcas/about/foil-requests.page',
      route => route.fulfill({ contentType: 'text/plain', body: 'DCAS link intercepted for privacy check' }));
    await checkSourceLink(page, context, payments.getByRole('link', { name: 'Checkbook API field reference' }),
      source.sources.apiSourceDocumentation,
      route => route.fulfill({ contentType: 'text/plain', body: 'Checkbook documentation link intercepted for privacy check' }));

    await button(reply, 'Copy records request')[press]();
    await reply.getByText('Records request copied.', { exact: true }).waitFor();
    const clipboard = await page.evaluate(() => window.links.at(-1).url);
    assert.match(clipboard, /CT1-856-20185401561/);
    assert.match(clipboard, /version 12/);
    assert.match(clipboard, /successor FMS contract IDs/);
    assert.doesNotMatch(clipboard, /PRIVATE-RIVER-421/);

    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('test denied'); }; });
    await button(reply, 'Copy records request')[press]();
    const fallback = reply.getByRole('textbox', { name: 'Records request text' });
    await fallback.waitFor();
    assert.equal(await fallback.inputValue(), clipboard);
    await page.waitForFunction(() => {
      const field = document.activeElement;
      return field instanceof HTMLTextAreaElement && field.value.length > 0 && field.selectionEnd === field.value.length;
    });

    if (process.env.PERMIT_SCREENSHOTS) {
      await mkdir('.cache/b32.2', { recursive: true });
      await reply.screenshot({ path: '.cache/b32.2/timeline-' + width + '.png' });
    }
    const warmed = requests.length;
    await context.setOffline(true);
    await ask('How much did HRA pay on contract CT185620185401561 in FY2020?');
    await reply.getByText('FY2020 · $8,586,075.92', { exact: true }).waitFor();
    await payments.getByText('Payments by NYC fiscal year', { exact: true }).waitFor();
    for (const [year, item] of Object.entries(source.payments.byFiscalYear)) {
      const row = payments.locator('.contract-years > div').filter({ hasText: 'FY' + year });
      assert.match(await row.innerText(), new RegExp('FY' + year + '\\s+· ' + item.rows + ' rows?'));
      assert.equal(await row.locator('dd').innerText(), Number(item.amount).toLocaleString('en-US', { style: 'currency', currency: 'USD' }));
    }
    for (const [prompt, message] of misses) {
      await ask(prompt);
      await reply.getByText(message).waitFor();
      assert.equal(await reply.locator('.contract-amount').count(), 0, prompt);
      assert.equal(await reply.locator('.permit-card').count(), 0, prompt);
    }
    assert.equal(requests.length, warmed);
    assert.equal(page.url(), origin + '/');
    const persisted = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, cookies: document.cookie }));
    assert.doesNotMatch(persisted, referrerCheck);
    assert.deepEqual(errors, []);
    console.log(width, 'passed fixed lookup, three cited figures, five fiscal years, copy, manual fallback, offline FY2020 and', misses.length, 'scope checks; request count', warmed);
  } catch (error) {
    console.error(width, errors, (await page.locator('main').innerText()).slice(0, 1550));
    throw error;
  } finally {
    await context.close();
  }

  if (live) return;
  const retry = await session(browser, width, undefined, referrerCheck);
  try {
    await retry.context.route(url => expectedAsset.test(url.pathname),
      route => route.fulfill({ status: 503 }), { times: 1 });
    await retry.page.goto(origin);
    await retry.page.getByRole('textbox', { name: 'Your question' }).fill('Find the DCAS contract timeline');
    await button(retry.page, 'Check contract timeline')[retry.press]();
    await retry.page.getByText('The building records snapshot couldn’t load.').waitFor();
    await button(retry.page, 'Retry building lookup')[retry.press]();
    await retry.page.getByRole('heading', { name: 'HRA office lease at 375 Pearl St, Manhattan' }).waitFor();
    assert.deepEqual(retry.errors, []);
    console.log(width, 'passed snapshot retry');
  } finally {
    await retry.context.close();
  }
}
