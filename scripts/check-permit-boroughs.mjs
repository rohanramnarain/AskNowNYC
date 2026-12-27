// npm run build && node scripts/check-permit-history-browser.mjs --boroughs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expandedStreets } from '../src/addresses/codec.mjs';
import { gunzipSync } from 'node:zlib';

const frozen = JSON.parse(readFileSync('evaluation/b30/375-pearl.json', 'utf8'));
const history = 'Show permit history for ';
const adams = '360 Adams St, Brooklyn 11201';
const pearl = '375 Pearl St, Manhattan 10038';
// Expected identifiers from the pinned DOB NOW and BIS exports. A new release
// should be checked against the original records before changing these cases.
const cases = [
  ...frozen.rows.map((row, i) => ({
    question: ['What happened to the data center work at ', 'Show sprinkler permits at ', 'Show scaffold permits at '][i],
    input: i === 1 ? '375 Pearl Street' : '375 Pearl St', label: pearl, bin: row.bin, id: row.work_permit,
    seq: row.sequence_number, tracking: row.tracking_number, count: 6, frozen: row,
  })),
  { input: '375 Pearl Street', label: '375 Pearl St, Brooklyn 11201', bin: '3000261', id: '4000484', seq: '01', count: 1 },
  { input: '1 East 161st St', label: '1 E 161 St, Bronx 10451', bin: '2114490', id: 'X00942659-I1-EW-SP',
    seq: '3', tracking: '884839266', count: 4, question: 'Show sprinkler permits at ' },
  ...['732987464', '837727830', '566938626', '381398201'].map((tracking, i) => ({
    input: '360 Adams Street', label: adams, bin: '3000257', id: 'B01291732-I1-SH',
    seq: String(4 - i), tracking, count: 11, select: i > 0, question: 'Show sidewalk shed permits at ',
  })),
  { input: '8917 Sutphin Boulevard', label: '89-17 Sutphin Blvd, Queens 11435', bin: '4448759', id: 'Q01355552-I1-SF',
    seq: '1', tracking: '309952491', count: 8, question: 'Show scaffold permits at ' },
  { input: '10 Richmond Terrace', label: '10 Richmond Ter, Staten Island 10301', bin: '5000063', id: 'S01394882-I1-SC',
    seq: '1', tracking: '123033398', count: 1 },
  { input: '851 Grand Concourse', label: '851 Grand Conc, Bronx 10451', bin: '2002869', id: 'X01325370-I1-FN',
    seq: '2', tracking: '556374554', count: 19 },
  { input: '4770 Third Avenue', search: '4770 3 Ave, Bronx 10458', label: '1 Fordham Plz, Bronx 10458', bin: '2088325',
    id: 'X01166973-I1-PL', seq: '2', tracking: '383353960', count: 47 },
  { input: '54 Livingston St', search: '54 Livingston St, Brooklyn 11201', label: '56 Livingston St, Brooklyn 11201',
    bin: '3340290', id: 'B01345943-I1-SH', seq: '1', tracking: '792333311', count: 1, choose: true },
  { input: '374 Clinton St', search: '374 Clinton St, Brooklyn 11231', label: '250 GAR DEGRAW STREET, Brooklyn',
    bin: '3378558', id: 'B00816065-S3-FO', seq: '1', tracking: '238042072', count: 4, choose: true, select: true, unmapped: true },
];

export const watchlistCases = ['1001389', '2114490', '3000257', '4448759', '5000063']
  .map(bin => cases.find(candidate => candidate.bin === bin));

const date = iso => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(iso));
const normalize = text => text.replaceAll('–', '-').replace(/\s+/g, ' ').trim();
const text = async locator => normalize(await locator.innerText());
const sensitive = new RegExp([
  /375[ +]pearl|data[ +]cent|sprinkler|scaffold|sidewalk[ +]shed|permit[ +]history|[-+]?\d{2}\.\d{4,}/.source,
  ...cases.flatMap(c => [c.bin, c.id, c.tracking, c.input, c.label.split(',')[0]].filter(Boolean)),
  '118(th)? st|67(th)? ave|89[-–]?27|219[-–]?55|#question-|[1-5]\\d{9}\\b',
].join('|'), 'i');

function verifyRelease(manifest) {
  const packed = readFileSync('dist/permit-history/' + manifest.file);
  assert.equal(createHash('sha256').update(packed).digest('hex'), manifest.sha256);
  const lines = gunzipSync(packed).toString().trimEnd().split('\n');
  for (const c of cases) {
    const building = lines.find(line => line.startsWith('["' + c.bin + '"'));
    const rows = JSON.parse(building.split('\t')[1]);
    assert.equal(rows.length, c.count);
    const matching = rows.filter(row => row[2] === c.id && row[3] === c.seq && row[4] === (c.tracking ?? null));
    assert.equal(matching.length, 1);
    const [lot, filing, , , , status, issued, expires, description, work] = matching[0];
    if (c.frozen) {
      const f = c.frozen;
      assert.deepEqual(matching[0], [f.bbl, f.job_filing_number, f.work_permit, f.sequence_number, f.tracking_number,
        f.permit_status, f.issued_date.slice(0, 10), f.expired_date.slice(0, 10), f.job_description, [f.work_type]]);
    }
    assert.ok(!sensitive.test(manifest.file));
    Object.assign(c, { lot, filing, status, issued, expires, description, work });
  }
}

// A centered pin alone cannot prove which address was mapped. Use the raw city
// address coordinates and check a projected street segment underneath the pin.
const points = new Map();
const addressFile = JSON.parse(readFileSync('dist/addresses/manifest.json', 'utf8')).asset;
const addressText = [...expandedStreets(gunzipSync(readFileSync('dist/addresses/' + addressFile)).toString())].join('');
for (const c of cases.filter(c => !c.unmapped)) {
  const [street, borough] = c.label.split(', ');
  const [house, ...name] = street.split(' ');
  const start = addressText.indexOf('\n\t' + name.join(' ').toUpperCase() + '\t' + c.bin[0] + '\n');
  assert.ok(start >= 0, c.label);
  const line = addressText.slice(start, addressText.indexOf('\n\t', start + 2)).split('\n')
    .find(row => row.startsWith(house + '\t' + borough.slice(-5) + '\t'));
  assert.ok(line, c.label);
  points.set(c.label, line.split('\t').slice(2).map(Number));
}
const bikeFile = JSON.parse(readFileSync('dist/bikestat/PROVENANCE.json', 'utf8')).assets.map.file;
const districts = Object.values(JSON.parse(gunzipSync(readFileSync('dist/bikestat/' + bikeFile)).toString()).districts);

async function verifyMap(page, c) {
  const map = page.locator('.permit-location');
  assert.equal(normalize(await map.locator('.permit-address strong').innerText()), c.label);
  assert.equal(await text(map.locator('.permit-address span')), 'BIN ' + c.bin);
  if (c.unmapped) {
    assert.equal(await map.locator('.district-map-pin').count(), 0);
    assert.match(await text(map), /couldn’t verify a unique map location/);
    return;
  }
  const streets = map.locator('.local-map-streets[d^="M"]');
  await streets.waitFor({ state: 'attached' });
  assert.equal(normalize(await map.locator('svg title').textContent()), 'Building location at ' + c.label);
  assert.equal(await map.getByText('Building address', { exact: true }).count(), 1);
  const pin = map.locator('.district-map-pin');
  assert.equal(await pin.count(), 1);
  assert.equal(await pin.getAttribute('transform'), 'translate(330 220)');
  const [lon, lat] = points.get(c.label);
  const scale = (440 - 108) / .008;
  const path = await streets.getAttribute('d');
  assert.ok(districts.some(d => d.streets.some(([x, y]) => {
    const u = 330 + (x / 100000 - lon) * Math.cos(lat * Math.PI / 180) * scale;
    const v = 220 - (y / 100000 - lat) * scale;
    return u > 0 && u < 660 && v > 0 && v < 440 && path.includes('M' + u.toFixed(1) + ' ' + v.toFixed(1) + 'L');
  })), 'Wrong street backdrop at ' + c.label);
  return createHash('sha256').update(path).digest('hex');
}

async function verifyCitation({ page, context, press }, c) {
  const link = page.locator('.permit-card a');
  const url = new URL(await link.getAttribute('href'));
  const dataset = c.tracking ? 'rbx6-tga4' : 'ipu4-2q9a';
  assert.equal(url.origin + url.pathname, 'https://data.cityofnewyork.us/resource/' + dataset + '.json');
  const fields = url.searchParams.get('$select').split(',');
  for (const key of c.tracking ? ['job_filing_number', 'work_type', 'job_description', 'issued_date', 'expired_date', 'permit_status']
    : ['job__', 'job_doc___', 'permit_sequence__', 'issuance_date', 'expiration_date', 'permit_status']) assert.ok(fields.includes(key));
  const query = new URLSearchParams(url.search);
  query.delete('$select');
  assert.deepEqual(Object.fromEntries(query), c.tracking
    ? { work_permit: c.id, sequence_number: c.seq, tracking_number: c.tracking } : { permit_si_no: c.id });
  assert.ok(!url.hash && !url.username && !url.password && !/address|pearl|questions?|house_no|street_name|\bbbl\b|\bbin\b/i.test(decodeURIComponent(url.href)));
  assert.equal(await link.getAttribute('rel'), 'noreferrer');
  // Intercept this deliberate click before the network. Never call the City's API.
  let headers;
  await context.route(url.href, async route => {
    headers = await route.request().allHeaders();
    await route.fulfill({ contentType: 'text/plain', body: 'Local citation check' });
  }, { times: 1 });
  const [opened] = await Promise.all([context.waitForEvent('page'), link[press]()]);
  await opened.waitForLoadState();
  assert.equal(opened.url(), url.href);
  assert.equal(headers.referer, undefined);
  assert.equal(await opened.evaluate(() => document.referrer), '');
  await opened.close();
}

async function verifyResult(state, c) {
  const { page, press } = state;
  const card = page.locator('.permit-card');
  await card.waitFor();
  assert.equal(await text(card.locator('.permit-summary span')), c.status);
  assert.ok((await text(card)).includes('Filing ' + c.filing + ' · Sequence ' + c.seq));
  assert.deepEqual(await card.locator('.permit-dates strong').allTextContents(), [date(c.issued), date(c.expires)]);
  assert.ok((await text(card.locator('a'))).includes(c.id));
  if (c.description) {
    await card.locator('summary')[press]();
    assert.equal(await text(card.locator('.permit-description p')), normalize(c.description));
    await card.locator('summary')[press]();
  }
  const map = await verifyMap(page, c);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await verifyCitation(state, c);
  return map;
}

async function send(state, c, origin, manifest) {
  const { page, mobile, press } = state;
  const input = page.getByRole('textbox', { name: 'Your question' });
  const list = page.getByRole('listbox', { name: 'Matching NYC addresses' });
  const option = list.getByRole('option', { name: new RegExp((c.search ?? c.label).replace(', ', '.*').replace('-', '[-–]'), 'i') });
  await input.fill((c.question ?? history) + c.input);
  await option.waitFor();
  if (mobile) await option.tap();
  else {
    const i = await option.evaluate(node => Array.from(node.parentElement.children).indexOf(node));
    for (let n = 0; n <= i; n++) await input.press('ArrowDown');
    await input.press('Enter');
  }
  assert.ok(normalize(await input.inputValue()).includes(c.search ?? c.label));
  await page.getByRole('button', { name: 'Check permit history', exact: true })[press]();
  if (c.choose) {
    const choices = page.locator('.building-record-choices button');
    await choices.first().waitFor();
    assert.ok(await choices.count() > 1);
    assert.equal(await page.locator('.permit-card, .district-map-pin').count(), 0);
    await choices.filter({ hasText: c.bin })[press]();
  }
  const jobs = page.locator('.permit-job button');
  await jobs.first().waitFor();
  assert.equal(await jobs.count(), c.count);
  const initial = jobs.first();
  if (!c.select) assert.equal(await initial.getAttribute('aria-pressed'), 'true');
  if (c.label === adams) {
    assert.equal(await jobs.filter({ hasText: c.id }).count(), 4);
    assert.match(await text(initial), /B01291732-I1-SH · Seq\. 4/);
  }
  if (c.select) await jobs.filter({ hasText: c.id + ' · Seq. ' + c.seq })[press]();
  const selected = page.locator('.permit-job button[aria-pressed=true]');
  assert.equal(await selected.count(), 1);
  const label = await text(selected);
  for (const expected of [c.id + ' · Seq. ' + c.seq, c.status, date(c.issued), ...(c.tracking ? c.work : ['Plumbing'])]) {
    assert.ok(label.includes(expected), label + ' missing ' + expected);
  }
  const map = await verifyResult(state, c);
  const button = name => page.getByRole('button', { name, exact: true });
  await button('Share')[press]();
  const opt = page.getByRole('checkbox', { name: 'Share this exact permit' });
  assert.equal(await opt.isChecked(), false);
  await button('Share link')[press]();
  const draft = new URL(await page.evaluate(() => window.links.at(-1).url));
  assert.equal(draft.origin + draft.pathname + draft.search, origin + '/');
  assert.deepEqual(JSON.parse(decodeURIComponent(draft.hash.slice('#question-v1='.length))), {
    area: 'building-records', question: 'Which construction permits were issued for [NYC address]?', edit: true,
  });
  await opt[press]();
  assert.ok((await text(page.locator('.share-options'))).includes(c.id));
  await button('Share link')[press]();
  const link = await page.evaluate(() => window.links.at(-1).url);
  const key = c.tracking ? ['rbx6-tga4', c.id, c.seq, c.tracking] : ['ipu4-2q9a', c.id];
  assert.equal(link, origin + '/#question-permit-v1=' + [...key, manifest.version, manifest.date].join('/'));
  await button('New question')[press]();
  return { link, map };
}

async function receive(state, c, sent, manifest) {
  const { page, press } = state;
  await page.goto(sent.link);
  const map = await verifyResult(state, c);
  assert.equal(map, sent.map);
  const before = page.getByRole('region', { name: 'When shared' });
  assert.ok((await text(before)).includes(c.status));
  assert.ok((await text(before)).includes(date(c.expires)));
  assert.equal(await before.locator('a').getAttribute('href'), '/permit-history/' + manifest.file);
  assert.equal(await before.locator('time').getAttribute('datetime'), manifest.date);
  assert.match(await text(page.locator('.permit-comparison')), /No newer snapshot/);
  await page.getByRole('button', { name: 'Share', exact: true })[press]();
  assert.equal(await page.getByRole('checkbox', { name: 'Share this exact permit' }).isChecked(), false);
  await page.getByRole('button', { name: 'New question' })[press]();
  assert.equal(new URL(page.url()).hash, '');
}

async function withheld({ page, press }, message) {
  await page.getByText(message).first().waitFor();
  assert.equal(await page.locator('.permit-card, .permit-job, .district-map-pin').count(), 0);
  await page.getByRole('button', { name: 'Share', exact: true })[press]();
  assert.equal(await page.getByRole('checkbox', { name: 'Share this exact permit' }).count(), 0);
  await page.getByRole('button', { name: 'New question', exact: true })[press]();
}

async function checkGaps(browser, width, sender, { session, origin, manifest }, link) {
  const ask = async ({ page, press }, address) => {
    await page.getByRole('textbox', { name: 'Your question' }).fill(history + address);
    await page.getByRole('button', { name: 'Check permit history', exact: true })[press]();
  };
  for (const address of ['89-27 118 St, Queens', '219-55 67 Ave, Queens']) {
    await ask(sender, address);
    await withheld(sender, /No matching permit history/);
  }
  // An explicit stale marker is simulated in this isolated context only.
  const stale = await session(browser, width, { catalog: { ...manifest, stale: true } }, sensitive);
  try {
    await stale.page.goto(link);
    await withheld(stale, /marked stale/);
    await ask(stale, pearl);
    await withheld(stale, /marked stale/);
    assert.deepEqual(stale.errors, []);
    assert.equal(stale.requests.some(url => url.endsWith(manifest.file)), false);
  } finally {
    await stale.context.close();
  }
}

export async function checkBoroughs(browser, width, { session, origin, manifest, live, pearlOnly }) {
  verifyRelease(manifest);
  const sender = await session(browser, width, undefined, sensitive);
  const failures = [];
  const completed = [];
  let pearlLink;
  try {
    await sender.page.goto(origin);
    for (const c of cases.filter(c => !pearlOnly || c.frozen)) {
      const name = c.id + '/' + c.seq;
      let state = sender;
      try {
        const sent = await send(sender, c, origin, manifest);
        pearlLink ??= sent.link;
        state = await session(browser, width, undefined, sensitive);
        await receive(state, c, sent, manifest);
        assert.deepEqual(state.errors, []);
        assert.equal(state.requests.filter(path => path.endsWith('.tsv.gz') && path.startsWith('/permit-history/')).length, 1);
        completed.push(name);
        console.log(width, 'passed', name);
      } catch (error) {
        failures.push(name);
        console.error(width, name, state === sender ? 'sender' : 'recipient', error.message.slice(0, 290),
          (await state.page.locator('main').innerText()).slice(0, 550), state.errors);
        if (!completed.length && failures.length > 1) throw error;
        await sender.page.goto(origin);
      } finally {
        if (state !== sender) await state.context.close();
      }
    }
    assert.deepEqual(failures, []);
    if (!live && !pearlOnly) await checkGaps(browser, width, sender, { session, origin, manifest }, pearlLink);
    assert.deepEqual(sender.errors, []);
    assert.equal(sender.requests.filter(path => path.endsWith(manifest.file)).length, 1);
    console.log({ width, passed: completed.length, senderRequests: sender.requests.length });
  } finally {
    await sender.context.close();
  }
}
