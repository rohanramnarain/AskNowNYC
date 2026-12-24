import assert from 'node:assert/strict';

const button = (root, name) => root.getByRole('button', { name, exact: true });
export const stored = page => page.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open('asknownyc-watchlist');
  open.onsuccess = () => {
    const request = open.result.transaction('buildings').objectStore('buildings').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    open.result.close();
  };
  open.onerror = () => reject(open.error);
}));

export async function checkWatchlist(browser, width, { session, origin, manifest, exactHash, privateFields }) {
  const sensitive = new RegExp(privateFields.source + '|101[ +]Post|26984|watchlist|followed', 'i');
  const { context, requests, errors, page, press, mobile } = await session(browser, width, undefined, sensitive);
  const follow = button(page, 'Follow this building');
  const unfollow = button(page, 'Unfollow');
  const header = button(page.getByRole('navigation'), 'My watchlist');
  const dialog = page.getByRole('dialog', { name: 'My watchlist' });
  const close = button(dialog, 'Close watchlist');
  const history = page.getByRole('region', { name: 'Permit history' });
  const capture = async label => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (process.env.PERMIT_SCREENSHOTS) await page.screenshot({ path: '.cache/b31/' + label + '-' + width + '.png' });
  };
  async function toggle(action) {
    if (mobile) await action.tap();
    else {
      await action.focus();
      await action.press('Space');
    }
  }
  try {
    await page.goto(origin);
    const input = page.getByRole('textbox', { name: 'Your question' });
    await input.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await header.evaluate(node => node.getBoundingClientRect().top < 28), 'Header wrapped to another line');
    await input.fill('What happened to the data center work at 375 Pearl St');
    const match = page.getByRole('option', { name: /375 Pearl St.*Manhattan 10038/i });
    await match.waitFor();
    if (mobile) await match.tap();
    else {
      await input.press('ArrowDown');
      await input.press('Enter');
    }
    await button(page, 'Check permit history')[press]();
    await page.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    assert.match(await page.locator('.permit-card').innerText(), /Signed-off/);
    assert.equal(await page.locator('.permit-job button').count(), 6);
    assert.deepEqual(await stored(page), []);
    const warm = requests.length;
    await context.setOffline(true);
    await toggle(follow);
    await unfollow.waitFor();
    await capture('followed');
    const firstFollow = await stored(page);
    assert.equal(firstFollow.length, 1);
    const [entry] = firstFollow;
    assert.equal(entry.bin, '1001389');
    assert.equal(entry.version, manifest.version);
    assert.equal(entry.date, manifest.date);
    assert.equal(entry.permits.length, 6);
    assert.ok(entry.permits.some(item => item.key.workPermit === 'M01415768-I1-GC' && item.status === 'Signed-off'));
    assert.doesNotMatch(JSON.stringify(entry), /pearl|manhattan|1001137501|what happened|data center|question|street|address|10038|coordinates/i);
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    await toggle(unfollow);
    await follow.waitFor();
    assert.deepEqual(await stored(page), []);
    await toggle(follow);
    await unfollow.waitFor();
    const baseline = await stored(page);
    assert.equal(baseline.length, 1);
    assert.notEqual(baseline[0].followId, entry.followId);
    assert.deepEqual({ ...baseline[0], followId: entry.followId }, entry);
    await button(history, 'Share')[press]();
    const consent = page.getByRole('checkbox', { name: 'Share this exact permit' });
    assert.equal(await consent.isChecked(), false);
    await button(history, 'Share link')[press]();
    const draft = await page.evaluate(() => window.links[0].url);
    assert.deepEqual(JSON.parse(decodeURIComponent(draft.split('#question-v1=')[1])), {
      area: 'building-records', edit: true, question: 'Which construction permits were issued for [NYC address]?',
    });
    await consent[press]();
    await button(history, 'Share link')[press]();
    const exact = await page.evaluate(() => window.links[1].url);
    assert.equal(exact, origin + '/' + exactHash);
    assert.equal(requests.length, warm);
    await context.setOffline(false);
    await page.reload();
    await header[press]();
    await dialog.getByText(/375 Pearl St.*Manhattan/i).waitFor();
    assert.deepEqual(await stored(page), baseline);
    await context.setOffline(true);
    const opened = requests.length;
    await capture('watchlist');
    await close[press]();
    await header[press]();
    await dialog.getByText(/375 Pearl St.*Manhattan/i).waitFor();
    assert.equal(requests.length, opened);
    await context.setOffline(false);
    await button(dialog, 'View permits')[press]();
    await unfollow.waitFor();
    assert.equal(await page.locator('.permit-job button').count(), 6);
    assert.deepEqual(await stored(page), baseline);
    assert.equal(page.url(), origin + '/');

    const other = await context.newPage();
    await other.goto(exact);
    await button(other, 'Unfollow').waitFor();
    await button(other, 'Unfollow')[press]();
    await follow.waitFor();
    assert.deepEqual(await stored(page), []);
    await button(other, 'Follow this building')[press]();
    await unfollow.waitFor();
    assert.equal((await stored(other))[0].permits.length, 6);
    await other.close();

    await button(page, 'New question')[press]();
    await input.fill('Does the building at 101 Post Ave, Manhattan have any open housing violations?');
    await button(page, 'Check building records')[press]();
    await page.getByText('25 open HPD records', { exact: true }).waitFor();
    await follow[press]();
    await unfollow.waitFor();
    const multi = await stored(page);
    assert.equal(multi.length, 2);
    const hpd = multi.find(row => row.source === 'hpd');
    assert.equal(hpd.hpdId, 26984);
    assert.equal(hpd.counts.reduce((sum, count) => sum + count), 25);
    assert.doesNotMatch(JSON.stringify(hpd), /post|manhattan|address|question|coordinates/i);
    await header[press]();
    await dialog.getByText(/101 Post Ave/i).waitFor();
    await capture('two-buildings');
    await button(dialog, 'View HPD records')[press]();
    await page.getByText('25 open HPD records', { exact: true }).waitFor();
    await unfollow.waitFor();
    await header[press]();
    await dialog.getByText(/375 Pearl St.*Manhattan/i).waitFor();
    await dialog.getByRole('button', { name: /Unfollow 375 Pearl/i })[press]();
    await dialog.getByRole('listitem').first().waitFor();
    await dialog.getByText(/375 Pearl St.*Manhattan/i).waitFor({ state: 'hidden' });
    assert.deepEqual(await stored(page), [hpd]);
    await close[press]();
    await page.goto(exact);
    await follow[press]();
    await unfollow.waitFor();
    await header[press]();
    await dialog.getByRole('listitem').nth(1).waitFor();
    await button(dialog, 'Clear watchlist')[press]();
    await button(dialog, 'Cancel')[press]();
    assert.equal((await stored(page)).length, 2);
    await button(dialog, 'Clear watchlist')[press]();
    await button(dialog, 'Remove all buildings')[press]();
    await dialog.getByText(/No buildings followed/).waitFor();
    await close[press]();
    await follow.waitFor();
    await page.reload();
    await header[press]();
    await dialog.getByText(/No buildings followed/).waitFor();
    assert.deepEqual(await stored(page), []);
    assert.deepEqual(errors, []);
    console.log({ width, passed: 'offline follow/unfollow, privacy, sharing, reload, second tab, HPD, cancel, clear', requests: requests.length });
  } catch (error) {
    console.error(width, errors, (await page.locator('body').innerText()).slice(0, 1450));
    throw error;
  } finally { await context.close(); }

  for (const denied of [false, true]) {
    const fresh = await session(browser, width);
    try {
      if (denied) await fresh.context.addInitScript(() => {
        Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
      });
      await fresh.page.goto(origin + '/' + exactHash);
      await fresh.page.locator('.permit-card').waitFor();
      if (denied) {
        await fresh.page.getByRole('alert').filter({ hasText: /browser couldn’t open/ }).waitFor();
        assert.equal(await button(fresh.page, 'Follow this building').isDisabled(), true);
      } else {
        await button(fresh.page, 'Follow this building').waitFor();
        assert.deepEqual(await stored(fresh.page), []);
        // An aborted transaction must never show a successful follow.
        await fresh.page.evaluate(() => {
          IDBObjectStore.prototype.add = function () {
            this.transaction.abort();
            throw new DOMException('Simulated full storage', 'QuotaExceededError');
          };
        });
        await button(fresh.page, 'Follow this building')[press]();
        await fresh.page.getByRole('alert').filter({ hasText: /Couldn’t update/ }).waitFor();
        assert.deepEqual(await stored(fresh.page), []);
        assert.equal(await button(fresh.page, 'Unfollow').count(), 0);
      }
      assert.equal(await button(fresh.page, 'Share').isEnabled(), true);
      assert.deepEqual(fresh.errors, []);
      console.log({ width, denied, passed: 'fresh exact recipient' });
    } finally { await fresh.context.close(); }
  }
}
