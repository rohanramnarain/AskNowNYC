import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { watchlistCases } from './check-permit-boroughs.mjs';
import { stored } from './check-building-watchlist.mjs';

const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const quoteRegex = string => string.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
const baseline = ({ lastCheckedAt, ...reviewed }) => reviewed;
const manifestPath = '/permit-history/PROVENANCE.json';
const withheldMessage = /missing or conflicting in the latest file/;

function snapshots(manifest) {
  const compressed = readFileSync('dist/permit-history/' + manifest.file);
  assert.equal(digest(compressed), manifest.sha256);
  const text = gunzipSync(compressed).toString();
  const records = watchlistCases.map(c => {
    const line = text.split('\n').find(row => row.startsWith('["' + c.bin + '"'));
    const [header, entries] = line.split('\t');
    const rows = JSON.parse(entries);
    assert.equal(rows.length, c.count);
    assert.ok(rows.some(row => row[2] === c.id && row[3] === c.seq && row[4] === c.tracking));
    return { header, rows, c };
  });

  const { archives, ...original } = manifest;
  function makeRevision(date, transform) {
    const decoded = Buffer.from(records.map(({ header, rows, c }) =>
      header + '\t' + JSON.stringify(transform(structuredClone(rows), c)) + '\n').join(''));
    const packed = gzipSync(decoded);
    const sha256 = digest(packed);
    const version = sha256.slice(0, 16);
    const catalog = { ...original, date, version, file: 'permits-' + version + '.tsv.gz',
      bytes: packed.length, sha256, decodedBytes: decoded.length, decodedSha256: digest(decoded),
      counts: { buildings: records.length }, archives: [original] };
    return { catalog, compressed: packed };
  }
  const next = makeRevision('2026-12-22', (rows, c) => {
    if (c.bin[0] !== '4') rows.find(row => row[2] === c.id && row[3] === c.seq)[7] = '2028-01-19';
    return rows;
  });
  const missing = makeRevision('2026-12-21', (rows, c) => c.bin[0] === '1' ? rows.filter(row => row[2] !== c.id) : rows);
  const stale = { ...next, catalog: { ...next.catalog, stale: true } };
  return { original: { catalog: manifest, compressed }, next, missing, stale };
}

async function confirmRecipient(browser, width, { session, origin }, sensitive, links, c) {
  const { context, page, errors, press, requests } = await session(browser, width, undefined, sensitive);
  try {
    await page.goto(links.draft);
    const text = page.getByRole('textbox', { name: 'Your question' });
    await page.getByText(/The shared link omitted the exact location/).waitFor();
    assert.equal(await text.inputValue(), 'Which construction permits were issued for [NYC address]?');
    assert.equal(requests.filter(path => path.startsWith('/permit-history/') || path.startsWith('/addresses/')).length, 0);
    await page.goto(links.exact);
    const history = page.getByRole('region', { name: 'Permit history' });
    await history.locator('.permit-card a').filter({ hasText: c.id }).waitFor();
    await button(history, 'Follow this building').waitFor();
    assert.deepEqual(await stored(page), []);
    await button(history, 'Share')[press]();
    assert.equal(await history.getByRole('checkbox', { name: 'Share this exact permit' }).isChecked(), false);
    assert.deepEqual(errors, []);
    assert.equal(new URL(links.exact).origin, origin);
  } finally {
    await context.close();
  }
}

async function runBuilding(browser, width, options, c, sources, sensitive) {
  const { session, origin, manifest } = options;
  let release = sources?.original;
  const fixture = sources ? {
    get catalog() { return release.catalog; },
    get compressed() { return release.compressed; },
  } : undefined;
  const { context, page, mobile, press, requests, errors } = await session(browser, width, fixture, sensitive);
  const nav = button(page.getByRole('navigation'), 'My watchlist');
  const dialog = page.getByRole('dialog', { name: 'My watchlist' });
  const compare = dialog.getByRole('region', { name: 'Building changes' });
  const history = page.getByRole('region', { name: 'Permit history' });
  const result = () => stored(page).then(rows => rows[0]);

  try {
    assert.ok((await page.goto(origin))?.ok());
    const input = page.getByRole('textbox', { name: 'Your question' });
    await input.fill((c.question ?? 'Show permit history for ') + c.input);
    const option = page.getByRole('listbox', { name: 'Matching NYC addresses' })
      .getByRole('option', { name: new RegExp(quoteRegex(c.label).replace(', ', '.*').replace('-', '[-–]'), 'i') });
    await option.waitFor();
    if (mobile) await option.tap();
    else {
      const index = await option.evaluate(node => Array.from(node.parentElement.children).indexOf(node));
      for (let i = 0; i <= index; i++) await input.press('ArrowDown');
      await input.press('Enter');
    }
    await button(page, 'Check permit history')[press]();
    const card = history.locator('.permit-card');
    await card.locator('a').filter({ hasText: c.id }).waitFor();
    await history.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
    assert.equal(await history.locator('.permit-job button').count(), c.count);
    assert.equal(await history.locator('.permit-location .permit-address span').innerText(), 'BIN ' + c.bin);
    const beforeFollow = requests.length;
    await button(history, 'Follow this building')[press]();
    await button(history, 'Unfollow').waitFor();
    assert.equal(requests.length, beforeFollow);
    const initial = await result();
    assert.equal(initial.bin, c.bin);
    assert.equal(initial.permits.length, c.count);
    assert.equal(initial.version, manifest.version);
    assert.doesNotMatch(JSON.stringify(initial), /"address"|"bbl"|"coordinates"|"question"|"description":/);

    await button(history, 'Share')[press]();
    const consent = history.getByRole('checkbox', { name: 'Share this exact permit' });
    assert.equal(await consent.isChecked(), false);
    await button(history, 'Share link')[press]();
    const draft = await page.evaluate(() => window.links[0].url);
    const redacted = { area: 'building-records', edit: true, question: 'Which construction permits were issued for [NYC address]?' };
    assert.equal(draft, origin + '/#question-v1=' + encodeURIComponent(JSON.stringify(redacted)));
    await consent[press]();
    await button(history, 'Share link')[press]();
    const exact = await page.evaluate(() => window.links[1].url);
    assert.equal(exact, origin + '/#question-permit-v1=' + ['rbx6-tga4', c.id, c.seq, c.tracking, manifest.version, manifest.date].join('/'));
    assert.equal(requests.length, beforeFollow);
    await nav[press]();
    await button(dialog, 'See changes')[press]();
    await compare.getByText('No newer snapshot is available yet.').waitFor();
    assert.equal(await button(compare, 'Mark reviewed').count(), 0);
    assert.deepEqual(baseline(await result()), initial);
    const initialCheck = await result();
    assert.ok(initialCheck.lastCheckedAt);
    const footprint = [...requests].sort();

    if (sources) {
      // A catalog with a stale flag or a missing in-window record cannot
      // advance the previously reviewed snapshot.
      if (c.bin[0] === '1' || c.bin[0] === '2') {
        const isMissing = c.bin[0] === '1';
        release = isMissing ? sources.missing : sources.stale;
        await button(compare, 'Check again')[press]();
        await compare.getByText(isMissing ? withheldMessage : /could not establish a current snapshot/).waitFor();
        assert.equal(await button(compare, 'Mark reviewed').count(), 0);
        assert.deepEqual(await result(), initialCheck);
      }
      release = sources.next;
      await button(compare, 'Check again')[press]();
      const unchanged = c.bin[0] === '4';
      await compare.getByText(unchanged ? /fields are unchanged/ : '1 update since your reviewed snapshot.').waitFor();
      if (!unchanged) {
        await compare.getByText('Listed expiration', { exact: true }).waitFor();
        await compare.getByText(/→ 2028-01-19/).waitFor();
      }
      assert.deepEqual(baseline(await result()), initial);
      await button(compare, 'Back to watchlist')[press]();
      await button(dialog, 'See changes')[press]();
      await button(compare, 'Mark reviewed')[press]();
      await dialog.getByText('Marked reviewed.', { exact: true }).waitFor();
      const marked = await result();
      assert.equal(marked.version, sources.next.catalog.version);
      assert.equal(marked.date, sources.next.catalog.date);
      assert.equal(marked.followId, initial.followId);
      assert.equal(marked.permits.length, c.count);
      if (!unchanged) assert.equal(marked.permits.find(p => p.key.workPermit === c.id && p.sequence === c.seq).expires, '2028-01-19');
    }

    // Cold permit worker after reload. The already-loaded app can access the
    // stored list, show the last check and delete the entry with networking off.
    const saved = await result();
    assert.ok((await page.goto(origin))?.ok());
    await nav.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await context.setOffline(true);
    const beforeOffline = requests.length;
    await nav[press]();
    await button(dialog, 'See changes')[press]();
    await compare.getByText(/You’re offline/).waitFor();
    assert.equal(await compare.locator('.watch-checked time').getAttribute('datetime'), saved.lastCheckedAt);
    assert.equal(await compare.locator('.watch-dates time').getAttribute('datetime'), saved.date);
    assert.deepEqual(await result(), saved);
    assert.equal(await button(compare, 'Mark reviewed').count(), 0);
    if (process.env.PERMIT_SCREENSHOTS) await dialog.screenshot({ path: '.cache/b31.3/' + (options.live ? 'live' : 'local') + '-' + width + '-' + c.bin + '.png' });
    await button(compare, 'Back to watchlist')[press]();
    await button(dialog, 'Unfollow BIN ' + c.bin)[press]();
    await dialog.getByText(/No buildings followed/).waitFor();
    assert.deepEqual(await stored(page), []);
    assert.equal(requests.length, beforeOffline);
    await context.setOffline(false);
    assert.ok((await page.reload())?.ok());
    await nav[press]();
    await dialog.getByText(/No buildings followed/).waitFor();
    assert.deepEqual(await stored(page), []);
    assert.deepEqual(errors, []);
    return { footprint, draft, exact };
  } catch (error) {
    console.error('Watchlist case failed', width, c.label, errors);
    throw error;
  } finally {
    await context.close();
  }
}

export async function checkWatchBoroughs(browser, width, options) {
  const addresses = watchlistCases.flatMap(c => [c.bin, c.id, c.tracking, c.input, c.label.split(',')[0]]);
  const sensitive = new RegExp(options.privateFields.source + '|' + addresses.map(quoteRegex).join('|') + '|followId|lastCheckedAt|watchlist|2028-01-19', 'i');
  const sources = options.live ? undefined : snapshots(options.manifest);
  const results = [];
  for (let i = 0; i < watchlistCases.length; i += 2) {
    const batch = watchlistCases.slice(i, i + 2);
    const outcome = await Promise.allSettled(batch.map(c => runBuilding(browser, width, options, c, sources, sensitive)));
    for (const [index, result] of outcome.entries()) {
      if (result.status === 'rejected') throw result.reason;
      results.push(result.value);
      console.log(width, batch[index].label, options.live ? 'published snapshot' : 'published baseline and simulated review', 'passed');
    }
  }
  for (const { footprint } of results) {
    assert.deepEqual(footprint, results[0].footprint, 'Initial watchlist downloads varied by address');
    assert.equal(footprint.filter(path => path === manifestPath).length, 2);
  }
  const pearl = watchlistCases[0];
  await confirmRecipient(browser, width, options, sensitive, results[0], pearl);
  console.log(width, 'all five buildings requested the same', results[0].footprint.length, 'fixed URLs before review; fresh recipient has an empty watchlist');
}
