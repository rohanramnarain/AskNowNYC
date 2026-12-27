// Print only aggregate measurements. Keep raw requests and any project usage exports in .cache.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cases } from './audit-tool-cases.mjs';

const read = name => JSON.parse(readFileSync('.cache/b36/' + name + '.json', 'utf8'));
const disk = read('disk');
const temporary = read('private');
const journey = read('disk-journey');
const checkReuse = process.argv.includes('--check-reuse');
const layouts = ['desktop', 'mobile'];
const mb = n => (n / 1e6).toFixed(2);
const pair = (a, b) => mb(a) === mb(b) ? mb(a) : mb(a) + ' / ' + mb(b);
const total = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
const key = row => row.layout + '/' + row.label;
const expected = layouts.flatMap(layout => cases.map(([, label]) => key({ layout, label }))).sort();
const retested = new Set();
function checkBuild(data) {
  assert.equal(data.build, disk.build);
  assert.equal(data.chrome, disk.chrome);
  assert.equal(data.capabilities, disk.capabilities);
}
function validate(data, profile) {
  checkBuild(data);
  assert.equal(data.profile, profile);
  if (data.failures.length && process.argv.includes('--include-retests')) {
    const retry = read(profile + '-sample');
    checkBuild(retry);
    assert.equal(retry.profile, profile);
    assert.ok(retry.started >= data.started);
    assert.deepEqual(retry.failures, []);
    assert.deepEqual(retry.results.map(key).sort(), data.failures.map(key).sort());
    for (const row of retry.results) retested.add(row.label);
    data.results.push(...retry.results);
  } else assert.deepEqual(data.failures, []);
  assert.deepEqual(data.results.map(key).sort(), expected);
  for (const row of data.results) {
    assert.equal(row.id, cases.find(([, label]) => label === row.label)[0]);
    for (const visit of [row.cold, row.warm]) {
      assert.equal(visit.hosting + visit.thirdParty, total(visit.requests, 'bytes'));
      assert.ok(visit.bytes > 0 && visit.bytes >= visit.workerBytes);
    }
  }
}
validate(disk, 'disk');
validate(temporary, 'private');
checkBuild(journey);
assert.deepEqual(journey.failures, []);
const sameTab = layouts.map(layout => journey.results.filter(r => r.layout === layout));
assert.deepEqual(sameTab[0].map(r => r.label), sameTab[1].map(r => r.label));
assert.equal(sameTab[0].at(-1).label, 'After New question');
if (checkReuse) {
  assert.equal(journey.profile, 'disk');
  for (const rows of sameTab) {
    assert.deepEqual(rows.map(r => r.label), ['Homepage', 'Public restrooms', 'Public seating', 'Step-free stations',
      'Street trees', 'HPD violations', 'Permit history', 'Bus timepoints', 'Law summary with semantic ranking',
      'Public restrooms', 'After New question']);
    assert.equal(rows.at(-1).workerCount, 0, 'A worker survived the final reset');
    assert.equal(rows.at(-1).workerBytes, 0);
    assert.equal(rows.at(-2).hosting + rows.at(-2).thirdParty, 0, 'Revisiting restrooms transferred a body');
    for (const row of rows) {
      assert.ok(row.bytes > 0 && row.bytes >= row.workerBytes);
      assert.equal(row.hosting + row.thirdParty, total(row.requests, 'bytes'));
    }
  }
  for (const profile of [disk, temporary]) {
    const repeats = profile.results.filter(row => row.warm.hosting + row.warm.thirdParty > 0);
    assert.deepEqual(repeats.map(key), [], 'Unexpected repeat downloads');
  }
}

console.log('# AskNowNYC · ' + (checkReuse ? 'B36.2' : 'B36.1') + ' browser measurements\n');
console.log('Build ' + disk.build + ' in headless Chrome ' + disk.chrome + '. ' + disk.capabilities +
  ' registered capabilities, ' + cases.length + ' examples, ' + 4 * expected.length + ' individual page visits. ' +
  'Desktop used 1440 × 960 and mobile used 390 × 844 with touch emulation. See [the audit method](../plan.md#b36--performance-privacy-and-spark-capacity).');
if (retested.size) console.log('\nThe final measurements include corrected browser replays for ' + [...retested].join(', ') + '.');
console.log('\nAll sizes are decimal MB. Cold includes the page and the selected lookup. Repeat opens the same lookup in another tab in that profile. ' +
  'Download columns count local response bodies after compression. External files were mirrored locally and counted separately. ' +
  'A zero can still involve cache validation requests. Memory includes the page and workers after the result settles. Worker memory is a subset of that total. ' +
  'Each cell shows desktop / mobile, or one value when they round to the same size.');
for (const profile of [disk, temporary]) {
  console.log(profile === disk ? '\n## Chrome with a disk cache\n' : '\n## Chrome with a temporary in-memory cache\n');
  console.log('| Lookup | Site cold | Site repeat | External cold | External repeat | Repeat 304s | Memory cold | Memory repeat | Workers cold |');
  console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const [, label] of cases) {
    const rows = layouts.map(layout => profile.results.find(r => r.label === label && r.layout === layout));
    const measure = (visit, field) => pair(...rows.map(row => row[visit][field]));
    const checks = [...new Set(rows.map(row => row.warm.revalidations))].join(' / ');
    console.log('| ' + [label, measure('cold', 'hosting'), measure('warm', 'hosting'), measure('cold', 'thirdParty'),
      measure('warm', 'thirdParty'), checks, measure('cold', 'bytes'), measure('warm', 'bytes'), measure('cold', 'workerBytes')].join(' | ') + ' |');
  }
  const repeat = profile.results.filter(r => r.warm.hosting + r.warm.thirdParty > 0);
  console.log('\n' + repeat.length + ' of ' + profile.results.length + ' repeat visits transferred a response body. ' +
    'Revalidations returning HTTP 304 totaled ' + total(profile.results.map(r => r.warm), 'revalidations') + '.');
}

console.log('\n## Several questions in one tab\n');
console.log('Each download is the additional transfer for that step. Memory is the current total after each step. ' +
  'The last row measures the cleared page immediately after choosing New question.\n');
console.log('| Step | Site | External | Memory | Worker memory | Workers | HTTP 304s |');
console.log('|---|---:|---:|---:|---:|---:|---:|');
for (const [i, { label }] of sameTab[0].entries()) {
  const values = ['hosting', 'thirdParty', 'bytes', 'workerBytes'].map(field => pair(...sameTab.map(rows => rows[i][field])));
  const counts = ['workerCount', 'revalidations'].map(field => [...new Set(sameTab.map(rows => rows[i][field]))].join(' / '));
  console.log('| ' + [label, ...values, ...counts].join(' | ') + ' |');
}
if (checkReuse) console.log('\nCompare with the [original measurements](b36-tool-audit.md). The nine questions use a disk profile. The separate 50-case matrix uses both profile types.');
console.log('\n## Reproduce locally\n');
console.log('Use Node 20.19+, Playwright and Chrome. Set \x60ASKNOWNYC_PLAYWRIGHT\x60 to the Playwright module path and \x60ASKNOWNYC_CHROME\x60 to the Chrome executable if not using the defaults. ' +
  'The [runner](../scripts/audit-tool-downloads.mjs) requires the two pinned heat CSVs and the pinned tokenizer, configuration and quantized ONNX files in the local caches specified at the top. It stops when fixtures are missing. ' +
  'No login or Firebase connection is needed for these browser measurements.\n');
console.log('\x60\x60\x60sh\nnpm run build\nnode scripts/audit-tool-downloads.mjs\nnode scripts/audit-tool-downloads.mjs --private\nnode scripts/audit-tool-downloads.mjs --journey');
if (checkReuse) {
  console.log('node scripts/audit-tool-downloads.mjs --cache-check\nnode scripts/audit-tool-downloads.mjs --cache-check --private');
}
console.log('node scripts/report-tool-audit.mjs' + (checkReuse ? ' --check-reuse' : '') + '\n\x60\x60\x60');
