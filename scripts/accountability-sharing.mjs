import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const prefix = '#question-rabrc-v1=';
const privateText = /private-probe|360(?:\+|%20| )Adams|publish(?:ing)? less often|overturn the 911/i;

export async function checkRecordLinks(browser, mobile, origin, path) {
  const data = JSON.parse(gunzipSync(readFileSync('public' + path)));
  const layout = mobile ? 'mobile' : 'desktop';
  const activate = mobile ? 'tap' : 'click';
  const errors = [];
  const sessions = [];
  async function fresh() {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
      isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
    });
    sessions.push(context);
    const requests = [];
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      try {
        assert.equal(request.method(), 'GET');
        assert.equal(request.postData(), null);
        assert.equal(url.origin, origin);
        assert.equal(url.search + url.hash, '');
        if (url.pathname !== path) assert.match(url.pathname, /^\/(?:assets\/[\w.-]+|favicon\.ico)?$/);
        const wire = decodeURIComponent(request.url()) + JSON.stringify(await request.allHeaders());
        assert.doesNotMatch(wire, privateText);
        assert.ok(!wire.includes(prefix));
        requests.push(url.pathname);
      } catch (error) {
        errors.push(error.message);
        return route.abort();
      }
      return route.continue();
    });
    // Capture the payload at the OS handoff. Never write to the host clipboard or send a share.
    await context.addInitScript(touch => {
      Object.defineProperty(navigator, 'share', {
        value: touch ? async payload => { window.testShare = payload; } : undefined,
      });
      Object.defineProperty(navigator, 'canShare', { value: () => true });
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async text => { window.testCopy = text; } },
      });
    }, mobile);
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('websocket', socket => errors.push(socket.url()));
    const reply = page.getByRole('region', { name: 'NYC Government Accountability Tracker', exact: true });
    const field = page.getByRole('textbox', { name: 'Your question' });
    const submit = page.locator('form.query button[type="submit"]');
    const newQuestion = async () => {
      await page.bringToFront();
      await reply.getByRole('button', { name: 'New question', exact: true })[activate]();
    };
    async function ask(question) {
      await field.fill(question);
      await submit[activate]();
      await reply.locator('footer').waitFor();
    }
    async function share(id) {
      await page.evaluate(() => { delete window.testShare; delete window.testCopy; });
      await reply.getByRole('button', { name: 'Share', exact: true })[activate]();
      await page.waitForFunction(() => window.testShare || window.testCopy);
      const output = await page.evaluate(() => window.testShare ?? window.testCopy);
      const url = origin + '/' + prefix + id;
      assert.deepEqual(output, mobile ? { title: 'AskNowNYC result', url } : url);
      assert.doesNotMatch(url, privateText);
      return url;
    }
    async function open(url, id) {
      await page.goto(url);
      if (id) {
        await reply.locator('.tracker-selected[data-record-id="' + id + '"]').waitFor();
        assert.equal(await reply.locator('.tracker-selected').count(), 1);
        assert.equal(await reply.locator('.tracker-groups').count(), 0);
      } else await reply.getByText(/dropping 12 reporting requirements/).waitFor();
      assert.equal(await field.inputValue(), 'Show this shared RABRC record.');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      assert.doesNotMatch(await reply.innerText(), privateText);
    }
    async function checkStorage() {
      assert.equal(requests.filter(p => p === path).length, 1);
      assert.deepEqual(await page.evaluate(async () => ({
        local: Object.keys(localStorage), session: Object.keys(sessionStorage), databases: await indexedDB.databases(),
        assets: (await Promise.all((await caches.keys()).map(async n => (await (await caches.open(n)).keys()).map(req => req.url)))).flat(),
      })), { local: [], session: [], databases: [], assets: [origin + path] });
      assert.deepEqual(await context.cookies(), []);
    }
    return { context, page, reply, submit, newQuestion, requests, ask, share, open, checkStorage };
  }

  try {
    const sender = await fresh();
    await sender.page.goto(origin);
    await sender.ask('Did the City Council overturn the 911 waiver?');
    const id = '2021-12-10-344fb32d73';
    const url = await sender.share(id);
    const recipient = await fresh();
    await recipient.open(url, id);
    const history = recipient.reply.locator('.tracker-timeline');
    assert.match(await history.ariaSnapshot(), /heading "Decision history" \[level=3\]/);
    const sources = history.getByRole('link');
    await sources.first().focus();
    await recipient.page.keyboard.press('Tab');
    assert.ok(await sources.nth(1).evaluate(link => document.activeElement === link));
    const text = await history.innerText();
    assert.match(text, /July 28, 2021.*considered/);
    assert.match(text, /overlap with other reports/);
    assert.match(text, /December 10, 2021.*4–3/);
    assert.match(text, /December 28, 2021.*December 30/);
    assert.match(text, /April 14, 2022.*45–5/);
    assert.match(text, /reinstated/);
    for (const [name, suffix] of [['Meeting deck', 'July-28-2021-Meeting-Deck.pdf#page=15'],
      ['Staff explanation', 'December-10-2021-Waiver-determination.pdf#page=11'],
      ['cover letter', 'December-10-2021-Waiver-determination.pdf#page=1'],
      ['Council record', 'stated-meeting-2022-04-14.pdf#page=134'],
      ['Commission recap', 'June-15-2023-Meeting-Deck.pdf#page=10']]) {
      const link = history.getByRole('link', { name: new RegExp(name) });
      assert.ok((await link.getAttribute('href')).endsWith(suffix));
      assert.equal(await link.getAttribute('rel'), 'noreferrer');
    }
    assert.equal(await recipient.share(id), url);
    await recipient.submit[activate]();
    await recipient.reply.locator('.tracker-selected[data-record-id="' + id + '"]').waitFor();
    await sender.newQuestion();
    await sender.ask('Did NYC try to stop reporting 911 response times?');
    assert.match(await sender.reply.innerText(), /Share opens the December 10, 2021 vote/);
    assert.equal(await sender.share(id), url);
    await sender.reply.locator('summary').filter({ hasText: 'July 28, 2021' })[activate]();
    await sender.reply.getByRole('button', { name: /History and share .*July 28, 2021/ })[activate]();
    const july = '2021-07-28-344fb32d73';
    await recipient.open(await sender.share(july), july);
    assert.match(await recipient.reply.innerText(), /No decision at this step/);
    assert.doesNotMatch(await recipient.reply.innerText(), /45–5|4–3|reinstated/);
    await sender.newQuestion();
    await sender.ask('Which RABRC waivers did the Council approve?');
    const field = sender.reply.getByRole('searchbox');
    assert.equal(await sender.reply.getByRole('button', { name: 'Share', exact: true }).count(), 0);
    await field.fill('private-probe near 360 Adams St');
    await field.fill('Agency Compliance');
    await sender.reply.locator('summary').first()[activate]();
    await sender.reply.getByRole('button', { name: /^History and share/ })[activate]();
    const partial = '2024-12-13-0801e65125';
    await recipient.open(await sender.share(partial), partial);
    assert.match(await recipient.reply.innerText(), /approved this partial waiver/);
    await sender.reply.getByRole('button', { name: 'Back to results' })[activate]();
    assert.equal(await field.inputValue(), 'Agency Compliance');
    await sender.newQuestion();
    await sender.ask('What reports did NYC propose dropping or publishing less often in December 2026?');
    assert.match(await sender.reply.innerText(), /Share opens all 22 agenda items/);
    const agenda = await sender.share('2026-12-18-agenda');
    await recipient.open(agenda);
    assert.equal(await recipient.reply.locator('.tracker-groups li').count(), 22);
    await sender.reply.getByRole('button', { name: 'Show all 22 agenda items' })[activate]();
    const groups = sender.reply.locator('.tracker-groups summary');
    for (const summary of await groups.all()) await summary[activate]();
    const proposalRecipient = await fresh();
    let warmRequests;
    const items = sender.reply.locator('.tracker-groups li');
    for (const [index, item] of data.proposals.entries()) {
      const entry = items.nth(index).getByRole('button', { name: /^History and share/ });
      await entry[activate]();
      const shared = await sender.share(item.id);
      await proposalRecipient.open(shared, item.id);
      const reply = proposalRecipient.reply;
      const body = await reply.innerText();
      assert.ok(body.includes('Item ' + item.item));
      assert.match(body, /Final outcome unverified/);
      assert.doesNotMatch(body, /45–5|reinstated|Council approved/);
      if (item.item === '3a.viii') assert.match(body, /BetaNYC reported/);
      else assert.ok(body.includes(item.topic));
      assert.equal(await reply.locator('.tracker-warning').count(), item.possible ? 1 : 0);
      assert.equal(await reply.getByRole('link', { name: 'Item ' + item.item + ' · p. ' + item.page, exact: true }).getAttribute('href'),
        data.agendaURL + '#page=' + item.page);
      if (index === 0) {
        await proposalRecipient.context.setOffline(true);
        warmRequests = proposalRecipient.requests.length;
        if (process.env.ASKNOWNYC_SCREENSHOTS) await reply.screenshot({ path: '.cache/b37-proposal-' + layout + '.png' });
      }
      await sender.reply.getByRole('button', { name: 'Back to results' })[activate]();
      assert.ok(await entry.evaluate(el => el === document.activeElement));
    }
    await proposalRecipient.open(url, id);
    assert.match(await proposalRecipient.reply.innerText(), /45–5/);
    assert.equal(proposalRecipient.requests.length, warmRequests);
    await proposalRecipient.page.goto(origin + '/' + prefix + '2021-12-10-0000000000');
    await proposalRecipient.reply.getByText(/exact record is unavailable/).waitFor();
    assert.equal(await proposalRecipient.reply.getByRole('button', { name: 'Share', exact: true }).count(), 0);
    await proposalRecipient.newQuestion();
    assert.equal(proposalRecipient.page.url(), origin + '/');
    await proposalRecipient.page.goto(url + '&question=private-probe');
    await proposalRecipient.page.getByText(/result link is invalid/).waitFor();
    assert.equal(await proposalRecipient.reply.count(), 0);
    assert.equal(sender.page.url(), origin + '/');
    for (const client of [sender, recipient, proposalRecipient]) await client.checkStorage();
    assert.deepEqual(errors, []);
    console.log(layout, 'passed · ID-only shares, both 911 meetings, partial waiver, full agenda, 22 exact items, warm offline, unknown and malformed IDs');
  } finally {
    await Promise.all(sessions.map(session => session.close()));
  }
}
