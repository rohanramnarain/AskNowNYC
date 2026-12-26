import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, preview } from 'vite';

const base = 'evaluation/b34';
const fixtureNames = [
  'pilot-150.tsv', 'holdout-2026-12-24.tsv',
  ...Array.from({ length: 8 }, (_, index) => `holdout-2026-12-24-round${index + 2}.tsv`),
  ...Array.from({ length: 8 }, (_, index) => `holdout-2026-12-25-round${index + 10}.tsv`),
  'holdout-2026-12-26-round18.tsv',
  'holdout-2026-12-26-round19.tsv',
  'holdout-2026-12-26-round20.tsv',
  'holdout-2026-12-26-round21.tsv',
  'holdout-2026-12-26-round22.tsv',
  'holdout-2026-12-26-round23.tsv',
  'holdout-2026-12-26-round24.tsv',
  'holdout-2026-12-26-round25.tsv',
  'holdout-2026-12-26-round26.tsv',
  'holdout-2026-12-26-round27.tsv',
  'holdout-2026-12-26-round28.tsv',
  'holdout-2026-12-26-round29.tsv',
  'holdout-2026-12-26-round30.tsv',
  'holdout-2026-12-26-round31.tsv',
  'holdout-2026-12-26-round32.tsv',
  'holdout-2026-12-26-round33.tsv',
  'holdout-2026-12-26-round34.tsv',
];
const holdoutFlags = fixtureNames.slice(1).map((_, index) => index === 0 ? '--holdout' : `--holdout-round${index + 1}`);
const round = holdoutFlags.findIndex(flag => process.argv.includes(flag)) + 1;
const holdout = round > 0;
const paced = process.argv.includes('--paced');
const fixtureName = fixtureNames[round];
const fixture = await readFile(join(base, fixtureName), 'utf8');
const [header, ...lines] = fixture.trimEnd().split('\n');
assert.equal(header, 'task\tdisposition\tdetail\tdraft');
const cases = lines.map((line, index) => {
  const fields = line.split('\t');
  assert.equal(fields.length, 4);
  const [task, disposition, detail, draft] = fields;
  const [first, last, extra] = draft.split('|');
  assert.equal(extra, undefined);
  const question = first + (last ?? '');
  assert.equal(last === undefined, disposition === 'pending' || disposition === 'out-of-scope');
  assert.ok(task && detail && question && question.length <= 500);
  const cue = last === undefined ? null : first.length;
  const ends = [...new Set([0, ...Array.from(question.matchAll(/\S+/gu), m => m.index + m[0].length),
    ...(cue === null ? [] : [cue])])].sort((a, b) => a - b);
  return { id: (holdout ? 'h' : 'q') + String(index + 1).padStart(3, '0'), task, disposition, detail, question, cue, ends };
});
assert.equal(cases.length, holdout ? 70 : 150);
assert.equal(new Set(cases.map(row => row.question)).size, cases.length);

const driver = process.env.ASKNOWNYC_PLAYWRIGHT;
const { chromium } = await import(driver ? pathToFileURL(resolve(driver)).href : 'playwright');
const port = Number(process.env.ASKNOWNYC_ROUTING_PORT ?? 4290);
const origin = 'http://127.0.0.1:' + port;
const destination = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? '.cache/b34/report.json';
const sha = input => createHash('sha256').update(input).digest('hex');
if (holdout) {
  const fixtureDigests = [
    '84b546f44f292f5dedca267c451cb8bfe32eec3d1cc676fef1f51542b33025c3',
    '114d19bf083b977bd74c0b0ba7ce8d1cbb02b94f03d4ba72d40c7e563d1065a7',
    'd87e11cde842f039920d3c48f4bdcf202187394a3ab3944e6ec298c638700e01',
    '9770f8619f1f4fa9ed6b051548acdf163a8380d85dadb8c0624e70b8a5ccfcb7',
    '97762fc98c9919fb68f8bcc73e2963192cd56429e4913dc82dbb5285ca673786',
    '742349bb9349dc5dbd82ca2c85cc7bf17c0fecb896333661612fd36e555cf39e',
    'f146d8a895621c123e39abf75b94508ecfaacf29e0bcfcf6238e7eee8dce638c',
    '6b43bc72628aa0fdef05f4d3df73f27bf6d7e3b7c63e1fc3640f86829f6c51ab',
    'e09eab2afe657a197117173e904e03345637d10da5118cdbb58773e0d117465b',
    'c4ca4fa48e89178780def866b8bf3c7f88c568a5c4b07edd30d2279855cbc713',
    '87a7592feea713607e9f4cfc716f74bb039861da374f2e3dbd5df1889847bca5',
    '39f124808ff53a442272e0db6e92870c8d918ebc6128db383c3b4b60a6d32bc7',
    '32bd4c089364d3736bc0c2096a335281c2a35bfdf41e0b2cddc0f998eeeb75b2',
    '3df7a1120cfe4fa1b5771cb4e9a0c9cdfc26b78e424118d9c21ff48d17895c3a',
    'c8facd8f654b5e70e7a7f780c0eb491af547cfd86c4dc91b55a4e9c05a1e393d',
    'a20b14f41747df0e6e09c9aa3bd9835473435e84b61a8b79b034cb6ff4222dbf',
    'dc4a3f775b30eefd65b5367c9384f5ecb59fdc07b0c6a66f2021a30f2a52fadd',
    '015f4d320e51f1c839d9967eddd06ed76bf4bf32665036a9215a16e8d2804674',
    'd6da68240a011bfc54d94aca7d2516d99f51a72bb5191a48758860fb9421c79f',
    '1831c5357b73eda93313783df5199c7aaa9dd9ff732206503642fabaaca5e845',
    'a4cdfe836a86cbb88928b8ae581e6215cb7b4a5b0346e81f75f1eedc4f8c01f1',
    'fa4f88cd50a75394f2047a50d723af2eb35905aa34d04bae38529f13fcf90e37',
    '793b92350ca0256d9799deb0ff4b086b9f1660333f3d04ab95d667873cbf5231',
    'd7e8b0ebc759364d2f7025e9f5969af6984ff7ffdedaf99ce3c368cf1854bf39',
    '98c51b0c2596ff76ffae3aad47c3efaeb3d330c634c36e5cb466eaec9f6bff14',
    '7985f38255e546e31ce144435d0442af2fce4896ef8856088101eefc00491981',
    '19d8fdbe3815b727fd042556794ad94e0ad9beb7955fbfdb7369710df70123e6',
    'a33a3e53b7d1e6a496428d21093cbaadc853bd0bca19990cd9e8562b3b72f66b',
    '4d58d5370c73d756ae6634498b6a873e3385e6438826eb0c9bb8a8ab684238c6',
    '3fe0cf0444109c177ac08427815f6db420fcef8a04179574eec40d123e202fac',
    '45b8591e534e8d74e976ff5d9838408626098aa901a3213ddbbd02e783dad84a',
    '32751147c7963afa819c141cd18bc619217d4e3619b8d0f70c53d15ce95f7f9e',
    'a4f0bf63e27a6addcf1e4440aa5c5e2ab78eca3eafa929848d1603ad0235bbf3',
    '55c29cb48739157986cfbdc38dacde91c43360877e06f16257cc35bd297e49a8',
  ];
  assert.equal(sha(fixture), fixtureDigests[round - 1]);
  const earlier = await Promise.all(fixtureNames.slice(0, round).map(name => readFile(join(base, name), 'utf8')));
  const original = new Set(earlier.flatMap(data => data.trimEnd().split('\n').slice(1).map(line => line.split('\t')[3].replace('|', ''))));
  assert.ok(cases.every(row => !original.has(row.question)), 'Avoid exact duplicates of the tuning set');
}
const basename = task => task.startsWith('law.') ? 'laws'
  : task.startsWith('building_records.hpd') && task.includes('/') ? task
    : task.split('/')[0];

const uiTasks = new Map(Object.entries({
  'Search laws': 'laws', 'Show districts': 'geography.districts', 'Search nearby': 'neighborhood.records',
  'Check permits': 'after_hours.permits', 'Check permit history': 'building_records.hpd/permits',
  'Check building records': 'building_records.hpd/hpd', 'Check housing': 'building_records.hpd/housing',
  'Check rent stabilization': 'building_records.hpd/rent-stabilization', 'Check contract timeline': 'building_records.hpd/contract-timeline',
  'Check stormwater map': 'stormwater.depth_bands', 'Find stations': 'mta.step_free_stations',
  'Check outdoor heat': 'heat.outdoor_exposure', 'Check BikeStat': 'bikestat.summonses', 'Find food sites': 'foodscape.nearby',
  'Map street trees': 'street_trees.nearby', 'Find playgrounds': 'playgrounds.nearby',
  'Check neighborhood data': 'neighborhood_data.lookup', 'Find privacy contacts': 'neighborhood_data.lookup',
  'Check 311 count': 'boardstat.monthly_requests', 'Check adopted budget': 'budget.community_board_adopted',
  'Find seating': 'dot.public_seating', 'Check parking': 'dot.alternate_parking', 'Find Council awards': 'council.schedule_c',
  'Find public hearings': 'dcas.public_hearings', 'Check pickup': 'dsny.trash_pickup', 'Find park projects': 'parks.capital_projects',
  'Find a public computer': 'oti.public_computers', 'Find rain gardens': 'dep.rain_gardens', 'Find Wi-Fi': 'linknyc.nearby',
  'Find restaurant grades': 'health.restaurant_grades', 'Find Open Streets': 'dot.open_streets',
  'Find traffic crashes': 'nypd.traffic_crashes', 'Find restrooms': 'operations.public_restrooms',
  'Choose a tool': 'choose', Continue: 'choose', 'Check question': 'neutral',
}));

const replyHeadings = {
  'law.search': /^(Citation lookup|Legal sources|Rule summary)$/,
  'law.rule_summary': /^(Legal sources|Rule summary)$/,
  'geography.districts': /^District map$/,
  'neighborhood.records': /^Neighborhood activity$/,
  'after_hours.permits': /^After-hours construction$/,
  'building_records.hpd/hpd': /^Building records$/,
  'building_records.hpd/housing': /^Building records$/,
  'building_records.hpd/rent-stabilization': /^Building records$/,
  'building_records.hpd/permits': /^Permit history$/,
  'building_records.hpd/contract-timeline': /^Contract timeline$/,
  'stormwater.depth_bands': /^Stormwater flooding$/,
  'mta.step_free_stations': /^Find step-free stations$/,
  'heat.outdoor_exposure': /^Outdoor heat exposure$/,
  'bikestat.summonses': /^BikeStat summonses$/,
  'foodscape.nearby/pantry': /^(Food help near you|Ayuda alimentaria cerca de ti)$/,
  'foodscape.nearby/snap': /^(Food help near you|Ayuda alimentaria cerca de ti)$/,
  'street_trees.nearby': /^Street trees near you$/,
  'playgrounds.nearby': /^Playgrounds near you$/,
  'neighborhood_data.lookup/rates': /^Neighborhood data$/,
  'neighborhood_data.lookup/threshold': /^Neighborhood data$/,
  'neighborhood_data.lookup/workforce': /^Job training through Workforce1$/,
  'neighborhood_data.lookup/placements': /^Workforce job placements$/,
  'neighborhood_data.lookup/broadband': /^(Broadband access|Neighborhood data)$/,
  'neighborhood_data.lookup/school-funding': /^Public school funding$/,
  'neighborhood_data.lookup/internet-privacy': /^Neighborhood Internet privacy$/,
  'boardstat.monthly_requests': /^District 311 activity$/,
  'budget.community_board_adopted': /^Community board budget$/,
  'dot.public_seating': /^Find a place to sit$/,
  'dot.alternate_parking': /^Alternate-side parking$/,
  'council.schedule_c': /^Council funding in your district$/,
  'dcas.public_hearings': /^Public hearings$/,
  'dsny.trash_pickup': /^Trash and recycling pickup$/,
  'parks.capital_projects': /^Park projects near you$/,
  'oti.public_computers': /^Find a public computer$/,
  'dep.rain_gardens': /^Rain gardens near you$/,
  'linknyc.nearby': /^Find free Wi-Fi$/,
  'health.restaurant_grades': /^Restaurant inspection grades$/,
  'dot.open_streets': /^Open Streets$/,
  'nypd.traffic_crashes': /^Traffic crashes near you$/,
  'operations.public_restrooms': /^Find public restrooms$/,
  choose: /^One more detail$/,
  neutral: /^One more detail$/,
  unsupported: /^One more detail$/,
};

async function pathsUnder(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const children = await Promise.all(entries.map(e => e.isDirectory() ? pathsUnder(join(directory, e.name)) : [join(directory, e.name)]));
  return children.flat();
}
const dist = resolve(process.env.ASKNOWNYC_ROUTING_DIST ?? 'dist');
const distPaths = (await pathsUnder(dist)).sort();
const hosted = new Set(['/', ...distPaths.map(p => '/' + relative(dist, p))]);
const assets = await Promise.all(distPaths.map(async path => [relative(dist, path), sha(await readFile(path))]));
const production = { assetCount: assets.length, assetsSha256: sha(JSON.stringify(assets)),
  indexSha256: assets.find(([p]) => p === 'index.html')[1],
  home: assets.filter(([p]) => /^assets\/home-.*\.js$/.test(p)),
  legalIndex: JSON.parse(await readFile(join(dist, 'data/manifest.json'), 'utf8')).version };

const frozenProbe = process.env.ASKNOWNYC_ROUTING_PROBE;
const probe = frozenProbe ? undefined : await build({
  configFile: false, publicDir: false, logLevel: 'error',
  plugins: [{
    name: 'b34-probe-fixtures',
    resolveId(id) { return id === 'virtual:benchmark-questions' ? '\0' + id : undefined; },
    async load(id) {
      if (id !== '\0virtual:benchmark-questions') return;
      const report = JSON.parse(await readFile('public/data/search-performance.json', 'utf8'));
      return 'export default ' + JSON.stringify(report.questions.filter(r => r.scope === 'covered')
        .map(({ id: key, question }) => ({ id: key, question })));
    },
  }],
  build: { write: false, minify: false, lib: { entry: base + '/router-probe.ts', name: 'B34Probe', formats: ['iife'] } },
});
const code = frozenProbe ? await readFile(frozenProbe, 'utf8')
  : (Array.isArray(probe) ? probe[0] : probe).output.find(output => output.type === 'chunk').code;
if (process.argv.includes('--save-probe')) {
  await mkdir(resolve(destination, '..'), { recursive: true });
  await writeFile(destination, code);
  process.exit(0);
}

const server = await preview({ build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true } });
let browser;
const secret = 'b34-local-only-9182';
const heatProvenance = holdout ? JSON.parse(await readFile(join(dist, 'urban-heat/PROVENANCE.json'), 'utf8')) : undefined;
const heatFixtures = heatProvenance ? new Map([
  [heatProvenance.heatIndex.pinnedBrowserDownload, await readFile('.cache/urban-heat/heat-index.csv')],
  [heatProvenance.summerAirTemperature.pinnedBrowserDownload, await readFile('.cache/urban-heat/air-temp-pinned.csv')],
]) : new Map();
const privateContents = new RegExp(`${secret}|360[ +]adams|375[ +]pearl|101[ +]post|350[ +]5[ +]ave|219-?55[ +]67|1299[ +]grand[ +]concourse|89-11[ +]merrick|31-19[ +]newtown|314[ +]pacific|76[ +]dinsmore|134[ +]7th[ +]ave|91-14[ +]sutphin|25[ +]hyatt[ +]st|215[ +]e[ +]161|125[ +]worth|100[ +]gold|1350[ +]jerome|1450[ +]webster|1275[ +]bedford|600[ +]w[ +]218|20[ +]jay[ +]st|89-27[ +]118th[ +]st|200[ +]eastern[ +]pkwy|8122[ +]3[ +]ave|100[ +]church[ +]st|151[ +]4th[ +]ave|42-09[ +]28[ +]st|1[ +]bay[ +]st|120[ +]broadway|160[ +]convent[ +]ave|90-15[ +]queens[ +]blvd|27[ +]union[ +]sq[ +]w|1[ +]centre[ +]st|45-10[ +]court[ +]sq|851[ +]grand[ +]concourse`, 'i');
const smoke = {
  q001: /27[–-]2029/i,
  q016: /This lookup covers NYC/i,
  q020: /DOB record B5770017/,
  q021: /25 open/,
  q028: /Signed-off/,
  q033: /FY2020 · \$8,586,075\.92/,
  q034: /Which lease\?/,
  q035: /separate work/,
  q040: /Which NYC street address should I check on the stormwater map/,
  q045: /Use the MTA’s live status page/,
  q048: /Which NYC street address or neighborhood/,
  q054: /3 sites match the published schedule/,
  q056: /Qué dirección o distrito comunitario/,
  q062: /confirmed street trees/i,
  q068: /0.6 percentage points below NYC overall/,
  q069: /\$51,978/,
  q070: /How many adults and children/,
  q084: /5,143/,
  q090: /Which NYC street address should I check for public seating/,
  q092: /Alternate-side parking/,
  q124: /Which NYC street address should I check for reported traffic crashes/,
  q129: /Which tool would you like to use first\?/,
  q138: /No specific NYC tool matched yet/,
  q145: /68°F from 6 a\.m\. to 10 p\.m\./,
};
const repaired = [
  ...[
    'Show the 311 service request count in Queens CD 2 for September 2026.',
    'Show the 311 service request totals filed in Queens CD 2 in September 2026',
  ].map(question => ({ question, label: 'Check 311 count',
    reply: async result => {
      await result.getByRole('heading', { name: 'District 311 activity', exact: true }).waitFor();
      await result.getByText('5,003 311 service requests created', { exact: true }).waitFor();
      await result.getByText(/Queens Community District 2.*September 2026/).first().waitFor();
      const source = result.getByRole('link', { name: 'BetaNYC BoardStat', exact: true });
      assert.equal(await source.getAttribute('href'), 'https://www.beta.nyc/boardstat/district.html?geo=cd&id=402&start=2026-09-01&end=2026-09-30');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } })),
  { question: 'Locate city rain gardens by 200 Eastern Pkwy.', label: 'Find rain gardens',
    reply: async result => {
      await result.getByRole('heading', { name: 'Rain gardens near you', exact: true }).waitFor();
      await result.getByText('22 matching installations', { exact: true }).waitFor();
      await result.getByText('Closest match · OGI Design Area 1 (RH-034)', { exact: true }).waitFor();
      assert.equal(await result.getByLabel('Project status').inputValue(), 'constructed');
      await result.getByRole('img', { name: 'Rain gardens map', exact: true }).waitFor();
      const source = result.getByRole('link', { name: 'DEP asset 104769', exact: true }).first();
      assert.equal(await source.getAttribute('href'), 'https://data.cityofnewyork.us/resource/df32-vzax.json?asset_id=104769');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: "Is my landlord required to keep the apartment at 68°F this afternoon if it's 47°F outside in February?", label: 'Search laws',
    reply: async (result, press) => {
      await result.getByRole('heading', { name: 'Rule summary', exact: true }).waitFor();
      await result.getByText(/At 47°F outside, this daytime rule calls for at least 68°F indoors.*October 1 through May 31/).waitFor();
      await result.getByRole('button', { name: /Read NYC Admin\. Code § 27-2029/ })[press]();
      await result.getByRole('region', { name: /Legal text for NYC Admin\. Code § 27-2029/ }).waitFor();
      const link = result.locator('details.source-card[open]').getByRole('link', { name: 'Open legal reference' }).first();
      assert.match(await link.getAttribute('href'), /^https:\/\/codelibrary\.amlegal\.com\/codes\/newyorkcity\//);
      assert.match(await link.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'At 2 p.m. in January my apartment is 65°F indoors and it is 45°F outside. Is that warm enough?', label: 'Search laws',
    reply: result => result.getByText(/At 45°F outside, 65°F indoors is below the 68°F daytime minimum if central heat is required/).waitFor() },
  { question: 'My apartment was 65°F at 11 a.m. in January, and it was 52°F outside. Does it meet the daytime heating standard?', label: 'Search laws',
    reply: async (result, press) => {
      await result.getByRole('heading', { name: 'Rule summary', exact: true }).waitFor();
      await result.getByText(/At 52°F outside, 65°F indoors is below the 68°F daytime minimum if central heat is required/).waitFor();
      await result.getByRole('button', { name: /^Read NYC Admin\. Code § 27-2029 \(a\) in source \d+$/ })[press]();
      const source = result.getByRole('region', { name: /Legal text for NYC Admin\. Code § 27-2029/ });
      await source.locator('mark').filter({ hasText: /outside temperature falls below fifty-five degrees/ }).waitFor();
    } },
  { question: 'At 1 p.m. in November, my apartment is 66°F and it is 50°F outside. Does that meet the heating rule?', label: 'Search laws',
    reply: async (result, press) => {
      await result.getByRole('heading', { name: 'Rule summary', exact: true }).waitFor();
      await result.getByText(/At 50°F outside, 66°F indoors is below the 68°F daytime minimum if central heat is required/).waitFor();
      await result.getByRole('button', { name: /^Read NYC Admin\. Code § 27-2029 \(a\) in source \d+$/ })[press]();
      const source = result.getByRole('region', { name: /Legal text for NYC Admin\. Code § 27-2029/ });
      await source.locator('mark').filter({ hasText: /outside temperature falls below fifty-five degrees/ }).waitFor();
      const link = result.locator('details.source-card[open]').getByRole('link', { name: 'Open legal reference' });
      assert.equal(await link.getAttribute('href'), 'https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCadmin/0-0-0-60410');
      assert.match(await link.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Show retail workforce placements divided into full-time and part-time for people 25 and up.', label: 'Check neighborhood data',
    reply: async result => {
      await result.getByRole('heading', { name: 'Workforce job placements', exact: true }).waitFor();
      await result.getByText(/63\.6% were full time and 36\.4% were part time/).waitFor();
      await result.getByText(/clients age 25 and older, Q1 2017 through Q2 2025/).waitFor();
      const link = result.getByRole('link', { name: 'Workforce Data Portal · Industry placements', exact: true });
      assert.equal(await link.getAttribute('href'), 'https://workforcedata.nyc.gov/en/data-stories/industry-placements');
      assert.match(await link.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Look up NYC Parks capital work near 314 Pacific St.', label: 'Find park projects',
    reply: async result => {
      await result.getByRole('heading', { name: 'Park projects near you', exact: true }).waitFor();
      await result.getByText('8 matching park projects', { exact: true }).waitFor();
      await result.getByText('Closest site · Boerum Park', { exact: true }).waitFor();
      assert.equal(await result.getByLabel('Project phase').inputValue(), 'all');
      await result.getByRole('img', { name: 'Park projects map', exact: true }).waitFor();
      const source = result.locator('a[href="https://data.cityofnewyork.us/resource/4hcv-tc5r.json?trackerid=10254"]').first();
      await source.waitFor();
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Which after-hours permits allowed overnight construction near 350 5 Ave, Manhattan, on Dec 8, 2026?', label: 'Check permits',
    reply: async result => {
      await result.getByText(/Overnight windows on this date/).waitFor();
      const source = result.getByRole('link', { name: 'DOB record M2088210' }).first();
      await source.waitFor();
      assert.equal(await source.getAttribute('href'), 'https://data.cityofnewyork.us/resource/g76y-dcqj.json?ahv_permit_number=M2088210');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Can I get the e-bike summons numbers for Brooklyn CB 4?', label: 'Check BikeStat',
    reply: async (result, press) => {
      await result.getByText(/Which calendar month and year, or which year/).waitFor();
      await result.getByLabel('Month or year').fill('July 2025');
      await result.getByRole('button', { name: 'Check BikeStat', exact: true })[press]();
      await result.getByText('Brooklyn Community District 4 · July 2025', { exact: true }).waitFor();
      await result.getByText('2 e-bike summonses reported', { exact: true }).waitFor();
      const source = result.getByRole('link', { name: 'NYPD historic data', exact: true });
      assert.equal(await source.getAttribute('href'), 'https://data.cityofnewyork.us/d/bme5-7ty4');
    } },
  { question: 'Was the 2024 poverty rate higher in Manhattan or Queens?', label: 'Check neighborhood data',
    reply: async result => {
      await result.getByText(/17\.2% in Manhattan and 23\.7% in Queens in 2024/).waitFor();
      await result.getByText('Queens was higher by 6.5 percentage points.', { exact: true }).waitFor();
      const source = result.getByRole('link', { name: 'Poverty Atlas data', exact: true }).first();
      assert.match(await source.getAttribute('href'), /^https:\/\/povertyatlas\.nyc\.gov\/data-tool\?.*borough=3%2C4/);
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'How did poverty rates compare in 2024 between Queens and the Bronx?', label: 'Check neighborhood data',
    reply: async result => {
      await result.getByText(/33\.4% in the Bronx and 23\.7% in Queens in 2024\. NYC overall was 24\.3%/).waitFor();
      await result.getByText('The Bronx was higher by 9.7 percentage points.', { exact: true }).waitFor();
      const source = result.getByRole('link', { name: 'Poverty Atlas data', exact: true }).first();
      const url = new URL(await source.getAttribute('href'));
      assert.equal(url.origin + url.pathname, 'https://povertyatlas.nyc.gov/data-tool');
      assert.equal(url.searchParams.get('borough'), '4,1');
      assert.equal(url.searchParams.get('startYear'), '2024');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  ...[
    'What was the poverty threshold for two parents and two kids in 2024?',
    'What threshold did NYC use to count poverty for two adults and two kids in 2024?',
  ].map(question => ({ question, label: 'Check neighborhood data',
    reply: async result => {
      await result.getByText(/\$51,978 was NYC’s 2024 poverty threshold for two adults and two children/).waitFor();
      const source = result.getByRole('link', { name: 'Poverty Atlas methodology' });
      assert.equal(await source.getAttribute('href'), 'https://povertyatlas.nyc.gov/methodology');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } })),
  { question: 'What is the snow forecast for Denver?', label: 'Check question',
    reply: async result => {
      await result.getByRole('heading', { name: 'One more detail', exact: true }).waitFor();
      await result.getByText(/No specific NYC tool matched yet/).waitFor();
    } },
  ...[
    'Will the temperature fall below freezing in Sacramento tomorrow?',
    'Will it be warmer than 90°F in Seattle next Wednesday?',
  ].map(question => ({ question, label: 'Check question',
    reply: async result => {
      await result.getByRole('heading', { name: 'One more detail', exact: true }).waitFor();
      await result.getByText('AskNowNYC covers New York City. For a forecast, check your local weather service.', { exact: true }).waitFor();
      assert.equal(await result.getByRole('img').count(), 0);
    } })),
  { question: 'Are any SLAM records for street events available around Oakland Gardens?', label: 'Search nearby',
    reply: async result => {
      await result.getByRole('heading', { name: 'Neighborhood activity', exact: true }).waitFor();
      await result.getByText(/Oakland Gardens is listed in Queens Community District 11.*SLAM’s six-district snapshot does not cover this neighborhood/).waitFor();
      const source = result.getByRole('link', { name: 'Data and coverage at BetaNYC’s SLAM' });
      assert.equal(await source.getAttribute('href'), 'https://slam.beta.nyc/about/');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Show food pantries or locate public restrooms close to 360 Adams St.', label: 'Choose a tool',
    reply: async result => {
      await result.getByText('Which tool would you like to use first?', { exact: true }).waitFor();
      assert.deepEqual((await result.getByRole('button').allTextContents()).sort(), ['Find food near you', 'Find public restrooms']);
    } },
  { question: 'Will it be 85°F outside tomorrow near Grand Concourse?', label: 'Check outdoor heat', noLookup: true,
    reply: async result => {
      await result.getByRole('heading', { name: 'Outdoor heat exposure', exact: true }).waitFor();
      await result.getByText(/Live temperatures, dated weather, and forecasts aren’t available here/).waitFor();
      assert.equal(await result.getByRole('img').count(), 0);
    } },
  { question: 'Will it drop below 35°F next Tuesday around 120 Broadway in Manhattan?', label: 'Check outdoor heat', noLookup: true,
    reply: async result => {
      await result.getByRole('heading', { name: 'Outdoor heat exposure', exact: true }).waitFor();
      await result.getByText(/Live temperatures, dated weather, and forecasts aren’t available here/).waitFor();
      assert.equal(await result.getByRole('img').count(), 0);
    } },
  { question: 'Show inspection grades for restaurants or locate public benches near 200 Eastern Pkwy.', label: 'Choose a tool',
    reply: async result => {
      await result.getByText('Which tool would you like to use first?', { exact: true }).waitFor();
      assert.deepEqual((await result.getByRole('button').allTextContents()).sort(), ['Find a place to sit', 'Restaurant inspection grades']);
    } },
  { question: 'Find restaurants with an inspection grade or look up street benches around 360 Adams St.', label: 'Choose a tool',
    reply: async result => {
      await result.getByText('Which tool would you like to use first?', { exact: true }).waitFor();
      assert.deepEqual((await result.getByRole('button').allTextContents()).sort(), ['Find a place to sit', 'Restaurant inspection grades']);
    } },
  { question: 'At 350 5 Ave, look up permits for night construction on Dec 8, 2026.', label: 'Check permits',
    addressChoice: {
      option: /350 5 Ave.*Manhattan 10118/,
      question: 'At 350 5 Ave, Manhattan 10118, look up permits for night construction on Dec 8, 2026.',
    },
    reply: async result => {
      await result.getByRole('heading', { name: 'After-hours construction', exact: true }).waitFor();
      await result.getByText(/Overnight windows on this date/).waitFor();
      const source = result.getByRole('link', { name: 'DOB record M2088210' }).first();
      await source.waitFor();
      assert.equal(await source.getAttribute('href'), 'https://data.cityofnewyork.us/resource/g76y-dcqj.json?ahv_permit_number=M2088210');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Count biking summonses for Queens Community District 2 in July 2025.', label: 'Check BikeStat',
    reply: async result => {
      await result.getByRole('heading', { name: 'BikeStat summonses', exact: true }).waitFor();
      await result.getByText('28 pedal bicycle summonses reported', { exact: true }).waitFor();
      assert.equal(await result.getByRole('link', { name: 'NYPD historic data', exact: true }).getAttribute('href'),
        'https://data.cityofnewyork.us/d/bme5-7ty4');
    } },
  { question: 'Show monthly 311 complaints for Manhattan Community District 5 in September 2026.', label: 'Check 311 count',
    reply: async result => {
      await result.getByRole('heading', { name: 'District 311 activity', exact: true }).waitFor();
      await result.getByText('5,340 311 service requests created', { exact: true }).waitFor();
      assert.match(await result.getByRole('link', { name: 'NYC Open Data', exact: true }).getAttribute('href'),
        /^https:\/\/data\.cityofnewyork\.us\//);
    } },
  { question: 'Find bike summonses or show public hearings near 27 Union Sq W.', label: 'Choose a tool',
    reply: async result => {
      await result.getByText('Which tool would you like to use first?', { exact: true }).waitFor();
      assert.deepEqual((await result.getByRole('button').allTextContents()).sort(), ['BikeStat summonses', 'Public hearings']);
    } },
  { question: 'Are there active premises licenses within walking distance of 89-27 118 St, Queens?', label: 'Search nearby',
    reply: async result => {
      await result.getByRole('heading', { name: 'Neighborhood activity', exact: true }).waitFor();
      await result.getByText('Queens Community District 9', { exact: true }).waitFor();
      await result.getByText(/Mapped licenses and dining within about 1,000 ft by straight-line distance/).waitFor();
      await result.getByRole('img', { name: /City license map near 89-27 118 St/ }).waitFor();
      const records = result.locator('.neighborhood-record');
      assert.ok(await records.count() > 0);
      assert.deepEqual(await records.evaluateAll(rows => [...new Set(rows.map(row => row.dataset.category))]), ['business']);
      const source = records.first().getByRole('link', { name: /Open .* for/ });
      assert.match(await source.getAttribute('href'), /^https:\/\//);
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Lookup e-bike tickets or find City Record public hearings near 360 Adams St.', label: 'Choose a tool',
    reply: async result => {
      await result.getByText('Which tool would you like to use first?', { exact: true }).waitFor();
      assert.deepEqual((await result.getByRole('button').allTextContents()).sort(), ['BikeStat summonses', 'Public hearings']);
    } },
  { question: 'Which hearings were published in the City Record near 360 Adams St for December 9, 2026?', label: 'Find public hearings',
    reply: async result => {
      await result.getByRole('heading', { name: 'Public hearings', exact: true }).waitFor();
      await result.getByText(/1 hearing within half a mile of 360 Adams St, Brooklyn/).waitFor();
      await result.getByText(/6 p\.m\. Eastern.*209 Joralemon Street/).first().waitFor();
      await result.getByRole('img', { name: 'Public hearings map', exact: true }).waitFor();
      const source = result.getByRole('link', { name: 'Official City Record notice', exact: true }).first();
      assert.equal(await source.getAttribute('href'), 'https://a856-cityrecord.nyc.gov/RequestDetail/20261124038');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Can you locate the Council district for 160 Convent Ave, Manhattan?', label: 'Show districts',
    reply: async result => {
      await result.getByRole('heading', { name: 'District map', exact: true }).waitFor();
      await result.getByText('City Council District 9', { exact: true }).first().waitFor();
      await result.getByText(/160 Convent Ave, Manhattan 10031/).first().waitFor();
    } },
  { question: "Which council member's district contains 314 Pacific St in Brooklyn?", label: 'Show districts',
    reply: async result => {
      await result.getByRole('heading', { name: 'City Council District 33', exact: true }).waitFor();
      await result.getByText('314 Pacific St, Brooklyn 11201', { exact: true }).first().waitFor();
      const map = result.getByRole('img', { name: 'Map of City Council District 33', exact: true });
      await map.locator('.district-map-pin').waitFor({ state: 'attached' });
      const source = result.getByRole('link', { name: 'NYC Open Data source', exact: true });
      assert.equal(await source.getAttribute('href'), 'https://data.cityofnewyork.us/d/872g-cjhh');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Show me the City Council district for 120 Broadway, Manhattan', label: 'Show districts',
    reply: async result => {
      await result.getByRole('heading', { name: 'District map', exact: true }).waitFor();
      await result.getByText(/120 Broadway, Manhattan/).first().waitFor();
      const source = result.getByRole('link', { name: 'NYC Open Data source', exact: true });
      assert.equal(await source.getAttribute('href'), 'https://data.cityofnewyork.us/d/872g-cjhh');
    } },
  { question: 'Necesito una despensa en Queens CD 2 y también orientación para pedir SNAP.', label: 'Find food sites',
    reply: async result => {
      await result.getByText(/5 lugares coinciden con el horario publicado/).waitFor();
      const source = result.locator('a[href^="https://access.nyc.gov/es/programs/supplemental-nutrition-assistance-program-snap/"]').first();
      await source.waitFor();
      assert.equal(await result.getAttribute('lang'), 'es');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Are there any playgrounds with wheelchair access and restrooms near 160 Convent Ave?', label: 'Find playgrounds',
    reply: async result => {
      await result.getByRole('heading', { name: 'Playgrounds near you', exact: true }).waitFor();
      const play = result.getByRole('checkbox', { name: 'Wheelchair-accessible play', exact: true });
      await play.waitFor();
      assert.ok(await play.isChecked());
      assert.ok(await result.getByRole('checkbox', { name: 'Public restroom listed', exact: true }).isChecked());
      assert.equal(await result.getByRole('checkbox', { name: 'Wheelchair-accessible restroom', exact: true }).isChecked(), false);
      await result.getByText(/Closest is Jacob H\. Schiff Playground/).waitFor();
    } },
  { question: 'How did the poverty rate differ between Brooklyn and Queens in 2024?', label: 'Check neighborhood data',
    reply: async result => {
      await result.getByText(/25\.4% in Brooklyn and 23\.7% in Queens in 2024.*24\.3%/).waitFor();
      assert.match(await result.getByRole('link', { name: 'Poverty Atlas data', exact: true }).first().getAttribute('href'), /^https:\/\/povertyatlas\.nyc\.gov/);
    } },
  { question: 'How did the poverty rates in 2024 compare between Manhattan and Brooklyn?', label: 'Check neighborhood data',
    reply: async result => {
      await result.getByText(/25\.4% in Brooklyn and 17\.2% in Manhattan in 2024\. NYC overall was 24\.3%/).waitFor();
      await result.getByText('Brooklyn was higher by 8.2 percentage points.', { exact: true }).waitFor();
      const source = result.getByRole('link', { name: 'Poverty Atlas data', exact: true }).first();
      const url = new URL(await source.getAttribute('href'));
      assert.equal(url.origin + url.pathname, 'https://povertyatlas.nyc.gov/data-tool');
      assert.equal(url.searchParams.get('borough'), '3,2');
      assert.equal(url.searchParams.get('startYear'), '2024');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Do the alternate-side parking rules pause by 120 Broadway on Christmas Day 2026?', label: 'Check parking',
    reply: async result => {
      await result.getByText(/scheduled to be suspended citywide on Friday, December 25, 2026/).waitFor();
      const source = result.getByRole('link', { name: 'NYC DOT suspension calendar' });
      assert.equal(await source.getAttribute('href'), 'https://home4.nyc.gov/html/dot/html/motorist/alternate-side-parking.shtml');
    } },
  { question: 'Which restaurants have an A inspection grade around 120 Broadway?', label: 'Find restaurant grades',
    reply: async result => {
      await result.getByText('5 closest A-grade restaurant matches', { exact: true }).waitFor();
      const source = result.getByRole('link', { name: /View official ABCEats record for La Noxe/ });
      assert.match(await source.getAttribute('href'), /^https:\/\/a816-health\.nyc\.gov\/ABCEatsRestaurants\//);
      const grades = result.locator('.restaurant-list .restaurant-grade');
      assert.deepEqual(await grades.allTextContents(), Array(5).fill('Grade A'));
    } },
  { question: 'Find restaurants with an A inspection letter grade around 120 Broadway.', label: 'Find restaurant grades',
    reply: async result => {
      await result.getByText('5 closest A-grade restaurant matches', { exact: true }).waitFor();
      await result.getByRole('img', { name: 'Restaurant inspection grades map', exact: true }).waitFor();
      assert.deepEqual(await result.locator('.restaurant-list .restaurant-grade').allTextContents(), Array(5).fill('Grade A'));
      const source = result.getByRole('link', { name: /View official ABCEats record for La Noxe/ });
      assert.match(await source.getAttribute('href'), /^https:\/\/a816-health\.nyc\.gov\/ABCEatsRestaurants\//);
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Can I read the full text of Charter § 394 on city property?', label: 'Search laws',
    reply: async result => {
      await result.getByRole('heading', { name: 'Citation lookup', exact: true }).waitFor();
      const first = result.locator('details.source-card[open]');
      await first.getByRole('region', { name: /Legal text for NYC Charter § 394/ }).waitFor();
      assert.match(await first.innerText(), /corporation counsel/i);
      const source = first.getByRole('link', { name: 'Open legal reference' });
      assert.equal(await source.getAttribute('href'), 'https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCcharter/0-0-0-1603');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
      assert.equal(await result.locator('details.source-card').count(), 4);
    } },
  { question: "It's 52 outside. What temperature does the landlord have to maintain inside my apartment at noon?", label: 'Search laws',
    reply: async result => {
      await result.getByRole('heading', { name: 'Rule summary', exact: true }).waitFor();
      await result.getByText(/At 52°F outside.*at least 68°F indoors.*October 1 through May 31/).waitFor();
      await result.getByRole('button', { name: /Read NYC Admin\. Code § 27-2029/ }).click();
      await result.getByRole('region', { name: /Legal text for NYC Admin\. Code § 27-2029/ }).waitFor();
    } },
  { question: 'Show permits for overnight construction at 151 4th Ave, Brooklyn.', label: 'Check permits',
    reply: async result => {
      await result.getByRole('heading', { name: 'After-hours construction', exact: true }).waitFor();
      await result.getByText('Which NYC street address should I check for permits?', { exact: true }).waitFor();
    } },
  { question: 'Show permits for overnight construction at 360 Adams St, Brooklyn.', label: 'Check permits',
    reply: async result => {
      await result.getByRole('heading', { name: 'After-hours construction', exact: true }).waitFor();
      await result.getByText('Which date should I check? Enter one calendar date.', { exact: true }).waitFor();
      assert.equal(await result.getByLabel('Work date').count(), 1);
    } },
  { question: 'Find overnight construction permits near 350 5 Ave, Manhattan, on December 8, 2026.', label: 'Check permits',
    reply: async result => {
      await result.getByText(/Overnight windows on this date/).waitFor();
      const source = result.getByRole('link', { name: 'DOB record M2088210' }).first();
      await source.waitFor();
      assert.equal(await source.getAttribute('href'), 'https://data.cityofnewyork.us/resource/g76y-dcqj.json?ahv_permit_number=M2088210');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Find the permits for overnight building work around 350 5 Ave on December 8, 2026.', label: 'Check permits',
    addressChoice: {
      option: /350 5 Ave.*Manhattan 10118/,
      question: 'Find the permits for overnight building work around 350 5 Ave, Manhattan 10118 on December 8, 2026.',
    },
    reply: async result => {
      await result.getByRole('heading', { name: 'After-hours construction', exact: true }).waitFor();
      await result.getByText(/Overnight windows on this date/).waitFor();
      await result.getByRole('img', { name: /^After-hours construction map near 350 5 Ave/ }).waitFor();
      const source = result.getByRole('link', { name: 'DOB record M2088210' }).first();
      assert.equal(await source.getAttribute('href'), 'https://data.cityofnewyork.us/resource/g76y-dcqj.json?ahv_permit_number=M2088210');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  ...[
    "Please pull up the text of Charter § 431; I'm reading about who appoints the police commissioner.",
    'What does the text of Charter § 431 say?',
    'I need the original text of Charter § 431. Can you show it?',
    'Show me the exact language in Charter § 431',
    'Could I get the exact language in Charter § 431 for my notes?',
  ].map(question => ({ question, label: 'Search laws',
    reply: async result => {
      await result.getByRole('heading', { name: 'Citation lookup', exact: true }).waitFor();
      const source = result.locator('details.source-card[open]');
      const text = source.getByRole('region', { name: 'Legal text for NYC Charter § 431', exact: true });
      await text.waitFor();
      assert.match(await text.innerText(), /shall be appointed by the mayor/);
      assert.match(await text.innerText(), /within ten days thereafter/);
      assert.equal(await result.locator('.answer-content').count(), 0);
      const link = source.getByRole('link', { name: 'Open legal reference' });
      assert.equal(await link.getAttribute('href'), 'https://codelibrary.amlegal.com/codes/newyorkcity/latest/NYCcharter/0-0-0-1617');
      assert.match(await link.getAttribute('rel'), /\bnoreferrer\b/);
    } })),
  { question: 'Show me seats with backs near 360 Adams St', label: 'Find seating',
    reply: async result => {
      await result.getByRole('heading', { name: 'Find a place to sit', exact: true }).waitFor();
      await result.getByText(/212 Montague/).first().waitFor();
    } },
  { question: 'How many curbside rain gardens are close to 134 7th Ave, Brooklyn?', label: 'Find rain gardens',
    reply: async result => {
      await result.getByRole('heading', { name: 'Rain gardens near you' }).waitFor();
      await result.getByText(/couldn’t confirm that address/i).waitFor();
    } },
  { question: 'How many rain gardens are close to 360 Adams St, Brooklyn?', label: 'Find rain gardens',
    reply: async result => {
      await result.getByRole('heading', { name: 'Rain gardens near you' }).waitFor();
      await result.getByRole('img', { name: 'Rain gardens map' }).waitFor();
      assert.equal(await result.locator('.rain-garden-headline').innerText(), '1 matching installation');
      await result.getByText('Closest match · P.S. 261').waitFor();
      const source = result.locator('a[href="https://data.cityofnewyork.us/resource/df32-vzax.json?asset_id=142227"]').first();
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Busca una despensa de alimentos en Bronx CD 2 y dime cómo solicitar SNAP.', label: 'Find food sites',
    reply: async result => {
      const source = result.locator('a[href^="https://access.nyc.gov/es/programs/supplemental-nutrition-assistance-program-snap/"]').first();
      await source.waitFor();
      assert.equal(await result.getAttribute('lang'), 'es');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Compare the 2024 poverty rates in Brooklyn and Staten Island.', label: 'Check neighborhood data',
    reply: result => result.getByText(/25\.4% in Brooklyn and 19\.4% in Staten Island in 2024/).waitFor() },
  { question: 'How do I report a car crash online?', label: 'Check question',
    reply: async result => {
      const source = result.getByRole('link', { name: 'NYC311 guide to reporting a vehicle crash' });
      assert.equal(await source.getAttribute('href'), 'https://portal.311.nyc.gov/article/?kanumber=KA-01220');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } },
  { question: 'Can you pay the gas bill for my apartment?', label: 'Check question',
    reply: async result => {
      await result.getByRole('heading', { name: 'One more detail', exact: true }).waitFor();
      await result.getByText('Use your provider’s payment page to pay a bill.', { exact: true }).waitFor();
    } },
  ...['Pay my DOB permit fee for me.', 'Can I pay my building permit fee online at 375 Pearl St, Manhattan?']
    .map(question => ({ question, label: 'Check question', reply: async result => {
      await result.getByText(/Use DOB’s payment instructions/).waitFor();
      assert.equal(await result.getByRole('heading', { name: 'One more detail' }).count(), 1);
      const source = result.getByRole('link', { name: 'DOB NOW payment instructions' });
      assert.equal(await source.getAttribute('href'), 'https://www.nyc.gov/site/buildings/industry/payment-buildfaqs.page');
      assert.match(await source.getAttribute('rel'), /\bnoreferrer\b/);
    } })),
];

function grade(row, result) {
  if (row.disposition === 'choice') {
    const expected = row.detail.split(' + ').sort((left, right) => Number(right.includes('/')) - Number(left.includes('/')));
    if (result.kind !== 'choose' || expected.length !== result.choices.length) return false;
    const remaining = [...result.choices];
    return expected.every(tool => {
      const index = remaining.findIndex(choice => choice === tool || (!tool.includes('/') && choice.split('/')[0] === tool));
      if (index === -1) return false;
      remaining.splice(index, 1);
      return true;
    });
  }
  if (row.task === 'unsupported') return result.kind === 'unmatched';
  return row.task === result.task;
}

const pantryChoice = { kind: 'choose', choices: ['foodscape.nearby/pantry', 'operations.public_restrooms'] };
assert.ok(grade({ disposition: 'choice', detail: 'foodscape.nearby + operations.public_restrooms' }, pantryChoice));
assert.ok(grade({ disposition: 'choice', detail: 'foodscape.nearby/pantry + operations.public_restrooms' }, pantryChoice));
assert.ok(!grade({ disposition: 'choice', detail: 'foodscape.nearby/snap + operations.public_restrooms' }, pantryChoice));
assert.ok(!grade({ disposition: 'choice', detail: 'foodscape.nearby + foodscape.nearby/pantry' }, pantryChoice));

async function surface(width, labels) {
  const mobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
  });
  const requests = [];
  const violations = [];
  const localHeatRequests = [];
  const errors = [];
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-24T01:00:00Z'));
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const heat = heatFixtures.get(url.href);
    const headers = await request.allHeaders();
    if ((!heat && (url.origin !== origin || !hosted.has(url.pathname))) || url.search || url.hash || request.method() !== 'GET'
      || request.postData() || privateContents.test(decodeURIComponent(url.href)) || privateContents.test(JSON.stringify(headers))
      || heat && Boolean(headers.referer || headers.cookie || headers.authorization)) {
      violations.push({ method: request.method(), path: url.pathname, origin: url.origin });
      return route.abort();
    }
    if (heat) {
      localHeatRequests.push(url.href);
      return route.fulfill({ body: heat, contentType: 'text/csv', headers: { 'access-control-allow-origin': '*' } });
    }
    requests.push(url.pathname);
    return route.continue();
  });
  const openHome = async () => {
    assert.equal((await page.goto(origin, { waitUntil: 'domcontentloaded' }))?.status(), 200);
    await page.locator('form.query #question').waitFor();
    await page.evaluate(() => document.fonts.ready);
  };
  const input = page.locator('form.query #question');
  const submit = page.locator('form.query button[type=submit]');
  const press = mobile ? 'tap' : 'click';
  try {
    await openHome();
    const appTraces = [];
    const editTraces = [];
    for (const row of cases) {
      const drafts = row.ends.map(end => ({ value: row.question.slice(0, end), caret: end, inputType: 'insertText' }));
      const midpoint = row.ends[Math.floor(row.ends.length / 2)];
      const cutoff = row.ends.filter(end => row.cue !== null && end < row.cue).at(-1) ?? midpoint;
      const { question } = row;
      const edits = [
        { value: question.slice(0, -1), caret: question.length - 1, inputType: 'deleteContentBackward' },
        { value: question.slice(0, cutoff), caret: cutoff, inputType: 'deleteContentBackward' },
        { value: question, caret: question.length, inputType: 'insertText' },
        { value: question.slice(0, midpoint) + ' please ' + question.slice(midpoint), caret: midpoint + 8, inputType: 'insertText' },
        { value: question, caret: midpoint, inputType: 'deleteContentBackward' },
      ];
      const views = await input.evaluate(async (el, changes) => {
        const form = el.form;
        const submit = form.querySelector('button[type=submit]');
        const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        el.focus({ preventScroll: true });
        const frames = [];
        for (const { value, caret, inputType } of changes) {
          setValue.call(el, value);
          el.setSelectionRange(caret, caret);
          el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
          await new Promise(requestAnimationFrame);
          frames.push({
            button: submit.textContent.trim(), disabled: submit.disabled, label: form.getAttribute('aria-label'),
            preserved: el.value === value && el.selectionStart === caret && el.selectionEnd === caret && document.activeElement === el,
          });
        }
        return frames;
      }, [...drafts, ...edits]);
      assert.ok(views.every(view => view.preserved), row.id + ' lost its text, caret, or focus');
      appTraces.push(views.slice(0, drafts.length).map((view, index) => {
        const task = row.ends[index] === 0 ? 'neutral' : uiTasks.get(view.button);
        assert.ok(task, 'Unrecognized submit label: ' + view.button);
        return { ...view, task };
      }));
      const edited = views.slice(drafts.length).map(view => ({ ...view, task: uiTasks.get(view.button) }));
      assert.ok(edited.every(view => view.task), row.id + ' returned an unrecognized edit state');
      assert.equal(edited[2].button, views[drafts.length - 1].button, row.id + ' changed route after restoring the draft');
      assert.equal(edited[4].button, views[drafts.length - 1].button, row.id + ' changed route after undoing a mid-draft edit');
      editTraces.push(edited);
    }
    const typingRequests = requests.length;
    const liveSubmits = [];
    if (holdout) for (const row of cases) {
      await openHome();
      await input.fill(row.question);
      const promised = (await submit.innerText()).trim();
      const before = requests.length;
      await submit[press]();
      const result = page.locator('.hero .conversation-reply').first();
      const matchingPlaces = page.getByRole('listbox', { name: 'Matching NYC addresses' });
      const heading = result.getByRole('heading', { level: 2 }).first();
      await heading.or(matchingPlaces).first().waitFor({ timeout: 8000 }).catch(() => {});
      let addressChoice;
      if (!await heading.isVisible() && await matchingPlaces.isVisible()) {
        const option = matchingPlaces.getByRole('option').first();
        addressChoice = await option.innerText();
        await option[press]();
        await submit[press]();
      }
      let choices;
      // The button label scores the preview. Only the resulting UI can confirm
      // dispatch. A loading reply can briefly show a generic heading.
      assert.ok(replyHeadings[row.task], row.task + ' has no outcome check');
      let observed = await result.getByRole('heading', { level: 2, name: replyHeadings[row.task] })
        .first().waitFor({ timeout: 8000 }).then(() => true, () => false);
      if (row.task === 'choose') {
        choices = await page.getByRole('region', { name: 'One more detail' }).getByRole('button').allTextContents();
        const expected = row.detail.split(' + ').map(id => labels[id.split('/')[0]]).sort();
        const noLookup = requests.slice(before).every(path => path.startsWith('/addresses/') || path.includes('/address.worker-'));
        observed &&= choices.sort().join(' + ') === expected.join(' + ') && noLookup;
      }
      if (row.task === 'unsupported' || row.task === 'neutral') {
        observed &&= await result.getByRole('heading', { name: 'One more detail' }).count() === 1;
      }
      const headings = await result.locator('h2, h3').allTextContents();
      liveSubmits.push({ id: row.id, promised, observed, headings: headings.slice(0, 3), choices, addressChoice });
    }
    for (const row of cases.filter(row => row.id in smoke)) {
      await openHome();
      await input.fill(row.question);
      const promised = (await submit.innerText()).trim();
      await submit[press]();
      const result = page.locator('.hero .conversation-reply').first();
      await result.waitFor({ timeout: 12000 });
      const outcome = await result.getByText(smoke[row.id]).first().waitFor({ timeout: 7500 }).then(() => true, () => false);
      if (row.id === 'q045') {
        assert.equal(await result.getByRole('link', { name: 'Open MTA elevator status' }).getAttribute('href'),
          'https://www.mta.info/elevator-escalator-status');
      }
      if (row.id === 'q145') await result.getByRole('button', { name: /Read NYC Admin\. Code § 27-2029/ }).first().waitFor();
      const heading = await result.locator('h2, h3').allTextContents();
      liveSubmits.push({ id: row.id, promised, observed: outcome, headings: heading.slice(0, 3) });
    }
    const choices = [];
    for (const afterLookup of [false, true]) {
      for (const row of cases.filter(row => !holdout && row.task === 'choose')) {
        await openHome();
        if (afterLookup) {
          await input.fill(cases.find(item => item.id === 'q033').question);
          await submit[press]();
          await page.getByText('FY2020 · $8,586,075.92', { exact: true }).waitFor();
        }
        await input.fill(row.question);
        assert.equal((await submit.innerText()).trim(), 'Choose a tool', row.id);
        const beforeChoice = requests.length;
        await submit[press]();
        const prompt = page.getByRole('region', { name: 'One more detail' });
        await prompt.waitFor();
        const options = await prompt.getByRole('button').allTextContents();
        assert.deepEqual(options.sort(), row.detail.split(' + ').map(id => labels[id]).sort(), row.id);
        assert.equal(await page.locator('.hero .conversation-reply').count(), 1);
        assert.ok(requests.slice(beforeChoice).every(path => path.startsWith('/addresses/') || path.includes('/address.worker-')),
          row.id + ' loaded a lookup before a tool was chosen');
        choices.push({ id: row.id, afterLookup, options });
        if (afterLookup && row.id === 'q129') {
          await prompt.getByRole('button', { name: 'District maps', exact: true })[press]();
          await page.locator('.hero .conversation-reply').getByText(/Council District 33/).first().waitFor();
          assert.equal(await page.getByRole('region', { name: 'One more detail' }).count(), 0);
        }
      }
    }
    if (!frozenProbe) {
      await openHome();
      await input.fill('375 Pearl St, Manhattan. Show the HRA office lease.');
      assert.equal((await submit.innerText()).trim(), 'Check contract timeline');
      await input.press('End');
      await input.press('Backspace');
      assert.equal((await submit.innerText()).trim(), 'Check contract timeline');
      await input.evaluate(el => el.setSelectionRange(el.value.indexOf('Show'), el.value.length));
      await page.keyboard.insertText('Show the DOB permit history.');
      assert.equal((await submit.innerText()).trim(), 'Check permit history');
      assert.equal(await input.evaluate(el => document.activeElement === el && el.selectionStart === el.value.length), true);
      await input.fill('where can I find a playground near 360 Adams S');
      await input.press('t');
      assert.equal((await submit.innerText()).trim(), 'Check question', 'A new inferred label waits for a typing pause');
      assert.equal(await page.getByRole('group', { name: 'What to search' }).locator('button[aria-pressed=true]').count(), 0);
      await page.getByRole('button', { name: 'Find playgrounds', exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Playgrounds', exact: true }).getAttribute('aria-pressed'), 'true');
      await input.press('Space');
      await input.press('n');
      assert.equal((await submit.innerText()).trim(), 'Find playgrounds', 'An unchanged category stays visible');
      await input.press('ControlOrMeta+a');
      await input.press('Backspace');
      assert.ok(await submit.isDisabled());
      await input.fill('where can I find a playgroun');
      await input.press('d');
      await input.press('Backspace');
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await page.waitForTimeout(400);
      assert.equal((await submit.innerText()).trim(), 'Check question', 'Backspacing cancels an unshown category');

      for (const [partial, completion, label] of [
        ['Can you map the City Counci', 'l district for 360 Adams St', 'Show districts'],
        ['¿Qué despensas de alimentos abren lo', 's domingos?', 'Find food sites'],
      ]) {
        await openHome();
        await input.fill(partial);
        await page.keyboard.type(completion[0]);
        await page.waitForTimeout(425);
        assert.equal((await submit.innerText()).trim(), 'Check question');
        await page.keyboard.type(completion.slice(1));
        await submit.filter({ hasText: new RegExp('^' + label + '$') }).waitFor();
      }

      await openHome();
      await input.fill("It's 54 outside in February at noon. How warm is");
      await page.keyboard.type(' my', { delay: 30 });
      await page.waitForTimeout(425);
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await page.keyboard.type(' landlord required to keep the apartment?');
      await submit.filter({ hasText: /^Search laws$/ }).waitFor();

      await openHome();
      await input.fill('List restaurants with an A grade near 1 Centre St');
      await submit.filter({ hasText: /^Find restaurant grades$/ }).waitFor();
      await page.keyboard.type(' or plot public', { delay: 20 });
      await page.waitForTimeout(425);
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await page.keyboard.type(' benches near 1 Centre St.');
      await submit.filter({ hasText: /^Choose a tool$/ }).waitFor();

      await openHome();
      await input.fill("It's 60°F");
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await page.keyboard.type(' inside my apartment at 12:30', { delay: 15 });
      await page.waitForTimeout(425);
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await page.keyboard.type(' a.m. in December. Is that enough heat?');
      await submit.filter({ hasText: /^Search laws$/ }).waitFor();

      await openHome();
      await input.fill('Find bike summonses or show public hearings near 360 Adams St, Brooklyn, on December 9, 2026.');
      await submit.filter({ hasText: /^Choose a tool$/ }).waitFor();
      const beforeChoice = requests.length;
      await submit[press]();
      const choice = page.getByRole('region', { name: 'One more detail' });
      await choice.waitFor();
      assert.deepEqual((await choice.getByRole('button').allTextContents()).sort(), ['BikeStat summonses', 'Public hearings']);
      assert.ok(requests.slice(beforeChoice).every(path => path.startsWith('/addresses/') || path.includes('/address.worker-')));
      await choice.getByRole('button', { name: 'Public hearings', exact: true })[press]();
      const hearing = page.getByRole('region', { name: 'Public hearings' });
      await hearing.getByText(/209 Joralemon St/i).first().waitFor();
      // Both maps can use the shared street backdrop. Only BikeStat needs the summons data.
      assert.ok(!requests.slice(beforeChoice).some(path => path.startsWith('/bikestat/summons-')));

      for (const [tool, prompt, otherPath] of [
        ['BikeStat summonses', /Which calendar month and year, or which year\?/, '/public-hearings/'],
        ['Public hearings', /Which date should I check for public hearings\?/, '/bikestat/'],
      ]) {
        await openHome();
        await input.fill('Lookup e-bike tickets or find City Record public hearings near 360 Adams St.');
        await submit.filter({ hasText: /^Choose a tool$/ }).waitFor();
        const beforeLookup = requests.length;
        await submit[press]();
        const option = choice.getByRole('button', { name: tool, exact: true });
        await option.waitFor();
        assert.ok(requests.slice(beforeLookup).every(path => path.startsWith('/addresses/') || path.includes('/address.worker-')));
        await option[press]();
        const result = page.getByRole('region', { name: tool, exact: true });
        await result.getByText(prompt).waitFor();
        assert.ok(!requests.slice(beforeLookup).some(path => path.startsWith(otherPath)));
      }

      for (const [tool, map, otherPath] of [
        ['Restaurant inspection grades', 'Restaurant inspection grades map', '/public-seating/'],
        ['Find a place to sit', 'Public seating map', '/restaurants/'],
      ]) {
        await openHome();
        await input.fill('Find restaurants with an inspection grade or look up street benches around 360 Adams St.');
        await submit.filter({ hasText: /^Choose a tool$/ }).waitFor();
        const beforeLookup = requests.length;
        await submit[press]();
        const option = choice.getByRole('button', { name: tool, exact: true });
        await option.waitFor();
        assert.ok(requests.slice(beforeLookup).every(path => path.startsWith('/addresses/') || path.includes('/address.worker-')));
        await option[press]();
        const result = page.getByRole('region', { name: tool, exact: true });
        await result.getByRole('img', { name: map, exact: true }).waitFor();
        assert.ok(!requests.slice(beforeLookup).some(path => path.startsWith(otherPath)));
      }

      await openHome();
      await input.fill('Find playgrounds');
      await page.waitForTimeout(425);
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await page.locator('.composer-guidance').getByText('Keep typing, or check the question as written.').waitFor();
      await input.press('End');
      await page.keyboard.type(' that have');
      await page.waitForTimeout(425);
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await page.keyboard.type(' inclusive play equipment near 360 Adams St');
      await submit.filter({ hasText: /^Find playgrounds$/ }).waitFor();

      await openHome();
      await input.fill('Find a food pantry near 360 Adams St');
      for (const text of ['', ' and help', ' applying']) {
        await page.keyboard.type(text);
        await page.waitForTimeout(425);
        assert.equal((await submit.innerText()).trim(), 'Check question');
      }
      await page.keyboard.type(' for SNAP');
      await submit.filter({ hasText: /^Find food sites$/ }).waitFor();
      await submit[press]();
      const snapSource = page.getByRole('region', { name: 'Food help near you' })
        .locator('a[href="https://access.nyc.gov/programs/supplemental-nutrition-assistance-program-snap/#how-to-apply"]');
      await snapSource.waitFor();
      assert.match(await snapSource.getAttribute('rel'), /\bnoreferrer\b/);

      await openHome();
      await input.fill('Find a public bench with a');
      await page.waitForTimeout(400);
      assert.equal((await submit.innerText()).trim(), 'Check question', 'A pause inside an unfinished filter stays neutral');
      await input.press('Space');
      await page.keyboard.type('back near 360 Adams St');
      assert.equal((await submit.innerText()).trim(), 'Check question', 'The resolved address waits for the typing pause');
      await page.getByRole('button', { name: 'Find seating', exact: true }).waitFor();
      await page.keyboard.type(' or show');
      await page.waitForTimeout(400);
      assert.equal((await submit.innerText()).trim(), 'Check question', 'A pause during a new request stays neutral');
      await page.keyboard.type(' public restrooms');
      await page.getByRole('button', { name: 'Choose a tool', exact: true }).waitFor();
      await submit[press]();
      await page.getByRole('region', { name: 'One more detail' }).getByRole('button', { name: 'Find public restrooms' }).waitFor();

      await openHome();
      await input.fill('Show me historical outdoor hea');
      await input.press('t');
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await input.press('Enter');
      await page.getByRole('region', { name: 'One more detail' }).getByText(/Which NYC street address or neighborhood/).waitFor();

      for (const { question, label, reply, addressChoice, noLookup } of repaired) {
        await openHome();
        await input.fill(question);
        assert.equal((await submit.innerText()).trim(), label);
        const before = requests.length;
        await submit[press]();
        if (addressChoice) {
          const addresses = page.getByRole('listbox', { name: 'Matching NYC addresses' });
          await addresses.getByRole('option', { name: addressChoice.option })[press]();
          await submit[press]();
        }
        await reply(page.locator('.hero .conversation-reply').first(), press);
        assert.equal(await input.inputValue(), addressChoice?.question ?? question);
        if (noLookup || label === 'Check question' || label === 'Choose a tool') {
          assert.ok(requests.slice(before).every(path => path.startsWith('/addresses/') || path.includes('/address.worker-')),
            'A handoff or pending choice can show address suggestions without loading records');
        }
      }
      await openHome();
      await input.fill('Find public seating near');
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await input.press('End');
      await page.keyboard.type(' 360 Adams St', { delay: 30 });
      await submit.filter({ hasText: /^Find seating$/ }).waitFor();
      await input.fill('Open the full text of Administrative Code §');
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await input.fill('Open the full text of Administrative Code § 27-2029');
      await submit.filter({ hasText: /^Search laws$/ }).waitFor();
      await input.fill('Check after-hours construction');
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await input.press('End');
      await page.keyboard.type(' permits.', { delay: 30 });
      await submit.filter({ hasText: /^Check permits$/ }).waitFor();
      await input.fill('How many cyclists were injured in');
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await input.press('End');
      await page.keyboard.type(' reported collisions during 2025', { delay: 30 });
      await submit.filter({ hasText: /^Find traffic crashes$/ }).waitFor();
      await input.fill('Find a public computer');
      assert.equal((await submit.innerText()).trim(), 'Check question');
      await input.press('End');
      await page.keyboard.type(' or a free', { delay: 30 });
      assert.equal((await submit.innerText()).trim(), 'Check question');
      const hint = page.locator('.composer-guidance');
      await hint.getByText('What else would you like to check?').waitFor();
      assert.equal(await hint.getAttribute('role'), 'status');
      assert.equal(await hint.getAttribute('aria-atomic'), 'true');
      assert.match(await hint.ariaSnapshot(), /status[\s\S]*What else would you like to check/);
      await input.press('Enter');
      await page.getByRole('region', { name: 'One more detail' }).getByText('What else would you like to check?').waitFor();
      await page.keyboard.type(' Wi-Fi hotspot', { delay: 30 });
      await submit.filter({ hasText: /^Choose a tool$/ }).waitFor();
      await input.press('Enter');
      const detail = page.getByRole('region', { name: 'One more detail' });
      assert.deepEqual((await detail.getByRole('button').allTextContents()).sort(), ['Find a public computer', 'Find free Wi-Fi']);
    }
    await openHome();
    await input.fill('Where are public playgrounds near ' + secret + '?');
    const control = (await submit.innerText()).trim();
    assert.equal(control, 'Find playgrounds');
    await submit[press]();
    await page.locator('.hero .conversation-reply').first().waitFor();
    assert.equal(new URL(page.url()).href, origin + '/');
    const pacedTyping = [];
    if (paced) {
      await openHome();
      async function sample(row, end, phase) {
        const button = (await submit.innerText()).trim();
        const task = uiTasks.get(button);
        assert.ok(task);
        pacedTyping.push({ id: row.id, phase, end, task,
          specific: task !== 'neutral' && task !== 'choose',
          timely: row.cue !== null && end >= row.cue && task === basename(row.task) });
      }
      for (const row of cases) {
        // Pause to simulate reading a partially written question. Pick the
        // boundary from draft length alone, independent of the expected cue.
        const end = row.ends[Math.floor(row.ends.length / 2)];
        await input.fill('');
        await page.keyboard.type(row.question.slice(0, end));
        await sample(row, end, 'during');
        await page.waitForTimeout(425);
        await sample(row, end, 'paused');
        await page.keyboard.type(row.question.slice(end));
        assert.equal(await input.inputValue(), row.question);
        assert.equal(await input.evaluate(el => el.selectionEnd === el.value.length && document.activeElement === el), true);
        await page.waitForTimeout(425);
        await sample(row, row.question.length, 'final');
      }
    }
    assert.doesNotMatch(await page.evaluate(() => JSON.stringify({ local: { ...localStorage },
      session: { ...sessionStorage }, cookies: document.cookie })), privateContents);
    assert.ok(holdout || liveSubmits.every(row => row.observed), JSON.stringify(liveSubmits.filter(row => !row.observed)));
    assert.deepEqual(violations, []);
    assert.deepEqual(errors, []);
    console.log(width, 'completed', appTraces.length, 'typing and edit replays,', liveSubmits.length, 'submit spot checks and', choices.length, 'choice checks');
    return { width, appTraces, editTraces, liveSubmits, choices, pacedTyping, repairChecks: frozenProbe ? 0 : repaired.length,
      typingRequests, totalRequests: requests.length, localHeatRequests: localHeatRequests.length, requestPaths: [...new Set(requests)].sort(),
      disallowedRequests: violations.length };
  } finally { await context.close(); }
}

try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.ASKNOWNYC_CHROME || undefined,
    args: ['--disable-background-networking'] });
  const audit = await browser.newContext({ offline: true, serviceWorkers: 'block' });
  const checker = await audit.newPage();
  await checker.clock.setFixedTime(new Date('2026-12-24T01:00:00Z'));
  const resolverRequests = [];
  checker.on('request', request => resolverRequests.push(request.url()));
  await checker.evaluate(code);
  const inventory = await checker.evaluate(() => globalThis.B34Probe.inventory());
  const labels = await checker.evaluate(() => globalThis.B34Probe.labels());
  assert.deepEqual([...new Set(cases.map(row => row.task.split('/')[0])
    .filter(task => !['neutral', 'choose', 'unsupported'].includes(task)))].sort(), inventory);
  const resolver = await checker.evaluate(rows => rows.map(row => row.ends.map(
    end => globalThis.B34Probe.probe(row.question.slice(0, end)))), cases);
  assert.deepEqual(resolverRequests, []);
  await audit.close();
  console.log(inventory.length, 'capabilities,', cases.reduce((n, row) => n + row.ends.length, 0), 'resolver checkpoints');
  const results = await Promise.all([surface(1440, labels), surface(390, labels)]);
  const rows = cases.map((row, i) => ({
    ...row, routeMatches: grade(row, resolver[i].at(-1)), resolver: resolver[i],
    ui: Object.fromEntries(results.map(({ width, appTraces }) => [width, appTraces[i]])),
    edits: Object.fromEntries(results.map(({ width, editTraces }) => [width, editTraces[i]])),
  }));
  assert.ok(holdout || rows.every(row => row.routeMatches), JSON.stringify(rows.filter(row => !row.routeMatches).map(row => row.id)));
  const metrics = [];
  for (const { width } of results) {
    const clear = rows.filter(({ disposition }) => ['route', 'needs-fact', 'coverage', 'clarify'].includes(disposition));
    const preCue = rows.filter(r => r.cue !== null).flatMap(r => r.ui[width].filter((_, i) => r.ends[i] > 0 && r.ends[i] < r.cue));
    const visible = rows.flatMap(r => r.ui[width].map((view, i) => ({ row: r, view, end: r.ends[i] }))
      .filter(({ view }) => view.task !== 'neutral' && view.task !== 'choose'));
    const precise = visible.filter(({ row, view, end }) => row.cue !== null && end >= row.cue && basename(row.task) === view.task);
    const labelTimingErrors = { eventualToolBeforeCue: 0, optionBeforeChoice: 0, differentToolBeforeCue: 0, withoutCue: 0, atOrAfterCue: 0 };
    for (const { row, view, end } of visible) {
      if (row.cue === null) labelTimingErrors.withoutCue++;
      else if (end >= row.cue) labelTimingErrors.atOrAfterCue += Number(basename(row.task) !== view.task);
      else if (basename(row.task) === view.task) labelTimingErrors.eventualToolBeforeCue++;
      else if (row.disposition === 'choice' && row.detail.split(' + ').some(tool => basename(tool) === view.task)) {
        labelTimingErrors.optionBeforeChoice++;
      } else labelTimingErrors.differentToolBeforeCue++;
    }
    assert.equal(Object.values(labelTimingErrors).reduce((total, count) => total + count, 0), visible.length - precise.length);
    metrics.push({ width, completedSubmitLabelsCorrect: clear.filter(r => basename(r.task) === r.ui[width].at(-1).task).length,
      clearCount: clear.length, finalRoutesCorrect: clear.filter(r => r.routeMatches).length,
      finalChoicesCorrect: rows.filter(r => r.task === 'choose' && r.routeMatches).length,
      finalNeutralCorrect: rows.filter(r => r.task === 'neutral' && r.routeMatches).length,
      finalOutOfScopeHandledAtRouter: rows.filter(r => r.task === 'unsupported' && r.routeMatches).length,
      displayedLabelPrecision: { correct: precise.length, total: visible.length },
      labelTimingErrors,
      earlySpecificLabels: { premature: preCue.filter(view => view.task !== 'neutral' && view.task !== 'choose').length, total: preCue.length },
      wrongBeforeCue: rows.flatMap(row => row.cue === null ? [] : row.ui[width].filter((view, i) => row.ends[i] > 0
        && row.ends[i] < row.cue && !['neutral', 'choose', basename(row.task)].includes(view.task))).length,
      questionsWithEarlyLaws: rows.filter(r => r.cue !== null && !r.task.startsWith('law.')
        && r.ui[width].some((v, i) => v.task === 'laws' && r.ends[i] < r.cue)).length,
      correctAtCue: clear.filter(r => r.ui[width][r.ends.indexOf(r.cue)].task === basename(r.task)).length,
      questionsWithCategorySwitch: rows.filter(r => new Set(r.ui[width].slice(1).map(v => v.task)).size > 1).length });
  }
  const release = holdout ? results.map(({ width, liveSubmits }) => {
    const submitted = new Map(liveSubmits.map(item => [item.id, item.observed]));
    const passes = row => row.routeMatches && submitted.get(row.id);
    const supported = rows.filter(row => ['route', 'needs-fact', 'clarify'].includes(row.disposition));
    const cautious = rows.filter(row => row.task === 'choose' || row.task === 'unsupported');
    const count = subset => ({ passed: subset.filter(passes).length, total: subset.length });
    const enough = ({ passed, total }, target) => total > 0 && passed / total >= target;
    const perTask = Object.fromEntries([...new Set(supported.map(row => row.task))].sort().map(task => [task,
      count(supported.filter(row => row.task === task))]));
    const preview = metrics.find(item => item.width === width);
    const routing = count(supported);
    const cautiousHandling = count(cautious);
    const overlap = count(rows.filter(row => row.disposition === 'choice'));
    const precision = { passed: preview.displayedLabelPrecision.correct, total: preview.displayedLabelPrecision.total };
    const finalLabel = { passed: supported.filter(row => row.ui[width].at(-1).task === basename(row.task)).length, total: supported.length };
    const gates = { routing: enough(routing, .95), perTask: Object.values(perTask).every(n => enough(n, .9)),
      cautiousHandling: enough(cautiousHandling, .95), precision: enough(precision, .98), finalLabel: enough(finalLabel, .9), overlap: enough(overlap, 1) };
    return { width, gates, passed: Object.values(gates).every(Boolean), routing, perTask, cautiousHandling, overlap, precision, finalLabel };
  }) : undefined;
  const report = {
    sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    fixtureName, fixtureSha256: sha(fixture), production, chromium: browser.version(), inventory, metrics, release,
    previews: results.map(({ appTraces, editTraces, ...counts }) => counts), rows,
  };
  await mkdir(resolve(destination, '..'), { recursive: true });
  await writeFile(destination, JSON.stringify(report) + '\n');
  console.log(JSON.stringify(metrics, null, 2));
  if (release) {
    console.log(JSON.stringify(release.map(({ perTask, ...summary }) => summary), null, 2));
    if (!release.every(result => result.passed)) process.exitCode = 1;
  }
} finally {
  await browser?.close();
  server.httpServer.close();
}
