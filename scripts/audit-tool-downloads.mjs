// B36. Production build on loopback only. Playwright routing would disable the HTTP cache.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { accessSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';
import { stored } from './check-building-watchlist.mjs';
import { examples } from './bus-timepoint-examples.mjs';
import { addressCases, selectAddress } from './address-examples.mjs';
import { treeExamples } from './street-tree-examples.mjs';
import { stormwaterAddresses } from './stormwater-examples.mjs';
import { cases } from './audit-tool-cases.mjs';

const read = path => readFileSync(path, 'utf8');
const registry = ['registry', 'snapshot-map-tools'].flatMap(file =>
  [...read('src/capabilities/' + file + '.ts').matchAll(/\bid:\s*'([\w.]+)',\s*area:\s*'/g)].map(m => m[1]));
assert.ok(registry.length > 0);
assert.deepEqual(new Set(cases.map(([id]) => id).filter(id => id.includes('.'))), new Set(registry));
const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const rules = JSON.parse(read('firebase.json')).hosting.headers;
const files = new Map(readdirSync('dist', { recursive: true, withFileTypes: true }).filter(e => e.isFile())
  .map(e => {
    const path = resolve(e.parentPath ?? e.path, e.name);
    return [path.slice(resolve('dist').length), path];
  }));
assert.ok(![...files.keys()].some(p => /b41-(audit|provenance)/i.test(p)), 'Use the standard production build');
files.set('/', files.get('/index.html'));
files.set('/search-performance/', files.get('/search-performance/index.html'));
const timepoints = process.argv.includes('--timepoints');
const addresses = process.argv.includes('--addresses');
const trees = process.argv.includes('--trees');
const flood = process.argv.includes('--flood');
if (!timepoints && !addresses && !trees && !flood) {
  const model = read('src/search/embedding.ts').match(/embeddingRevision = '([a-f0-9]+)'/)[1];
  for (const path of ['config.json', 'tokenizer_config.json', 'tokenizer.json', 'onnx/model_quantized.onnx']) {
    files.set('/mirror/Xenova/all-MiniLM-L6-v2/resolve/' + model + '/' + path,
      '.cache/minilm/Xenova/all-MiniLM-L6-v2/' + model + '/' + path);
  }
  files.set('/mirror/NTA_Outdoor_Heat_Index.csv', '.cache/urban-heat/heat-index.csv');
  files.set('/mirror/air_temp_nta.csv', '.cache/urban-heat/air-temp-pinned.csv');
  for (const [url, path] of files) if (url.startsWith('/mirror/')) accessSync(path);
}

const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.gz': 'application/gzip',
  '.ico': 'image/x-icon', '.csv': 'text/csv', '.png': 'image/png' };
function matches({ source, regex }, url) {
  if (regex) return new RegExp(regex).test(url);
  const pattern = source.replaceAll('.', '\\.').replaceAll('**', '§').replaceAll('*', '[^/]*').replaceAll('§', '.*');
  return new RegExp('^' + pattern + '$').test(url);
}
const resources = new Map();
function resource(url) {
  if (resources.has(url)) return resources.get(url);
  const path = files.get(url);
  const ext = extname(path);
  const headers = { 'cache-control': 'public,max-age=3600', 'content-type': mime[ext] || 'application/octet-stream' };
  for (const rule of rules) if (matches(rule, url)) {
    for (const h of rule.headers) headers[h.key.toLowerCase()] = h.value;
  }
  // Enable per-page memory attribution, keep external fetches local and preserve the app's integrity checks.
  headers['cross-origin-opener-policy'] = 'same-origin';
  headers['cross-origin-embedder-policy'] = 'require-corp';
  headers['content-security-policy'] = headers['content-security-policy'].replace(/connect-src [^;]*/, "connect-src 'self'");
  let body = readFileSync(path);
  if (url.startsWith('/assets/embed-browser-')) {
    body = Buffer.from(body.toString().replace('https://huggingface.co/', origin + '/mirror/'));
  }
  if (['.js', '.mjs', '.html', '.css', '.json', '.wasm', '.csv'].includes(ext)) {
    body = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
    headers['content-encoding'] = 'br';
  }
  headers.etag = '"' + body.length + '"';
  resources.set(url, { headers, body });
  return resources.get(url);
}
let requests = [];
const violations = [];
const server = createServer((req, res) => {
  if (req.method !== 'GET' || !files.has(req.url) || req.headers.host !== new URL(origin).host ||
      req.headers.range || req.headers['content-length'] || req.headers['transfer-encoding'] ||
      /360[+ ]Adams|375[+ ]Pearl|101[+ ]Post|76[+ ]Dinsmore|8122[+ ]3 Ave|314[+ ]Pacific|851[+ ]Grand|89-?27|219-?55|10[+ ]Richmond|question-v1/i.test(JSON.stringify(req.headers).replaceAll('%20', ' '))) {
    violations.push('Unexpected request');
    res.writeHead(403).end();
    return;
  }
  const { headers, body } = resource(req.url);
  const cached = req.headers['if-none-match'] === headers.etag;
  requests.push({ file: req.url, status: cached ? 304 : 200, bytes: cached ? 0 : body.length });
  if (cached) res.writeHead(304, headers).end();
  else res.writeHead(200, { ...headers, 'content-length': body.length }).end(body);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const heat = JSON.parse(read('public/urban-heat/PROVENANCE.json'));
const mirrors = [heat.heatIndex, heat.summerAirTemperature].map(item => item.pinnedBrowserDownload);
async function exercise(page, [id, , prompt, evidence, mode, extra], warm) {
  if (page.url() === 'about:blank') await page.goto(origin + (id === 'performance' ? '/search-performance/' : '/'));
  const field = page.getByRole('textbox', { name: 'Your question' });
  if (!prompt) return page.locator('body').filter({ hasText: evidence }).waitFor();
  if (mode === 'address') return selectAddress(page, prompt, evidence);
  await field.fill(prompt);
  if (mode === 'suggest') return page.getByRole('option', { name: evidence }).first().waitFor();
  await page.locator('form.query button[type=submit]').click();
  const reply = page.locator('.conversation-reply').first();
  if (mode === 'timepoints') await page.getByRole('button', { name: 'Load timepoint data' }).click();
  if (mode === 'school') await reply.getByRole('list', { name: 'Schools', exact: true })
    .getByRole('button', { name: /P\.S\. 261 Zipporiah Mills/ }).click();
  await reply.filter({ hasText: evidence }).waitFor();
  if (mode === 'trees') {
    await reply.getByText(extra, { exact: true }).waitFor();
    await reply.locator('.street-tree-roads[d^="M"]').waitFor({ state: 'attached' });
  }
  if (mode === 'flood') await reply.locator('.local-map-streets[d^="M"]').waitFor({ state: 'attached' });
  if (mode === 'hybrid') await reply.filter({ hasText: /Keyword \+ semantic search/ }).waitFor();
  if (mode === 'saver') await reply.filter({ hasText: /Keyword matches/ }).waitFor();
  if (mode === 'watch') {
    const button = name => page.getByRole('button', { name, exact: true });
    if (!warm) await button('Follow this building').click();
    await button('Unfollow').waitFor();
    await page.getByRole('navigation').getByRole('button', { name: 'My watchlist' }).click();
    await page.getByRole('dialog').filter({ hasText: /375 Pearl/i }).waitFor();
  }
}

async function openTab(context, saver) {
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  await page.addInitScript(({ mirrors, saver }) => {
    window.auditTasks = [];
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) window.auditTasks.push(entry.duration);
    }).observe({ type: 'longtask' });
    if (saver) Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
    const original = window.fetch.bind(window);
    window.fetch = (resource, options) => mirrors.includes(resource)
      ? original('/mirror/' + resource.split('/').pop(), options) : original(resource, options);
  }, { mirrors, saver });
  page.on('pageerror', err => violations.push(err.name));
  page.on('websocket', () => violations.push('unexpected socket'));
  return page;
}

async function measure(context, scenario, warm, existing) {
  requests = [];
  const page = existing ?? await openTab(context, scenario[4] === 'saver');
  try {
    const start = performance.now();
    await exercise(page, scenario, warm);
    const resultMs = Math.round(performance.now() - start);
    if (process.env.ASKNOWNYC_SCREENSHOTS && scenario[0] === 'home' && !warm && !existing) {
      await page.screenshot({ path: '.cache/b36/home-' + page.viewportSize().width + '.png' });
    }
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => !document.querySelector('.reply-activity'));
    // Include async cartography requested after the first text is painted.
    let count;
    do {
      count = requests.length;
      await page.waitForTimeout(250);
    } while (requests.length !== count);
    const memory = await page.evaluate(async () => {
      const { breakdown, bytes } = await performance.measureUserAgentSpecificMemory();
      const workers = breakdown.filter(b => b.attribution.some(a => a.scope === 'DedicatedWorkerGlobalScope'));
      return { bytes, workerBytes: workers.reduce((n, b) => n + b.bytes, 0), workerCount: workers.length };
    });
    assert.ok(memory.bytes > 0);
    if (!warm && !existing) assert.ok(requests.some(r => r.status === 200 && r.file.endsWith('/')), 'Missing cold HTML');
    if (page.workers().length) assert.ok(memory.workerBytes > 0, 'Missing worker memory');
    const totals = { hosting: 0, thirdParty: 0, revalidations: 0 };
    for (const { file, status, bytes } of requests) {
      totals[file.startsWith('/mirror/') ? 'thirdParty' : 'hosting'] += bytes;
      if (status === 304) totals.revalidations++;
    }
    assert.deepEqual(violations, []);
    const longestTaskMs = await page.evaluate(() => Math.max(0, ...window.auditTasks.splice(0)));
    return { ...totals, ...memory, resultMs, longestTaskMs, requests };
  } catch (error) {
    console.error((await page.locator('.conversation-reply').allInnerTexts()).join(' ').slice(0, 300),
      requests.map(r => r.file), error.message.slice(0, 350));
    throw error;
  } finally { if (!existing) await page.close(); }
}

const report = { started: new Date().toISOString(), build: read('dist/index.html').match(/src="([^"]+\.js)"/)[1],
  capabilities: registry.length, results: [], failures: [] };
const out = '.cache/b36';
mkdirSync(out, { recursive: true });
const launch = { headless: true, executablePath: process.env.ASKNOWNYC_CHROME,
  args: ['--enable-blink-features=ForceEagerMeasureMemory', '--no-proxy-server',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] };
const busCases = examples.map(([route, from, to, averages]) => [
  'mta.bus_performance', route.split(' ')[0], `Compare ${route} timepoints from ${from} to ${to}.`,
  new RegExp(averages[1].replace('.', '\\.') + ' min'), 'timepoints',
]);
const treeCases = treeExamples.map(({ label, mailing, confirmed, newer }) => [
  'street_trees.nearby', label, 'Which street trees grow near ' + mailing + '?',
  new RegExp(confirmed + ' confirmed street trees'), 'trees', newer + ' newer plantings',
]);
const floodCases = stormwaterAddresses.map(([address, borough, zip, answer]) => [
  'stormwater.depth_bands', address, `Does the stormwater map show flooding around ${address}, ${borough} ${zip}?`,
  new RegExp(answer), 'flood',
]);
const ephemeral = process.argv.includes('--private');
const checkCache = process.argv.includes('--cache-check');
const journey = process.argv.includes('--journey');
const pattern = process.argv.slice(2).find(a => !a.startsWith('--'));
report.profile = ephemeral ? 'private' : 'disk';
const output = out + '/' + report.profile + (addresses ? '-addresses' : timepoints ? '-timepoints' : trees ? '-trees' : flood ? '-flood' : journey ? '-journey' : pattern ? '-sample' : '') + '.json';

function inspect(request) {
  if (!request.url().startsWith(origin + '/') || request.method() !== 'GET' || request.postData()) violations.push('Unexpected browser request');
}

// Check what stays resident across New question, including a second visit to the same tool.
async function runJourney(context, layout) {
  const page = await openTab(context, false);
  context.on('request', inspect);
  try {
    for (const label of ['Homepage', 'Public restrooms', 'Public seating', 'Step-free stations', 'Street trees',
      'HPD violations', 'Permit history', 'Bus timepoints', 'Law summary with semantic ranking', 'Public restrooms']) {
      const scenario = cases.find(c => c[1] === label);
      const step = await measure(context, scenario, false, page);
      report.results.push({ label, layout, ...step });
      console.log(layout, label, step.hosting, step.bytes, step.workerBytes);
      if (scenario[4] === 'hybrid' && process.argv.includes('--idle-law')) {
        const idle = performance.now();
        while (page.workers().length && performance.now() - idle < 20000) await page.waitForTimeout(250);
        assert.equal(page.workers().length, 0);
        const settled = await measure(context, cases[0], false, page);
        assert.match(await page.locator('.conversation-reply').innerText(), /68°F/);
        assert.equal(settled.hosting + settled.thirdParty, 0);
        report.results.push({ label: 'Law answer after idle', layout, ...settled });
        console.log(layout, 'law result retained after idle', settled.bytes, settled.workerBytes);
      }
      if (scenario[2]) {
        await page.locator('.conversation-reply').getByRole('button', { name: 'New question', exact: true }).click();
        await page.locator('.conversation-reply').waitFor({ state: 'hidden' });
      }
    }
    const end = await measure(context, cases[0], false, page);
    report.results.push({ label: 'After New question', layout, ...end });
    writeFileSync(output, JSON.stringify(report, null, 2));
  } finally { await page.close(); context.off('request', inspect); }
}

async function checkDownloads(context, layout) {
  const page = await openTab(context, false);
  const button = name => page.getByRole('button', { name, exact: true });
  const ask = label => exercise(page, cases.find(c => c[1] === label), false);
  const cached = () => page.evaluate(async () => {
    const cache = await caches.open('asknownyc-snapshots-v1');
    return (await cache.keys()).map(key => key.url);
  });
  async function cleared() {
    // Worker close notifications can trail the UI event.
    for (let i = 0; i < 60 && page.workers().length; i++) await page.waitForTimeout(50);
    assert.equal(page.workers().length, 0, 'worker retained after reset');
  }
  const reset = async () => {
    await button('New question').click();
    await page.locator('.conversation-reply').waitFor({ state: 'hidden' });
    if (await page.evaluate(() => navigator.onLine)) await cleared();
  };
  context.on('request', inspect);
  try {
    // An old citywide entry may still be present when a new app bundle loads.
    // Keep only markers here so the v1 packs don't ship with the app.
    await page.goto(origin);
    const oldAddresses = origin + '/addresses/nyc-oti-20260707-28b969f3a848.tsv.gz';
    const oldPack = origin + '/bus-performance/timepoints-91273e98170a4eba.bin';
    await page.evaluate(async keys => {
      const cache = await caches.open('asknownyc-snapshots-v1');
      for (const key of keys) await cache.put(key, new Response('old pack'));
    }, [oldAddresses, oldPack]);
    await ask('Street trees');
    assert.ok(!(await cached()).includes(oldAddresses), 'Superseded address pack was retained');
    await reset();
    await ask('Bus timepoints');
    assert.ok(!(await cached()).includes(oldPack), 'Superseded bus pack was retained');
    await reset();
    await ask('Building watchlist');
    const saved = await stored(page);
    assert.equal(saved.length, 1);
    await button('Close watchlist').click();
    await reset();
    const keys = await cached();
    // The four versioned packs, their manifests, and the shared district and
    // BikeStat map assets should be the only saved downloads.
    assert.equal(keys.length, 10);
    assert.ok(keys.includes(origin + '/boundaries/districts.json'));
    for (const key of keys) {
      const url = new URL(key);
      assert.equal(url.origin, origin);
      assert.ok(files.has(url.pathname));
      assert.equal(url.search + url.hash, '');
      assert.match(url.pathname, /^\/(?:boundaries\/districts\.json$|(?:addresses|street-trees|bus-performance|permit-history|bikestat)\/)/);
    }
    console.log(layout, 'public files only, watchlist saved, workers released');
    const start = requests.length;
    await context.setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    for (const scenario of addressCases) await exercise(page, scenario, true);
    console.log(layout, 'all five boroughs autocomplete offline after release');
    for (const label of ['Street trees', 'Bus timepoints', 'Permit history']) {
      const scenario = cases.find(c => c[1] === label);
      // This tab already granted permission to load the timepoints.
      await exercise(page, scenario.slice(0, 4), true);
      await reset();
      console.log(layout, label, 'offline after release');
    }
    assert.equal(requests.length, start);
    await context.setOffline(false);
    await page.waitForFunction(() => navigator.onLine);
    await cleared();

    // Corrupt the cached tree pack and evict the address file. Clear HTTP
    // cache too so that recovery must go back to the fixed public files.
    await page.evaluate(async () => {
      const cache = await caches.open('asknownyc-snapshots-v1');
      for (const key of await cache.keys()) {
        if (key.url.endsWith('.tsv.gz') && key.url.includes('/addresses/')) await cache.delete(key);
        if (key.url.endsWith('.bin.gz')) await cache.put(key, new Response('corrupt'));
      }
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.clearBrowserCache');
    await ask('Street trees');
    await reset();
    for (const suffix of ['.tsv.gz', '.bin.gz']) {
      assert.equal(requests.slice(start).filter(r => r.file.endsWith(suffix) && r.status === 200).length, 1);
    }
    assert.deepEqual((await cached()).sort(), keys.sort());
    // Also exercise hosts that apply Content-Encoding: gzip themselves.
    const addressFile = keys.find(key => key.endsWith('.tsv.gz') && key.includes('/addresses/'));
    await page.evaluate(async key => {
      const cache = await caches.open('asknownyc-snapshots-v1');
      const pack = await cache.match(key);
      await cache.put(key, new Response(pack.body.pipeThrough(new DecompressionStream('gzip'))));
    }, addressFile);
    const beforeDecoded = requests.length;
    await ask('Street trees');
    await reset();
    assert.ok(!requests.slice(beforeDecoded).some(r => r.file.endsWith('.tsv.gz')));
    await page.evaluate(() => caches.open('unrelated-test').then(() => true));
    await button('About and coverage').click();
    await button('Clear saved downloads').click();
    await page.getByText('Saved downloads cleared. Your watchlist is unchanged.', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => caches.keys()), ['unrelated-test']);
    assert.deepEqual(await stored(page), saved);
    await button('Close about').click();
    await page.evaluate(() => Object.defineProperty(window, 'caches', {
      get() { throw new DOMException('Storage denied', 'SecurityError'); },
    }) && true);
    await ask('Public restrooms');
    await reset();
    assert.deepEqual(violations, []);
    console.log(layout, 'corruption, eviction, clearing downloads, watchlist preservation and page storage denial passed');
    report.results.push({ layout, passed: true });
  } catch (error) {
    console.error(layout, (await page.locator('.conversation-reply').allInnerTexts()).join(' ').slice(0, 160));
    throw error;
  } finally { context.off('request', inspect); await page.close(); }
}

async function runLayout(mobile) {
  const layout = mobile ? 'mobile' : 'desktop';
  const opts = { viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce' };
  // Empty userDataDir is a fresh, temporary profile. Never attach to a resident's browser.
  const disk = ephemeral ? null : await chromium.launchPersistentContext('', { ...launch, ...opts });
  const browser = disk ? disk.browser() : await chromium.launch(launch);
  report.chrome = browser.version();
  const reset = disk && await disk.newCDPSession(disk.pages()[0]);
  try {
    if (checkCache) return await checkDownloads(disk ?? await browser.newContext(opts), layout);
    if (journey) return await runJourney(disk ?? await browser.newContext(opts), layout);
    for (const scenario of addresses ? addressCases : timepoints ? busCases : trees ? treeCases : flood ? floodCases : cases) {
      const [id, label] = scenario;
      if (pattern && !new RegExp(pattern, 'i').test(label)) continue;
      if (reset) {
        await reset.send('Network.clearBrowserCache');
        await reset.send('Storage.clearDataForOrigin', { origin, storageTypes: 'all' });
      }
      const context = disk ?? await browser.newContext(opts);
      context.on('request', inspect);
      try {
        const cold = await measure(context, scenario, false);
        const warm = await measure(context, scenario, true);
        report.results.push({ id, label, layout, cold, warm });
        console.log(layout, label, cold.hosting, warm.hosting, cold.bytes, warm.bytes);
      } catch {
        report.failures.push({ label, layout });
        console.error('FAILED', layout, label);
      } finally {
        context.off('request', inspect);
        if (!disk) await context.close();
      }
      assert.deepEqual(violations, []);
      writeFileSync(output, JSON.stringify(report, null, 2));
    }
  } finally {
    if (disk) await disk.close();
    else await browser.close();
  }
}

try {
  for (const mobile of [false, true]) await runLayout(mobile);
  assert.ok(report.results.length);
  assert.deepEqual(report.failures, []);
  if (timepoints || addresses || trees || flood) {
    const file = addresses ? JSON.parse(read('dist/addresses/manifest.json'))
      : trees ? JSON.parse(read('dist/street-trees/PROVENANCE.json'))
      : flood ? JSON.parse(read('dist/stormwater/PROVENANCE.json'))
      : JSON.parse(read('dist/bus-performance/TIMEPOINT-PROVENANCE.json')).asset;
    const pack = addresses ? '/addresses/' + file.asset : (trees ? '/street-trees/' : flood ? '/stormwater/' : '/bus-performance/') + file.file;
    assert.equal(report.results.length, (addresses ? addressCases : trees ? treeCases : flood ? floodCases : busCases).length * 2);
    const paths = visit => visit.requests.map(r => r.file).sort();
    for (const { cold, warm } of report.results) {
      assert.deepEqual(cold.requests.filter(r => r.file === pack), [{ file: pack, status: 200, bytes: file.bytes }]);
      assert.deepEqual(paths(cold), paths(report.results[0].cold), 'Cold requests varied by input or layout');
      assert.deepEqual(paths(warm), paths(report.results[0].warm), 'Warm requests varied by input or layout');
      assert.equal(warm.hosting + warm.thirdParty, 0);
      assert.equal(cold.thirdParty, 0);
      assert.equal(cold.workerCount, trees || flood ? 2 : 1);
    }
    for (const layout of ['desktop', 'mobile']) {
      const rows = report.results.filter(row => row.layout === layout);
      const mean = key => Math.round(rows.reduce((n, row) => n + row.cold[key], 0) / rows.length);
      console.log(layout, 'mean cold download, settled page and worker bytes', mean('hosting'), mean('bytes'), mean('workerBytes'));
    }
    console.log('All inputs used the same fixed requests, no ranges and zero repeat body bytes.');
  }
  console.log('Passed', report.results.length, checkCache ? 'cache checks' : journey ? 'journey steps' : 'cold/warm pairs');
} finally { server.close(); }
