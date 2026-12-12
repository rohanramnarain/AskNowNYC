import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(process.argv[2] ?? 'dist');
const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const transfer = JSON.parse(await readFile(new URL('../evaluation/b3/fresh-law-transfer-questions.json', import.meta.url), 'utf8'));
const formerModelCases = transfer.questions.filter(({ id }) => ['K08', 'K10'].includes(id));
const heatScoresUrl = 'https://raw.githubusercontent.com/BetaNYC/nyc-urban-heat/8b6489fde30d874df4e1d749f7e04fc9840e586f/public/NTA_Outdoor_Heat_Index.csv';
const heatSourceUrl = 'https://urbanheat.nyc/#/download';
const assets = new Map([['/', resolve(root, 'index.html')]]);
const cache = process.env.ASKNOWNYC_MODEL_CACHE;
for (const directory of ['assets', 'data', 'addresses', 'boundaries', 'neighborhood', 'boardstat', 'community-budget', 'urban-heat']) {
  for (const name of await readdir(resolve(root, directory))) assets.set(`/${directory}/${name}`, resolve(root, directory, name));
}
assets.set('/favicon.ico', resolve(root, 'favicon.ico'));
assert.ok(![...assets.keys()].some(asset => /(?:ai\.worker|web-llm|qwen)/i.test(asset)), 'The build contains a generative runtime asset');
if (cache) {
  const { embedding } = JSON.parse(await readFile(resolve(root, 'data/manifest.json'), 'utf8'));
  for (const file of ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx']) {
    const path = resolve(cache, embedding.model, embedding.revision, file);
    await stat(path);
    assets.set(`/mirror/${embedding.model}/resolve/${embedding.revision}/${file}`, path);
  }
}

const mime = { css: 'text/css', gz: 'application/gzip', html: 'text/html', js: 'text/javascript', json: 'application/json',
  ico: 'image/x-icon', mjs: 'text/javascript', wasm: 'application/wasm', webp: 'image/webp', woff2: 'font/woff2' };
const requests = [];
const server = createServer(async (request, response) => {
  requests.push([request.method, request.url]);
  const file = assets.get(request.url);
  if (request.method !== 'GET' || !file) return response.writeHead(404).end();
  try {
    const headers = { 'Content-Type': mime[file.split('.').at(-1)] ?? 'application/octet-stream',
      // This suite verifies the real keyword fallback when remote MiniLM assets are unavailable.
      'Content-Security-Policy': "default-src 'self'; connect-src 'self' https://raw.githubusercontent.com; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; worker-src 'self' blob:" };
    if (serveAddressAsHttpGzip && request.url.startsWith('/addresses/') && request.url.endsWith('.tsv.gz')) {
      headers['Content-Type'] = 'text/tab-separated-values';
      headers['Content-Encoding'] = 'gzip';
    }
    if (mirrorMiniLM && request.url.startsWith('/assets/embed-browser-')) {
      const module = (await readFile(file, 'utf8')).replaceAll('https://huggingface.co/', `${origin}/mirror/`);
      return response.writeHead(200, headers).end(module);
    }
    const { size } = await stat(file);
    response.writeHead(200, { ...headers, 'Content-Length': size });
    createReadStream(file).pipe(response);
  } catch { response.writeHead(404).end(); }
});
await new Promise((ready, fail) => server.listen(0, '127.0.0.1', ready).on('error', fail));
const origin = `http://127.0.0.1:${server.address().port}`;
let mirrorMiniLM = false;
let serveAddressAsHttpGzip = false;

// Public OTI AddressPoint locations checked against the portal's original polygons and CSV.
const heatAddresses = [
  { borough: 'Manhattan', fragment: '350 5 Av', key: 'e', label: '350 5 Ave, Manhattan 10118', neighborhood: 'Midtown-Midtown South', score: '3.4' },
  { borough: 'Bronx', fragment: '1 East 16', key: '1', label: '1 E 161 St, Bronx 10451', neighborhood: 'West Concourse', score: '3.8' },
  { borough: 'Brooklyn', fragment: '360 Adam', key: 's', label: '360 Adams St, Brooklyn 11201', neighborhood: 'DUMBO-Vinegar Hill-Downtown Brooklyn-Boerum Hill', score: '3.0' },
  { borough: 'Queens', fragment: '89-11 Merric', key: 'k', label: '89-11 Merrick Blvd, Queens 11432', neighborhood: 'Jamaica', score: '4.4' },
  { borough: 'Staten Island', fragment: '10 Richmon', key: 'd', label: '10 Richmond Ter, Staten Island 10301', neighborhood: 'West New Brighton-New Brighton-St. George', score: '2.0' },
];

async function checkUrbanHeat(page, context, touch, press, prompt, heatDownloads, observedRequests) {
  const button = 'Check outdoor heat';
  const makeQuestion = address => `How does outdoor heat around ${address} compare with the rest of NYC?`;
  const reply = page.locator('.urban-heat-reply');
  const neighborhoodMap = name => reply.getByRole('img', { name: `Map of ${name} showing the searched address`, exact: true });
  const source = reply.locator('.urban-heat-source');
  const results = [];
  const heatRequests = () => requests.filter(([, path]) => path === '/urban-heat/neighborhoods.json').length;
  const initialDownloads = heatRequests();
  await prompt.fill('How does summer heat around my address compare with the rest of NYC?');
  await press(button);
  await page.getByRole('region', { name: 'One more detail' }).getByText('What NYC street address should I check for outdoor heat exposure?', { exact: true }).waitFor();
  assert.equal(heatRequests(), initialDownloads, 'An address prompt must not load the heat snapshot');
  assert.equal(heatDownloads.length, 0, 'The publisher is only contacted once a heat lookup can run');

  for (const { borough, fragment, key, label, neighborhood, score } of heatAddresses) {
    const draft = makeQuestion(fragment);
    const caret = draft.indexOf(fragment) + fragment.length;
    await prompt.fill(draft);
    await prompt.evaluate((element, index) => element.setSelectionRange(index, index), caret);
    await prompt.press(key);
    const option = page.getByRole('option', { name: new RegExp(`^${label.replace(', ', '.*')}$`, 'i') });
    await option.waitFor();
    if (touch) await option.tap();
    else {
      // Move to the wanted option even when duplicate street names appear in another borough.
      const options = page.getByRole('option');
      const ids = await options.evaluateAll(elements => elements.map(element => element.id));
      const position = ids.indexOf(await option.getAttribute('id'));
      assert.ok(position >= 0);
      for (let step = 0; step <= position; step++) await prompt.press('ArrowDown');
      await prompt.press('Enter');
    }
    assert.equal(await prompt.inputValue(), makeQuestion(label));
    await press(button);
    const heading = reply.getByRole('heading', { name: 'Outdoor heat exposure' });
    await heading.waitFor();
    const expectedMap = neighborhoodMap(neighborhood);
    await expectedMap.waitFor();
    await source.waitFor();
    await reply.getByText('Searched address', { exact: true }).waitFor();
    const relation = score === '3.0' ? 'equal to' : Number(score) > 3 ? 'above' : 'below';
    assert.equal(await reply.locator('.urban-heat-comparison').innerText(),
      `${neighborhood} scored ${score} out of 5 for outdoor heat exposure, ${relation} the NYC average of 3.0 across 195 scored areas.`);
    assert.equal(await source.getAttribute('href'), heatSourceUrl);
    assert.ok((await source.getAttribute('rel')).split(/\s+/).includes('noreferrer'));
    assert.match(await expectedMap.locator('.urban-heat-map-neighborhood').getAttribute('d'), /^M/);
    assert.ok(await expectedMap.locator('.district-map-pin').isVisible(), 'The map shows the selected address');
    assert.ok(await heading.evaluate(element => element === document.activeElement), 'The result receives keyboard focus');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Heat results fit the viewport');
    assert.equal(page.url(), `${origin}/`, 'The address is absent from the page URL');
    results.push({ borough, neighborhood, score });
  }
  assert.equal(heatRequests(), initialDownloads + 1, 'Five lookups share one fixed local geometry download');

  await press('New question');
  await context.setOffline(true);
  const offlineStart = observedRequests.length;
  await prompt.fill(makeQuestion('the same address'));
  await press(button);
  await neighborhoodMap(results.at(-1).neighborhood).waitFor();
  assert.equal(observedRequests.length, offlineStart, 'A warm heat lookup makes no HTTP requests');
  await context.setOffline(false);

  await prompt.fill(makeQuestion('209 Joralemon St, Brooklyn 11201'));
  await press(button);
  await reply.getByText(/close to a mapped neighborhood edge/).waitFor();
  assert.equal(await reply.locator('.urban-heat-comparison').count(), 0, 'The lookup withholds a score at a boundary');
  return { boroughs: results, warmOffline: true, refusedBoundary: true };
}

let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-gpu', '--disable-background-networking'] });
  const sessions = [];
  const devices = [{ width: 1440, height: 960, saveData: true }, { width: 390, height: 844, saveData: false }];
  if (cache) devices.push({ width: 1440, height: 960, saveData: false, semantic: true });
  for (const device of devices) {
    const { width, height, saveData, semantic = false } = device;
    mirrorMiniLM = semantic;
    const touch = width < 500;
    serveAddressAsHttpGzip = touch;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
    const suspicious = [];
    const heatDownloads = [];
    const observedRequests = [];
    context.on('request', request => {
      observedRequests.push(request.url());
      if (request.url() === heatScoresUrl) heatDownloads.push(request);
      else if (!request.url().startsWith(`${origin}/`) || request.method() !== 'GET' || request.postData()) suspicious.push(request.url());
    });
    await context.addInitScript(({ saveData }) => {
      Object.defineProperty(navigator, 'gpu', { value: undefined });
      Object.defineProperty(navigator, 'connection', { value: { saveData } });
      localStorage.setItem('asknownyc.search-mode', 'ai');
      localStorage.setItem('unrelated', 'retained');
      const NativeWorker = Worker;
      window.workerNames = [];
      window.mapPoints = [];
      window.Worker = class extends NativeWorker {
        constructor(url, options) { super(url, options); window.workerNames.push(options?.name); this.nameForTest = options?.name; }
        postMessage(message, options) {
          if (message.address?.point) window.mapPoints.push(message.address.point);
          return super.postMessage(message, options);
        }
      };
    }, { saveData });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(origin);
    const prompt = page.getByRole('textbox', { name: 'Your question' });
    const press = label => page.getByRole('button', { name: label, exact: true })[touch ? 'tap' : 'click']();
    const ask = async (question, button = 'Search laws') => { await prompt.fill(question); await press(button); };
    const cited = async (content, citation, quote) => {
      const answer = page.locator('.answer-content');
      await answer.getByText(content).first().waitFor();
      await answer.getByRole('button', { name: citation }).first().click();
      await page.locator('mark').getByText(quote).waitFor();
      assert.match(await page.locator('details[open]').getByRole('link', { name: 'Open legal reference' }).getAttribute('href'), /^https:\/\/codelibrary\.amlegal\.com\//);
    };

    await ask('How many 311 requests in Brooklyn Community District 4?', 'Check 311 count');
    const districtReply = page.locator('.boardstat-reply');
    await districtReply.getByRole('textbox', { name: 'Month and year' }).fill('October 2026');
    await districtReply.getByRole('button', { name: 'Check 311 count' }).click();
    await districtReply.getByText('5,143', { exact: true }).waitFor();
    const publisher = districtReply.getByRole('link', { name: 'BetaNYC BoardStat' });
    assert.equal(await publisher.getAttribute('href'), 'https://www.beta.nyc/boardstat/district.html?geo=cd&id=304&start=2026-10-01&end=2026-10-31');
    assert.equal(requests.filter(([, path]) => path === '/boardstat/monthly-311.json').length, sessions.length + 1);

    await ask('Show the adopted budget for the same community board in FY2027.', 'Check adopted budget');
    const budgetReply = page.locator('.community-budget-reply');
    await budgetReply.getByText('$349,003', { exact: true }).waitFor();
    const breakdown = budgetReply.getByRole('table', { name: 'Adopted budget breakdown' });
    assert.deepEqual(await breakdown.getByRole('cell').allTextContents(), ['$256,628', '$31,407', '$60,968']);
    const budgetLinks = await budgetReply.getByRole('link').evaluateAll(links => links.map(link => link.href));
    assert.ok(budgetLinks.includes('https://betanyc.github.io/New-York-City-Budget/agencies/boards.html#board=474'));
    assert.ok(budgetLinks.some(link => new URL(link).hostname === 'data.cityofnewyork.us'));
    assert.equal(requests.filter(([, path]) => path === '/community-budget/adopted.json').length, sessions.length + 1);

    await ask('How many 311 requests in Brooklyn Community District 4 in December 2026?', 'Check 311 count');
    await districtReply.getByText(/That month falls outside the snapshot/).waitFor();
    assert.equal(await districtReply.locator('.boardstat-count').count(), 0);
    await press('New question');

    await ask('Is 60°F at midnight enough heat in my NYC apartment?');
    await cited(/62/, /27-2029/, /sixty-two degrees/i);
    await page.getByText(semantic ? 'Keyword + semantic search' : saveData ? /Data Saver is on/ : /Semantic search is unavailable/).waitFor();
    await ask('When are dogs allowed off leash in NYC parks?');
    await cited(/9:00 p\.m\.|9 p\.m\./i, /1-04/, /9:00 p\.m\.|9 p\.m\./i);
    await ask('Can the manufacturer charge our business a fee to collect and recycle covered electronic equipment?');
    await page.getByText('Does a contract with the manufacturer cover this charge?', { exact: true }).waitFor();
    await page.getByRole('textbox', { name: 'Your detail' }).fill('There is no written or other contractual agreement with this manufacturer.');
    await press('Search with detail');
    await cited(/Without a contract covering the fee/, /16-423/, /by contractual agreement/);
    await ask('Can I camp in an NYC park without a permit?');
    await page.getByText(/couldn’t verify a direct answer/).waitFor();
    assert.ok(await page.locator('.source-card').count());
    for (const { id, q, targets } of formerModelCases) {
      await ask(q);
      await page.getByText(/couldn’t verify a direct answer/).waitFor();
      const citations = page.locator('.source-card .source-citation');
      assert.ok(await citations.count(), `${id} must show legal sources`);
      if (semantic) {
        for (const { citation, excerpt } of targets) {
          const cards = page.locator('.source-card').filter({ has: page.locator('.source-citation').filter({ hasText: citation.split('(')[0] }) });
          assert.ok((await cards.allTextContents()).some(text => text.includes(excerpt)), `${id} must show the source text for ${citation} with hybrid search`);
        }
      }
      assert.equal(await page.locator('.answer-point').count(), 0);
    }
    await ask('Who won the Super Bowl?');
    await page.getByText(/don’t have enough evidence/).waitFor();
    await ask('§ 27-2029');
    await page.getByRole('heading', { name: 'Citation lookup' }).waitFor();
    await page.locator('.source-card').first().waitFor();

    const left = 'What’s licensed near 375 Green';
    await prompt.fill(`${left} next weekend?`);
    await prompt.evaluate((element, caret) => element.setSelectionRange(caret, caret), left.length);
    await prompt.press('w');
    const option = page.getByRole('option', { name: /375 Greenwich.*Manhattan/i });
    await option.waitFor();
    if (!touch) { await prompt.press('ArrowDown'); await prompt.press('Enter'); }
    else await option.tap();
    assert.match(await prompt.inputValue(), /375 Greenwich .*Manhattan 10013 next weekend\?$/i);
    await press('Search nearby');
    await page.locator('.neighborhood-map-stage').waitFor();
    await press('See district map');
    await page.locator('.district-map-pin').waitFor();
    await press('See nearby records');
    await page.locator('.neighborhood-map-stage').waitFor();
    const points = await page.evaluate(() => window.mapPoints);
    assert.deepEqual(points, Array(3).fill(points[0]));
    await press('New question');
    await page.getByRole('group', { name: 'Saved place' }).waitFor();
    await ask('Same address', 'Search nearby');
    await page.locator('.neighborhood-map-stage').waitFor();
    await ask('Last year', 'Search nearby');
    await page.getByText(/Historical coverage|matching dated records/i).first().waitFor();
    await press('Clear saved place');
    await page.getByRole('group', { name: 'Saved place' }).waitFor({ state: 'detached' });
    await ask('Liquor licenses near me', 'Search nearby');
    await page.getByText('What NYC street address or covered community district should I look around?', { exact: true }).waitFor();
    await press('NYC laws');
    await ask('Which Council district covers 375 Greenwich St, and what liquor licenses are nearby?', 'Continue');
    await page.getByText('Do you want the district map or nearby public records?', { exact: true }).waitFor();
    assert.ok(await page.getByRole('button', { name: 'Nearby public records', exact: true }).isVisible());
    await ask('Which City Council district covers 209 Centre Street?', 'Show districts');
    const choices = page.getByRole('listbox', { name: 'Matching NYC addresses' });
    await choices.getByRole('option', { name: /209 Centre.*Brooklyn/i }).waitFor();
    await choices.getByRole('option', { name: /209 Centre.*Manhattan/i }).waitFor();
    assert.equal(await page.locator('.district-map-pin').count(), 0);
    assert.equal(await page.evaluate(() => navigator.gpu), undefined);
    assert.deepEqual(await page.evaluate(() => [localStorage.getItem('asknownyc.search-mode'), localStorage.getItem('unrelated')]), [null, 'retained']);
    const workerNames = await page.evaluate(() => window.workerNames);
    assert.ok(workerNames.includes('asknownyc-search') && workerNames.includes('asknownyc-addresses'));
    assert.ok(!workerNames.includes('asknownyc-local-ai'));

    const cityLicensePath = '/neighborhood/city-licenses.json';
    const cityDownloads = () => requests.filter(([, path]) => path === cityLicensePath).length;
    const downloadsBefore = cityDownloads();
    const cityReply = page.locator('.neighborhood-reply');
    await ask('What’s licensed near 89-11 Merrick Blvd, Queens 11432?', 'Search nearby');
    await cityReply.getByText('Queens Community District 12', { exact: true }).waitFor();
    await cityReply.getByText(/outside SLAM’s six-district coverage/).waitFor();
    const cityCitation = cityReply.getByRole('link', { name: /DCWP license record/ }).first();
    await cityCitation.waitFor();
    assert.match(await cityCitation.getAttribute('href'), /^https:\/\/data\.cityofnewyork\.us\/resource\/w7w3-xahh\.json\?license_nbr=/);
    assert.equal(cityDownloads(), downloadsBefore + 1);
    await press('See district map');
    await page.locator('.district-map-pin').waitFor();
    await context.setOffline(true);
    const offlineStart = observedRequests.length;
    await press('See nearby records');
    await cityCitation.waitFor();
    assert.equal(observedRequests.length, offlineStart, 'A warmed City license lookup works offline');
    await context.setOffline(false);
    await press('Clear saved place');

    const heatResults = await checkUrbanHeat(page, context, touch, press, prompt, heatDownloads, observedRequests);
    assert.equal(heatDownloads.length, 1, 'The publisher receives one fixed CSV request per cold session');
    const [heatDownload] = heatDownloads;
    assert.equal(heatDownload.method(), 'GET');
    assert.equal(heatDownload.postData(), null);
    const heatHeaders = await heatDownload.allHeaders();
    for (const header of ['authorization', 'cookie', 'referer']) assert.ok(!(header in heatHeaders), `Heat CSV omits ${header}`);
    for (const { label } of heatAddresses) assert.ok(!Object.values(heatHeaders).join(' ').includes(label), 'Headers omit the address');
    assert.deepEqual(suspicious, []);
    sessions.push({ width, height, saveData, semantic, workerNames, cityLicenses: { warmOffline: true }, heatResults,
      publisherDownloads: heatDownloads.length });
    await context.close();
  }
  assert.ok(requests.every(([method, url]) => method === 'GET' && assets.has(url)), 'Only fixed public assets may be requested');
  console.log(JSON.stringify({ chrome: browser.version(), sessions, requests: requests.length }, null, 2));
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
