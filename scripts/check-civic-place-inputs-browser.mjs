import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const local = 'http://127.0.0.1:4245';
const origin = process.argv[2] ? new URL(process.argv[2]).origin : local;
const adams = '360 Adams St, Brooklyn 11201';
const oakland = 'Oakland Gardens, Queens';
const outside = '88 Market St, Newark, NJ 07102';

// Each row runs through the default composer. Evidence text comes from the pinned datasets.
// A broad-area question can give a labeled overview or ask for the precision its dataset requires.
const tools = [
  { tool: 'Neighborhood activity', cases: [
    [`Show business licenses near ${adams}`, /Brooklyn Community District 2/, /w7w3-xahh/],
    [`What’s licensed near ${oakland}?`, /full street address with its borough/i],
    ['Find liquor licenses near Community District 4', /(?:street address|borough)/i],
    ['Where are the nearby business licenses?', /(?:street address|NYC address)/i],
    [`Show business licenses near ${outside}`, /(?:outside NYC|covers NYC|no matching address)/i],
  ] },
  { tool: 'District map', cases: [
    [`Which City Council district contains ${adams}?`, /City Council District 33|Council District 33/, /nyc\.gov|data\.cityofnewyork/],
    [`Which City Council district covers ${oakland}?`, /(?:enter|try|give|which).*(?:street address|mapped NYC address)/i],
    ['Map community district 4', /Which community district\?/],
    ['Which council district covers my address?', /What location should I look up\?|Which NYC address or district/i],
    [`Which City Council district includes ${outside}?`, /Outside NYC coverage/],
  ] },
  { tool: 'Outdoor heat exposure', cases: [
    [`Compare summer heat near ${adams} to the rest of NYC`, /DUMBO-Vinegar Hill-Downtown Brooklyn-Boerum Hill scored/, /urbanheat\.nyc/],
    [`What’s the historical summer temperature in ${oakland}?`, /89°F/, /urbanheat\.nyc/],
    ['How hot does it get in Chelsea?', /(?:more than one|couldn’t match|couldn.t match|street address)/i],
    ['How hot does it get outdoors?', /(?:street address|neighborhood)/i],
    [`How hot does it get at ${outside} in summer?`, /(?:covers NYC|in New York City|five boroughs)/i],
  ] },
  { tool: 'BikeStat summonses', cases: [
    [`Show e-bike summonses near ${adams} in 2025`, /Brooklyn Community District 2/, /bikestat\.beta\.nyc/],
    [`How many e-bike tickets were issued around ${oakland} in 2025?`, /40 e-bike summonses reported/],
    ['How many e-bike summonses in Richmond Hill in 2025?', /more than one community district/],
    ['How many e-bike summonses were reported in 2025?', /Which NYC address, neighborhood, or community district/],
    [`How many bike summonses near ${outside} in 2025?`, /(?:NYC community district|New York City)/i],
  ] },
  { tool: 'Food help near you', cases: [
    [`Find food pantries open on Saturdays near ${adams}`, /3 sites match the published schedule/, /finder\.nyc\.gov\/foodhelp/],
    [`Which food pantries near ${oakland} serve on Saturdays?`, /Which NYC street address or community district/],
    ['Find food pantries in Community District 4', /Which NYC community district/],
    ['Where are food pantries open Saturday?', /Which NYC street address or community district/],
    [`Is there a food pantry near ${outside}?`, /This directory covers NYC/],
  ] },
  { tool: 'Street trees near you', cases: [
    [`Which street trees grow near ${adams}?`, /78 confirmed street trees/, /nycgovparks\.org|data\.cityofnewyork/],
    [`What street trees are near ${oakland}?`, /Which NYC street address/],
    ['Count street trees in Queens', /Which NYC street address/],
    ['Show street trees nearby', /Which NYC street address/],
    [`What street trees are near ${outside}?`, /one of NYC’s five boroughs/],
  ] },
  { tool: 'Playgrounds near you', cases: [
    [`Which wheelchair-accessible playgrounds with accessible restrooms are near ${adams}?`, /5 matches · Closest is Van Voorhees/, /buk3-3qpr/],
    [`Where are free playgrounds near ${oakland}?`, /9 matches · Closest is Tall Oak Playground/],
    ['Look for playgrounds near Chelsea', /more than one borough/],
    ['Show me playgrounds nearby', /Which NYC neighborhood or street address/],
    [`Are there playgrounds near ${outside}?`, /one of NYC’s five boroughs/],
  ] },
  { tool: 'After-hours construction', cases: [
    [`Find after-hours construction permits near ${adams} on November 28, 2026`, /B5770017/, /g76y-dcqj/],
    [`Show after-hours permits near ${oakland} for November 28, 2026`, /Which NYC street address/],
    ['Where were after-hours construction permits in Queens on November 28, 2026?', /Which NYC street address/],
    ['Show after-hours construction permits for Nov 28, 2026', /Which NYC street address/],
    [`Were there after-hours construction permits near ${outside} on Nov 28, 2026?`, /DOB snapshot covers addresses in New York City/],
  ] },
  { tool: 'Building records', cases: [
    ['Does 101 Post Ave, Manhattan 10034 have any open HPD housing violations?', /25 open/, /hpdonline\.nyc\.gov/],
    [`Any open HPD housing violations in ${oakland}?`, /Which NYC street address/],
    ['Show open housing violations in Queens', /Which NYC street address/],
    ['Can you look up open housing violations?', /Which NYC street address/],
    [`What open housing violations are at ${outside}?`, /HPD building snapshot covers street addresses in New York City/],
  ] },
  { tool: 'Stormwater flooding', cases: [
    ['Show the stormwater depth map for 76 Dinsmore Pl, Brooklyn 11208', /1 foot or more|1 ft or more/i, /nyc\.gov|data\.cityofnewyork/],
    [`Where does the stormwater map show flooding in ${oakland}?`, /Which NYC street address/],
    ['Where does the stormwater map show flooding in Queens?', /Which NYC street address/],
    ['Can you check the stormwater flood map?', /Which NYC street address/],
    [`Show stormwater flood depth at ${outside}`, /stormwater snapshot covers street addresses in New York City/],
  ] },
  { tool: 'Find free Wi-Fi', cases: [
    [`Which LinkNYC kiosk with free Wi-Fi is closest to ${adams}?`, /Closest listed kiosk is 280 Cadman Plaza West/, /link\.nyc/],
    [`Where’s free Wi-Fi near ${oakland}?`, /Which NYC street address/],
    ['Where can I get free Wi-Fi in Queens?', /Which NYC street address/],
    ['Find a free Wi-Fi kiosk', /Which NYC street address/],
    [`Is there a free Wi-Fi kiosk near ${outside}?`, /covers LinkNYC kiosks near street addresses in New York City/],
  ] },
  { tool: 'Find step-free stations', cases: [
    [`Which step-free subway stations are near ${adams}?`, /Borough Hall is the closest listed match/, /mta\.info/],
    [`Where can I find a step-free subway station near ${oakland}?`, /Which NYC street address/],
    ['Find a step-free subway station in Queens', /Which NYC street address/],
    ['Which subway stations are step-free?', /Which NYC street address/],
    [`Show step-free subway stations near ${outside}`, /near NYC addresses/],
  ] },
  { tool: 'Restaurant inspection grades', cases: [
    [`Show restaurants with an A grade near ${adams}`, /5 closest A-grade restaurant matches/, /ABCEatsRestaurants.*41648183/],
    [`Find A-grade restaurants in ${oakland}`, /Which NYC street address or restaurant name/],
    ['Find A-grade restaurants in Queens', /Which NYC street address or restaurant name/],
    ['Find a restaurant inspection grade', /Which NYC street address or restaurant name/],
    [`Find restaurant inspection grades near ${outside}`, /covers NYC restaurant inspections in the five boroughs/],
  ] },
  { tool: 'District 311 activity', cases: [
    [`How many 311 service requests near ${adams} in October 2026?`, /Which NYC community district/],
    [`How many 311 requests were filed in ${oakland} in October 2026?`, /Which NYC community district/],
    ['How many 311 requests in Community District 4 in October 2026?', /Which NYC community district/],
    ['How many 311 requests were filed in October 2026?', /Which NYC community district/],
    [`How many 311 requests near ${outside} in October 2026?`, /(?:Which NYC community district|covers.*NYC)/i],
    ['Show the October 2026 count of 311 requests in Brooklyn Community District 4.', /5,143/, /beta\.nyc\/boardstat/],
  ] },
  { tool: 'Community board budget', cases: [
    [`What’s the adopted community board budget at ${adams} for FY2027?`, /Which NYC community board/],
    [`What’s the adopted community board budget for ${oakland} for FY2027?`, /Which NYC community board/],
    ['What is Community Board 4’s adopted budget for FY2027?', /Which NYC community board/],
    ['Show the adopted community board budget for FY2027.', /Which NYC community board/],
    [`What’s the adopted community board budget near ${outside} for FY2027?`, /(?:Which NYC community board|covers.*NYC)/i],
    ['Show Brooklyn Community Board 4’s adopted expense budget for FY2027.', /\$349,003/, /betanyc\.github\.io/],
  ] },
];
const kinds = ['address', 'neighborhood', 'broad or ambiguous', 'missing place', 'outside NYC', 'native district'];
const provenance = JSON.parse(readFileSync('public/urban-heat/PROVENANCE.json', 'utf8'));
const heat = new Map([
  [provenance.heatIndex.pinnedBrowserDownload, '.cache/urban-heat/heat-index.csv'],
  [provenance.summerAirTemperature.pinnedBrowserDownload, '.cache/urban-heat/air-temp-pinned.csv'],
]);
const build = resolve('dist');
const assets = new Set(readdirSync(build, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
  .map(entry => '/' + relative(build, join(entry.parentPath ?? entry.path, entry.name))));
assets.add('/');
const appBundle = readFileSync(join(build, 'index.html'), 'utf8').match(/<script[^>]+src="([^"]+)"/)?.[1];
assert.ok(appBundle, 'The production build must include the app entry point');
const privateInput = /360[ +]adams|101[ +]post|76[ +]dinsmore|88[ +]market|oakland gardens|\b(?:11201|10034|11208|07102)\b|[-+]?\b(?:40|73|74)\.\d{4,}/i;
const questions = tools.flatMap(suite => suite.cases.map(([question]) => question.toLowerCase()));

async function check(browser, width) {
  const mobile = width < 600;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile,
    hasTouch: mobile, serviceWorkers: 'block', reducedMotion: 'reduce' });
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
    });
    const requests = [];
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      const allowed = request.method() === 'GET' && !url.search && !url.hash
        && (url.origin === origin ? assets.has(url.pathname) : heat.has(url.href));
      requests.push({ allowed, url, headers: await request.allHeaders(), body: request.postData(), method: request.method() });
      if (!allowed) return route.abort();
      if (origin === local && heat.has(url.href)) {
        const file = heat.get(url.href);
        if (file && existsSync(file)) return route.fulfill({ path: file, contentType: 'text/csv', headers: { 'access-control-allow-origin': '*' } });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const question = page.getByRole('textbox', { name: 'Your question' });
    const defaultMode = page.getByRole('button', { name: 'Around your block', exact: true });
    const reply = page.locator('.conversation-reply');
    const failures = [];
    for (const suite of tools) {
      assert.ok((await page.goto(origin))?.ok());
      assert.equal(await page.locator('script[type="module"][src]').getAttribute('src'), appBundle, 'The page must serve the checked build');
      for (const index of [...suite.cases.keys()].sort((a, b) => Number(a === 0) - Number(b === 0))) {
        const [prompt, evidence, source] = suite.cases[index];
        try {
          await question.fill('');
          await defaultMode[mobile ? 'tap' : 'click']();
          assert.equal(await defaultMode.getAttribute('aria-pressed'), 'true');
          await question.fill(prompt);
          const submit = page.locator('form.query button[type="submit"]');
          const action = await submit.innerText();
          if (action === 'Search laws') throw new Error('Routed to law search');
          await submit[mobile ? 'tap' : 'click']();
          await reply.waitFor();
          await page.waitForFunction(() => !document.querySelector('.conversation-reply .reply-activity'), undefined, { timeout: 10_000 });
          if (source) assert.match(await reply.locator('h2').first().textContent(), new RegExp(suite.tool, 'i'));
          assert.match(await reply.innerText(), evidence);
          if (source) assert.ok((await reply.getByRole('link').evaluateAll(links => links.map(link => link.href))).some(url => source.test(url)), 'Missing source');
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Horizontal overflow');
        } catch (error) {
          failures.push({ tool: suite.tool, input: kinds[index], prompt,
            error: String(error.message).split('\n')[0], reply: ((await reply.allTextContents())[0] ?? '').trim().slice(0, 350) });
        }
      }
    }
    for (const { allowed, url, headers, body, method } of requests) {
      assert.ok(allowed, url.href);
      assert.equal(body, null);
      assert.equal(method, 'GET');
      const outbound = decodeURIComponent(url.href + ' ' + JSON.stringify(headers)).toLowerCase();
      assert.doesNotMatch(outbound, privateInput);
      assert.ok(questions.every(question => !outbound.includes(question)), 'A question appeared in an outgoing request');
    }
    assert.deepEqual(errors, []);
    const total = tools.reduce((sum, suite) => sum + suite.cases.length, 0);
    const publisherRequests = requests.filter(({ url }) => url.origin !== origin).length;
    console.log(JSON.stringify({ width, browser: browser.version(), appBundle, total, passed: total - failures.length,
      assetRequests: requests.length - publisherRequests, publisherRequests, requestsContainingPrivateInput: 0, failures }));
    return failures.length;
  } finally {
    await context.close();
  }
}

let browser;
let server;
try {
  if (origin === local) {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4245', '--strictPort'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((ready, fail) => {
      const timer = setTimeout(() => fail(new Error('Preview did not start')), 10_000);
      server.stdout.on('data', data => { if (data.toString().includes(origin)) { clearTimeout(timer); ready(); } });
      server.once('exit', code => { clearTimeout(timer); fail(new Error(`Preview exited ${code}`)); });
    });
  }
  browser = await chromium.launch({ executablePath: process.env.ASKNOWNYC_CHROME || undefined, args: ['--disable-background-networking'] });
  const widths = process.env.ASKNOWNYC_AUDIT_WIDTH ? [Number(process.env.ASKNOWNYC_AUDIT_WIDTH)] : [1440, 390];
  for (const width of widths) if (await check(browser, width)) process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
}
