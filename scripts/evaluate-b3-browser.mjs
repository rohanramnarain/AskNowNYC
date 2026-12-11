import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const input = process.argv[2];
const output = process.argv[3];
assert.ok(input && output, 'Usage: node scripts/evaluate-b3-browser.mjs <build-dir> <report.json>');
const root = resolve(input);
const mirrorRoot = resolve(process.env.ASKNOWNYC_QWEN_CACHE ?? '.cache/model-comparison/assets');
const miniLMCache = resolve(process.env.ASKNOWNYC_MODEL_CACHE ?? '.cache/minilm');
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const frozen = {
  'fresh-questions.json': '9037a57540783c727599dfb096226c97d6929c73f2b1fc98adda1fe232484c58',
  'reserve-questions.json': '7a1d3f9ed5408201d0c1bf446e2dc9a41114d2dfd22922e0513472b0e8469407',
  'blind-check-questions.json': '71392626dfa43c6c80cfb1b1ae3c8c202a4bfd09740fd323ce0f70f7b4d09994',
  'second-blind-questions.json': '6958606e4b0229015b85d91ab8d6a59ba4235a42c7197e3b85b69f25cff8d853',
  'final-blind-questions.json': '85f7109646bad7e0ebdb53495ba29341c848f364913385eaf073615643985cb5',
  'source-conditions-blind-questions.json': '83cd5c71d35339f6c84b1a0c1ad9eb45c30ef60c04e2b99eccb5c22c29a40384',
  'source-conditions-transfer-questions.json': '4ed9d37ceb46a02ff3e00653336dc5bc9499eae8a7168d6434ebbfc19c7cd937',
  'accuracy-questions.json': '349bd2dd11ff60e403f5b6f582589ec5103688ad8d16e5f5ef1a8a1dc866d87d',
  'holdout-2-questions.json': 'b0d9eb3bb28ac44cffc20c46b454815a24d7e0031aa9b635e7118425f1997853',
  'everyday-blind-questions.json': '835d6be2ef3960933060eac7a54c7219627eacba239aedb818b9e03e8b09dfd5',
  'everyday-transfer-questions.json': '21a1555c1c3c5d60e69ef53ebe7952b4dd746ad3ec26e86692038545f50efbfc',
  'general-blind-questions.json': '89229810841c541b9cb492852262e3c4fe8a9780fd4641070360dfce000814be',
  'fresh-law-transfer-questions.json': '41948dfad4ea52af5d59e7f1944731a6532c2a7627c12b8473a57283c957162d',
};
const fixture = process.env.ASKNOWNYC_B3_FIXTURE ?? 'fresh-questions.json';
const priorFixtures = ['fresh-questions.json', 'reserve-questions.json', 'blind-check-questions.json'];
const fixtureNames = fixture === 'prior-regression' ? priorFixtures
  : fixture === 'all-regressions' ? [...priorFixtures, 'second-blind-questions.json'] : [fixture];
const datasets = await Promise.all(fixtureNames.map(async name => {
  assert.ok(Object.hasOwn(frozen, name), 'Use one of the recorded B3 fixtures');
  const bytes = await readFile(new URL(`../evaluation/b3/${name}`, import.meta.url));
  assert.equal(sha(bytes), frozen[name], 'The frozen B3 suite has changed');
  return bytes;
}));
const suites = datasets.map(bytes => JSON.parse(bytes));
const corpus = suites[0].corpus;
assert.ok(suites.every(suite => suite.corpus === corpus), 'The B3 corpus snapshots do not match');
const questions = suites.flatMap(suite => suite.questions);
assert.equal(new Set(questions.map(({ id }) => id)).size, questions.length, 'Duplicate B3 case IDs');
const caseId = process.env.ASKNOWNYC_B3_CASE_ID;
const selectedQuestions = caseId ? questions.filter(({ id }) => id === caseId) : questions;
assert.ok(selectedQuestions.length > 0, 'Select a case contained in the frozen fixture');
const index = await readJson(`${root}/data/manifest.json`);
assert.equal(index.version, corpus);
const passages = await readJson(`${root}/data/${index.passages}`);
for (const { targets } of questions) {
  for (const target of targets) {
    assert.ok(passages.some(p => `${p.corpusId}:${p.sourceId}` === target.section && p.sourceUrl === target.sourceUrl
      && p.text.includes(target.excerpt)), 'Missing reference label: ' + target.section);
  }
}

const model = (await readJson(`${mirrorRoot}/assets.json`)).find(record => record.key === 'current');
assert.equal(model.version, '0.2.79');
const fromRemote = url => {
  const source = new URL(url);
  return `/mirror/${source.hostname}${source.pathname}`;
};
const assets = new Map(model.assets.map(asset => [fromRemote(asset.url), resolve(mirrorRoot, asset.path)]));
const embeddingBase = `/mirror/huggingface.co/${index.embedding.model}`;
for (const file of ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx']) {
  assets.set(`${embeddingBase}/resolve/${index.embedding.revision}/${file}`,
    resolve(miniLMCache, index.embedding.model, index.embedding.revision, file));
}
for (const dir of ['assets', 'data']) {
  for (const name of await readdir(`${root}/${dir}`)) assets.set(`/${dir}/${name}`, `${root}/${dir}/${name}`);
}
assets.set('/', `${root}/index.html`);
assets.set('/favicon.ico', `${root}/favicon.ico`);

const types = { css: 'text/css', html: 'text/html', ico: 'image/x-icon', js: 'text/javascript', mjs: 'text/javascript',
  json: 'application/json', wasm: 'application/wasm', webp: 'image/webp', woff2: 'font/woff2' };
const blocked = [];
const served = [];
let origin;
const server = createServer(async (request, response) => {
  const target = new URL(request.url, origin);
  const file = assets.get(target.pathname);
  if (target.search || request.method !== 'GET' || !file) {
    blocked.push({ method: request.method, path: target.pathname, hasQueryString: Boolean(target.search) });
    response.writeHead(404).end();
    return;
  }
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self' blob:");
  response.setHeader('Content-Type', types[file.split('.').at(-1)] ?? 'application/octet-stream');
  try {
    served.push(target.pathname);
    if (/\/(?:ai\.worker-|embed-browser-)/.test(target.pathname)) {
      // Change asset origins only, keeping the production retrieval, model and UI code intact.
      const script = (await readFile(file, 'utf8')).replace(/https:\/\/(huggingface\.co|raw\.githubusercontent\.com)\//g, `${origin}/mirror/$1/`);
      response.end(script);
    } else {
      response.setHeader('Content-Length', (await stat(file)).size);
      createReadStream(file).on('error', () => response.destroy()).pipe(response);
    }
  } catch {
    blocked.push({ method: request.method, path: target.pathname, missingLocalFile: true });
    response.writeHead(404).end();
  }
});

const playwright = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(playwright ? pathToFileURL(resolve(playwright)).href : 'playwright');
const browserPath = process.env.ASKNOWNYC_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
await new Promise((ready, reject) => server.listen(0, '127.0.0.1', ready).on('error', reject));
origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ executablePath: browserPath, args: [
    '--enable-unsafe-webgpu', '--disable-background-networking', '--disable-component-update',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
  ] });
  const context = await browser.newContext();
  const externalOrigins = new Set();
  context.on('request', request => { if (!request.url().startsWith(`${origin}/`)) externalOrigins.add(new URL(request.url()).origin); });
  await context.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.b3Events = [];
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options);
        this.addEventListener('message', ({ data }) => {
          if ((data.type === 'results' && data.done) || ['error', 'answer', 'ready'].includes(data.type)) {
            window.b3Events.push({ worker: options?.name, data });
          }
        });
      }
    };
  });
  const page = await context.newPage();
  const quotaOverrideBytes = Number(process.env.ASKNOWNYC_B3_QUOTA_BYTES || 0);
  if (quotaOverrideBytes) {
    assert.ok(Number.isSafeInteger(quotaOverrideBytes) && quotaOverrideBytes > 0, 'Use a positive integral browser quota');
    const devtools = await context.newCDPSession(page);
    await devtools.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: quotaOverrideBytes });
  }
  await page.goto(origin);
  const adapter = await page.evaluate(async () => {
    const gpu = await navigator.gpu?.requestAdapter();
    return gpu && { f16: gpu.features.has('shader-f16'), fallback: gpu.info.isFallbackAdapter, architecture: gpu.info.architecture };
  });
  assert.ok(adapter?.f16 && !adapter.fallback, 'Hardware WebGPU with shader-f16 is required for comparison');
  const radio = page.getByRole('radio', { name: 'Local AI' });
  await page.waitForFunction(() => !document.querySelector('input[value="ai"]').disabled);
  if (!await radio.isChecked()) await radio.check();
  const report = { corpus, fixtureSha256: sha(Buffer.concat(datasets)), fixtures: fixtureNames, model: { id: model.record.model_id, revision: model.revision,
    webllm: model.version }, browser: browser.version(), adapter, quotaOverrideBytes: quotaOverrideBytes || undefined, bundles: {}, rows: [] };
  const bundles = [...assets].filter(([path]) => /\/(?:home-|search\.worker-|ai\.worker-|embed-browser-)/.test(path));
  for (const [path, file] of bundles) report.bundles[path] = sha(await readFile(file));
  const queries = [{ id: 'warmup', q: 'It is 2 p.m. in February and 56°F outside. Does the city apartment heating rule set a 68°F daytime minimum in those conditions?' },
    ...(process.env.ASKNOWNYC_B3_WARMUP_ONLY ? [] : selectedQuestions)];
  async function readReply(before) {
    await page.waitForFunction(start => window.b3Events.slice(start).some(({ worker }) => worker === 'asknownyc-search'), before);
    await page.getByRole('button', { name: 'Search laws', exact: true }).waitFor({ timeout: 120000 });
    return page.evaluate(start => {
      const events = window.b3Events.slice(start);
      const search = events.find(({ worker }) => worker === 'asknownyc-search')?.data;
      const ai = events.find(({ worker, data }) => worker === 'asknownyc-local-ai' && ['answer', 'error'].includes(data.type))?.data;
      const reply = document.querySelector('.conversation-reply');
      const clarification = reply.querySelector('#clarification-prompt')?.textContent;
      const acceptsDetail = Boolean(reply.querySelector('#clarification-detail'));
      const conditionLink = reply.querySelector('.clarification-card button.citation-button');
      const conditionCard = conditionLink && document.getElementById(conditionLink.getAttribute('aria-controls'));
      const claims = Array.from(reply.querySelectorAll('.answer-point'), point => {
        const citation = point.querySelector('button[aria-controls]');
        const card = citation && document.getElementById(citation.getAttribute('aria-controls'));
        const copy = point.cloneNode(true);
        copy.querySelector('button')?.remove();
        return { text: copy.textContent.trim(), label: citation?.textContent, sourceId: card?.id.slice(7),
          sourceUrl: card?.querySelector('a[href]')?.href };
      });
      return { heading: reply.querySelector('h2').textContent, notice: reply.querySelector('.answer-card')?.innerText,
        text: reply.innerText, claims, clarification, acceptsDetail, disposition: search?.disposition, canAnswer: search?.canAnswer,
        conditionCitation: conditionCard ? { label: conditionLink.textContent, sourceId: conditionCard.id.slice(7),
          sourceUrl: conditionCard.querySelector('a[href]')?.href } : undefined,
        searchError: search?.type === 'error' ? search.message : undefined, ai: ai?.answer ?? ai?.message,
        ranked: search?.hits?.map(({ passage }) => passage.id),
        related: search?.related?.map(p => p.id) };
    }, before);
  }

  async function submitQuestion(q) {
    const before = await page.evaluate(() => window.b3Events.length);
    await page.getByLabel('Your question', { exact: true }).fill(q);
    await page.getByRole('button', { name: 'Search laws', exact: true }).click();
    return readReply(before);
  }

  async function verifyCitation(button, citation) {
    await button.click();
    const source = await page.waitForFunction(id => {
      const card = document.getElementById(`source-${id}`);
      return card?.open && card.querySelector('mark')?.textContent;
    }, citation.sourceId);
    citation.highlightedQuote = await source.jsonValue();
  }

  async function verifyReplyCitations(result) {
    for (const [index, claim] of result.claims.entries()) {
      await verifyCitation(page.locator('.answer-point button[aria-controls]').nth(index), claim);
    }
    if (result.claims.length) result.openedCitation = true;
    if (result.conditionCitation) await verifyCitation(page.locator('.clarification-card .citation-button'), result.conditionCitation);
  }

  for (const { id, q } of queries) {
    const assetStart = served.length;
    const started = performance.now();
    const result = await submitQuestion(q);
    const milliseconds = Math.round(performance.now() - started);
    await verifyReplyCitations(result);
    const modelRequests = served.slice(assetStart).filter(path => path.startsWith('/mirror/huggingface.co/mlc-ai/') || path.startsWith('/mirror/raw.githubusercontent.com/'));
    report.rows.push({ id, ...result, milliseconds, modelRequests: modelRequests.length });
    console.log(id, result.heading, result.disposition?.kind ?? (result.canAnswer ? 'eligible' : 'sources'), result.ai?.status ?? result.ai ?? '', result.claims.length);
    await writeFile(output, JSON.stringify(report, null, 2) + '\n');
    assert.ok(!result.notice?.includes('Local AI couldn’t load') && typeof result.ai !== 'string', 'Local AI failed: ' + result.ai);
  }
  if (process.env.ASKNOWNYC_B3_FOLLOW_UP) {
    const detailOverride = process.env.ASKNOWNYC_B3_FOLLOW_UP_DETAIL;
    assert.ok(!detailOverride || caseId, 'Use an explicit case ID when overriding the follow-up detail');
    const available = selectedQuestions.filter(question => (detailOverride || question.detail) &&
      report.rows.some(row => row.id === question.id && row.acceptsDetail));
    if (caseId) assert.ok(available.length, 'The selected case did not accept a follow-up detail');
    const followUps = process.env.ASKNOWNYC_B3_FOLLOW_UP === 'all' ? available : available.slice(0, 1);
    for (const question of followUps) {
      const detail = detailOverride || question.detail;
      const original = await submitQuestion(question.q);
      assert.ok(original.clarification, 'The clarification should repeat on the original prompt');
      await verifyReplyCitations(original);
      const recorded = report.rows.find(row => row.id === question.id);
      assert.equal(original.clarification, recorded.clarification);
      assert.deepEqual(original.conditionCitation, recorded.conditionCitation);
      const assetStart = served.length;
      const started = performance.now();
      const before = await page.evaluate(() => window.b3Events.length);
      await page.getByLabel('Your detail', { exact: true }).fill(detail);
      await page.getByRole('button', { name: 'Search with detail', exact: true }).click();
      const result = await readReply(before);
      const milliseconds = Math.round(performance.now() - started);
      await verifyReplyCitations(result);
      const input = await page.getByLabel('Your question', { exact: true }).inputValue();
      const appended = original.ai?.status === 'clarify' && /^(?:yes|no)[.!]?$/i.test(detail)
        ? `${original.clarification} ${detail}` : detail;
      assert.equal(input, `${question.q}\n${appended}`);
      const modelRequests = served.slice(assetStart).filter(path => path.startsWith('/mirror/huggingface.co/mlc-ai/') || path.startsWith('/mirror/raw.githubusercontent.com/'));
      const record = { id: question.id, detail, input, ...result, milliseconds, modelRequests };
      if (process.env.ASKNOWNYC_B3_FOLLOW_UP === 'all') (report.followUps ??= []).push(record);
      else report.followUp = record;
      console.log(`${question.id} detail`, result.heading, result.ai?.status ?? result.ai ?? '', result.claims.length);
    }
  }
  report.externalOrigins = [...externalOrigins];
  report.nonAssetRequests = blocked;
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  assert.deepEqual(report.externalOrigins, []);
  assert.deepEqual(blocked, []);
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}
