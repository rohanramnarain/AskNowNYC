// Run the production bundle in isolated profiles. Only the fixed public test cases are used.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { cityQuestions } from './city-questions.mjs';
import { uiTasks } from './grade-routing.mjs';
import { cases } from './audit-tool-cases.mjs';

const dist = process.env.ASKNOWNYC_TEST_DIST ?? 'dist';
const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const live = process.argv.includes('--live');
const origin = live ? 'https://asknownyc.web.app' : 'http://127.0.0.1:4256';
const assets = new Set(['/', ...readdirSync(dist, { recursive: true }).map(f => '/' + f)]);
const bundle = readFileSync(resolve(dist, 'index.html'), 'utf8').match(/src="([^"]+\.js)"/)[1];
const data = JSON.parse(readFileSync('public/urban-heat/PROVENANCE.json'));
const heat = new Map([[data.heatIndex.pinnedBrowserDownload, '.cache/urban-heat/heat-index.csv'],
  [data.summerAirTemperature.pinnedBrowserDownload, '.cache/urban-heat/air-temp-pinned.csv']]);
const selected = process.env.ASKNOWNYC_CASES?.split(',').map(Number);
const tests = cityQuestions.map(([label, question, override, action], i) => {
  const audited = cases.find(c => c[1] === label);
  const answer = override ?? audited?.[3];
  assert.ok(answer, label);
  return { i, label, question, answer, action, tool: audited?.[0] };
});
assert.deepEqual(new Set(tests.map(t => t.tool).filter(Boolean)), new Set(cases.map(c => c[0]).filter(id => id.includes('.'))));
const server = !live && await preview({ build: { outDir: dist }, preview: { host: '127.0.0.1', port: 4256, strictPort: true } });
let browser;

async function run(width) {
  const mobile = width < 600;
  const ctx = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile,
    hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const problems = [];
  const results = [];
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  });
  await ctx.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const outbound = decodeURIComponent(url.href + ' ' + JSON.stringify(await req.allHeaders())).toLowerCase();
    if (req.method() !== 'GET' || req.postData() || url.hash || url.search ||
        !(url.origin === origin && assets.has(url.pathname) || heat.has(url.href)) ||
        /360[ +]adams|375[ +]pearl|8122[ +]3|101[ +]post|76[ +]dinsmore|88[ +]market|oakland gardens|89-?27[ +]118|219-?55[ +]67/.test(outbound) ||
        tests.some(t => outbound.includes(t.question.toLowerCase()))) {
      problems.push('Unexpected request');
      return route.abort();
    }
    if (!live && heat.has(url.href)) return route.fulfill({ path: heat.get(url.href), contentType: 'text/csv', headers: { 'access-control-allow-origin': '*' } });
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('pageerror', err => problems.push(err.message));
  page.on('websocket', () => problems.push('Unexpected socket'));
  page.setDefaultTimeout(live ? 18000 : 4500);
  const field = page.locator('#question');
  const submit = page.locator('form.query button[type=submit]');
  const reply = page.locator('.hero .conversation-reply').first();
  async function home() {
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await field.waitFor();
    assert.equal(await page.locator('script[type="module"][src]').getAttribute('src'), bundle);
  }
  try {
    await home();
    for (const { i, label, question, answer, action, tool } of tests) {
      if (selected && !selected.includes(i)) continue;
      let button;
      try {
        await field.fill(question);
        button = await submit.innerText();
        const start = performance.now();
        if (mobile) await submit.tap();
        else await field.press('Enter');
        await reply.waitFor();
        if (action === 'timepoints') await reply.getByRole('button', { name: 'Load timepoint data' }).click();
        await page.waitForFunction(() => !document.querySelector('.hero .conversation-reply .reply-activity'));
        const body = await reply.innerText();
        assert.match(body, answer);
        const expected = tool?.startsWith('law.') ? 'laws' : tool ?? (label === 'choice' ? 'choose' : 'neutral');
        const preview = uiTasks.get(button.trim())?.split('/')[0];
        assert.equal(preview, expected, 'Incorrect category preview for ' + expected);
        if (label === 'choice') assert.equal(await reply.locator('.neighborhood-examples button').count(), 2);
        if (label === 'neutral') assert.equal(await reply.locator('h2').first().textContent(), 'One more detail');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow');
        assert.equal(page.url(), origin + '/');
        const ms = Math.round(performance.now() - start);
        const clear = reply.getByRole('button', { name: /^(New question|Nueva pregunta)$/ });
        if (await clear.count()) await clear[mobile ? 'tap' : 'click']();
        else await field.fill('');
        await reply.waitFor({ state: 'hidden' });
        // Start independently even when New question intentionally preserves a location.
        const forget = page.getByRole('button', { name: 'Clear', exact: true });
        if (await forget.count()) await forget.click();
        results.push({ i, label, button, ms });
      } catch (error) {
        const text = (await reply.allInnerTexts()).join(' ').slice(0, 220);
        console.error('FAIL', width, i, label, button, JSON.stringify(text), error.message.split('\n')[0]);
        await home();
      }
    }
    const count = tests.filter(t => !selected || selected.includes(t.i)).length;
    assert.deepEqual(problems, []);
    const ordered = results.sort((a, b) => a.ms - b.ms);
    console.log(width, results.length + '/' + count, 'passed, neutral preview IDs', results.filter(r => r.button === 'Check question').map(r => r.i), 'static requests only, ms p50 / p95', ...[.5, .95].map(p => ordered[Math.floor(p * ordered.length)]?.ms),
      'slowest', JSON.stringify(ordered.slice(-3)));
    if (results.length !== count) process.exitCode = 1;
  } finally { await ctx.close(); }
}
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME });
  console.log(origin, bundle, browser.version());
  for (const w of (process.env.ASKNOWNYC_AUDIT_WIDTH ?? '1440,390').split(',')) await run(Number(w));
} finally { await browser?.close(); if (server) server.httpServer.close(); }
