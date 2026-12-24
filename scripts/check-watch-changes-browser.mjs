import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { stored } from './check-building-watchlist.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const reviewed = ({ lastCheckedAt, ...baseline }) => baseline;

// The only published release is the real baseline. Later snapshots are served
// in this browser context only, with valid digests and dated catalog entries.
function releases(manifest, compressed) {
  const row = gunzipSync(compressed).toString().split('\n').find(line => line.startsWith('["1001389"'));
  const [header, payload] = row.split('\t');
  const initial = JSON.parse(payload);
  const entries = structuredClone(initial);
  const dataCenter = entries.find(item => item[2] === 'M01415768-I1-GC');
  const sprinkler = entries.find(item => item[2] === 'M01415559-I1-EW-SP');
  const scaffold = entries.find(item => item[2] === 'M01463904-I1-SC');
  dataCenter[7] = '2027-03-18';
  sprinkler[5] = 'Signed-off';
  const renewal = [...scaffold];
  [renewal[3], renewal[4], renewal[6], renewal[7]] = ['2', '768065908', '2026-12-18', '2027-06-01'];
  const addition = [...dataCenter];
  [addition[1], addition[2], addition[3], addition[4], addition[5], addition[6]] =
    ['M01999998-I1', 'M01999998-I1-GC', '1', '470007497', 'Permit Issued', '2026-12-19'];
  entries.push(renewal, addition);
  const { archives, ...original } = manifest;
  function release(date, rows, from) {
    const decoded = Buffer.from(header + '\t' + JSON.stringify(rows) + '\n');
    const bytes = gzipSync(decoded);
    const sha256 = digest(bytes);
    const version = sha256.slice(0, 16);
    return {
      compressed: bytes,
      catalog: { ...original, schema: 1, date, version, file: 'permits-' + version + '.tsv.gz', sha256, bytes: bytes.length,
        decodedBytes: decoded.length, decodedSha256: digest(decoded), counts: { buildings: 1 },
        window: { from, through: '2026-12-19' }, archives: [original] },
    };
  }
  return {
    initial: { catalog: manifest, compressed },
    later: release('2026-12-21', entries, manifest.window.from),
    partial: release('2026-12-22', entries.filter(item => item[6] >= '2026-09-01'), '2026-09-01'),
  };
}

export async function checkWatchChanges(browser, width, { session, origin, manifest, exactHash, privateFields }) {
  const sensitive = new RegExp(privateFields.source + '|101[ +]Post|26984|1064734|M01999998|470007497|768065908|watchlist|followed', 'i');
  const sources = releases(manifest, readFileSync('dist/permit-history/' + manifest.file));
  let release = sources.initial;
  const assets = new Map();
  const fixture = { get catalog() { return release.catalog; }, get compressed() { return release.compressed; }, assets };
  const { context, page, press, requests, errors } = await session(browser, width, fixture, sensitive);
  const dialog = page.getByRole('dialog', { name: 'My watchlist' });
  const panel = dialog.getByRole('region', { name: 'Building changes' });
  const header = tab => button(tab.getByRole('navigation'), 'My watchlist');
  const open = async () => {
    await header(page)[press]();
    await button(dialog, 'See changes')[press]();
  };
  try {
    await page.goto(origin + '/' + exactHash);
    await button(page, 'Follow this building')[press]();
    await button(page, 'Unfollow').waitFor();
    const [initial] = await stored(page);
    assert.equal(initial.bin, '1001389');
    assert.equal(initial.permits.length, 6);
    await open();
    await panel.getByText('No newer snapshot is available yet.').waitFor();
    assert.equal(await button(panel, 'Mark reviewed').count(), 0);
    assert.equal(await panel.locator('time').first().getAttribute('datetime'), manifest.date);
    const [checked] = await stored(page);
    assert.ok(Number.isFinite(Date.parse(checked.lastCheckedAt)));
    assert.deepEqual(reviewed(checked), initial);

    release = sources.later;
    await button(panel, 'Check again')[press]();
    await panel.getByText('4 updates since your reviewed snapshot.').waitFor();
    for (const title of ['Permit updated', 'Permit signed off', 'Renewal listed', 'Permit newly listed']) {
      await panel.getByText(title, { exact: true }).waitFor();
    }
    assert.match(await panel.innerText(), /2026-09-21 → 2027-03-18/);
    assert.match(await panel.innerText(), /Permit Issued → Signed-off/);
    const citation = panel.getByRole('link', { name: /DOB permit snapshot/ });
    assert.equal(await citation.getAttribute('href'), '/permit-history/' + sources.later.catalog.file);
    assert.deepEqual(reviewed((await stored(page))[0]), initial);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    if (process.env.PERMIT_SCREENSHOTS) await dialog.screenshot({ path: '.cache/b31.2/changes-' + width + '.png' });

    // Reload and close/reopen the list without advancing the saved baseline.
    await page.goto(origin);
    await header(page)[press]();
    await dialog.getByText(/375 Pearl Street, Manhattan/i).waitFor();
    await context.setOffline(true);
    const warmed = requests.length;
    await button(dialog, 'See changes')[press]();
    await panel.getByText(/You’re offline/).waitFor();
    assert.match(await panel.locator('.watch-checked').innerText(), /Last checked .+, 20\d\d/);
    assert.equal(await button(panel, 'Mark reviewed').count(), 0);
    assert.equal(requests.length, warmed);
    assert.deepEqual(reviewed((await stored(page))[0]), initial);

    await context.setOffline(false);
    await button(panel, 'Check again')[press]();
    await panel.getByText('4 updates since your reviewed snapshot.').waitFor();
    const other = await context.newPage();
    await other.goto(origin);
    await header(other)[press]();
    const otherDialog = other.getByRole('dialog', { name: 'My watchlist' });
    await button(otherDialog, 'See changes')[press]();
    await button(otherDialog, 'Mark reviewed').waitFor();
    assert.deepEqual(reviewed((await stored(page))[0]), initial);
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function () {
        IDBObjectStore.prototype.put = put;
        throw new DOMException('Test storage failure', 'QuotaExceededError');
      };
    });
    await button(panel, 'Mark reviewed')[press]();
    await dialog.getByRole('alert').filter({ hasText: /Couldn’t update/ }).waitFor();
    assert.deepEqual(reviewed((await stored(page))[0]), initial);
    await button(panel, 'Mark reviewed')[press]();
    await dialog.getByText('Marked reviewed.').waitFor();
    await otherDialog.getByText(/Your saved entry changed/).waitFor();
    assert.equal(await button(otherDialog, 'Mark reviewed').count(), 0);
    await other.close();

    const [accepted] = await stored(page);
    assert.equal(accepted.version, sources.later.catalog.version);
    assert.equal(accepted.date, '2026-12-21');
    assert.equal(accepted.permits.length, 8);
    assert.equal(accepted.followId, initial.followId);
    await button(dialog, 'See changes')[press]();
    await panel.getByText('No newer snapshot is available yet.').waitFor();

    // A rolling window dropping saved permits cannot be reviewed as removal.
    release = sources.partial;
    await button(panel, 'Check again')[press]();
    await panel.getByText(/outside the latest date range/).waitFor();
    assert.equal(await button(panel, 'Mark reviewed').count(), 0);
    assert.deepEqual(reviewed((await stored(page))[0]), reviewed(accepted));

    // Exercise HPD with the real 25-count baseline and a simulated new extract.
    await button(dialog, 'Close watchlist')[press]();
    await page.getByRole('textbox', { name: 'Your question' }).fill('Does the building at 101 Post Ave, Manhattan have any open housing violations?');
    await button(page, 'Check building records')[press]();
    await page.getByText('25 open HPD records', { exact: true }).waitFor();
    await button(page, 'Follow this building')[press]();
    await button(page, 'Unfollow').waitFor();
    const saved = (await stored(page)).find(entry => entry.source === 'hpd');
    assert.deepEqual(saved.counts, [13, 7, 5, 0, 0]);
    const hpd = JSON.parse(readFileSync('dist/building-records/PROVENANCE.json', 'utf8'));
    const bytes = gzipSync(JSON.stringify({ schema: 1, streets: {
      '1 POST AVENUE': [['101', 10034, 26984, 1064734, ['109', '99'], [13, 9, 4, 0, 0]]],
    } }));
    const sha256 = digest(bytes);
    const version = sha256.slice(0, 16);
    const file = 'buildings-' + version + '.json.gz';
    assets.set('/building-records/PROVENANCE.json',
      { json: { ...hpd, version, file, sha256, bytes: bytes.length, violationsUpdatedAt: '2026-12-22T12:00:00Z', counts: { streets: 1 } } });
    assets.set('/building-records/' + file, { body: bytes, contentType: 'application/gzip' });
    await header(page)[press]();
    const hpdRow = dialog.getByRole('listitem').filter({ hasText: /101 Post Ave/i });
    await button(hpdRow, 'See changes')[press]();
    await panel.getByText('Open HPD record counts changed', { exact: true }).waitFor();
    assert.match(await panel.innerText(), /Class B\s+7 → 9/);
    assert.match(await panel.innerText(), /Class C\s+5 → 4/);
    assert.deepEqual(reviewed((await stored(page)).find(entry => entry.source === 'hpd')), saved);
    await button(panel, 'Mark reviewed')[press]();
    await dialog.getByText('Marked reviewed.').waitFor();
    assert.deepEqual((await stored(page)).find(entry => entry.source === 'hpd').counts, [13, 9, 4, 0, 0]);
    assert.deepEqual(errors, []);
    console.log({ width, passed: 'real release, later DOB and HPD fixtures, review, reload, offline, cross-tab and coverage', requests: requests.length });
  } catch (error) {
    console.error(width, errors, (await page.locator('body').innerText()).slice(-3500));
    throw error;
  } finally {
    await context.close();
  }
}
