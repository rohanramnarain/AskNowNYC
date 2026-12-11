import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cache = resolve(process.env.ASKNOWNYC_SLAM_CACHE ?? resolve(root, '.cache/slam-neighborhood'));
const output = resolve(process.env.ASKNOWNYC_SLAM_OUTPUT ?? resolve(root, 'public/neighborhood'));
const slam = 'https://slam.beta.nyc/';
const layers = {
  liquor_pending: { category: 'liquor', dataset: 'f8i8-k2gm', portal: 'data.ny.gov', lamp: ['18c5a02ff71-layer-11', 'ApplicationID'] },
  liquor_active: { category: 'liquor', dataset: '9s3h-dpkz', portal: 'data.ny.gov', lamp: ['18c59d3a27d-layer-12', 'LicensePermitID'] },
  cannabis_license: { category: 'cannabis', dataset: 'jskf-tt3q', portal: 'data.ny.gov' },
  cannabis_retail: { category: 'cannabis', dataset: 'gttd-5u6y', portal: 'data.ny.gov' },
  dining_out: { category: 'dining', dataset: 'fpeh-f7ci', portal: 'data.cityofnewyork.us' },
  street_events: { category: 'events', dataset: 'tvpp-9vvx', portal: 'data.cityofnewyork.us' },
};
const districtIds = ['mn-cd1', 'mn-cd6', 'bx-cd2', 'bk-cd1', 'bk-cd4', 'bk-cd9'];
const inputs = ['manifest.json', ...districtIds.map(id => `${id}/list.json`)];
const flags = process.argv.slice(2);
if (flags.length > 1 || flags.some(flag => !['--refresh', '--offline'].includes(flag))) {
  throw new Error('Usage: node scripts/ingest-neighborhood.mjs [--refresh|--offline]');
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const staticUrl = path => new URL(`data/${path}`, slam).href;
const clean = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() || undefined : undefined;
const required = (value, context) => {
  const text = clean(value);
  if (!text) throw new Error(`Missing ${context}.`);
  return text;
};

async function download(path) {
  const url = staticUrl(path);
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}.`);
  return Buffer.from(await response.arrayBuffer());
}

async function readInputs() {
  if (!flags.includes('--refresh')) {
    const files = await Promise.all(inputs.map(async path => {
      try {
        return [path, await readFile(resolve(cache, path))];
      } catch (error) {
        if (error.code !== 'ENOENT' || flags.includes('--offline')) throw error;
        return null;
      }
    }));
    if (files.every(Boolean)) return { files: Object.fromEntries(files), downloaded: false };
  }
  const manifest = await download('manifest.json');
  const files = await Promise.all(inputs.slice(1).map(async path => [path, await download(path)]));
  const latest = await download('manifest.json');
  if (sha256(manifest) !== sha256(latest)) throw new Error('SLAM published a new manifest during ingestion. Retry the refresh.');
  return { files: Object.fromEntries([['manifest.json', manifest], ...files]), downloaded: true };
}

function activityPoint(row) {
  for (const [lat, lon] of [[row.plat, row.plon], [row.lat, row.lon]]) {
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= 40.45 && lat <= 40.95 && lon >= -74.3 && lon <= -73.65) {
      return [lat, lon];
    }
  }
}

function sourceFor(key, rid, sources) {
  const layer = layers[key];
  if (layer.lamp && /^[a-z0-9-]+$/i.test(rid)) {
    const url = new URL('https://lamp.sla.ny.gov/');
    url.searchParams.set('query', [...layer.lamp, rid].join(','));
    return { sourceUrl: url.href, sourceLabel: 'State Liquor Authority record' };
  }
  return { sourceUrl: sources[key].url, sourceLabel: sources[key].name };
}

function normalize(row, key, sources) {
  const rid = required(row.rid, `${key} record ID`);
  const name = clean(row.name) ?? clean(row.type) ?? rid;
  const source = sourceFor(key, rid, sources);
  if (key === 'street_events') {
    const segment = {
      category: 'events', name, status: 'Permitted event', address: clean(row.location),
      date: clean(row.start), endDate: clean(row.end), dateLabel: 'Starts', ...source,
      detail: [clean(row.type), clean(row.agency), clean(row.closure), clean(row.street_side)]
        .filter(Boolean).join(' · ') || undefined,
    };
    // A permit can contain separate rows for several street segments and dates.
    return { id: `${key}:${rid}:${sha256(JSON.stringify(segment)).slice(0, 12)}`, ...segment };
  }
  const rawStatus = clean(row.status);
  const status = key === 'liquor_pending' ? 'Pending application'
    : key === 'cannabis_license' && /^in[- ]process$/i.test(rawStatus ?? '') ? 'In process · not issued' : rawStatus;
  const detail = [clean(row.type), key === 'liquor_pending' && rawStatus, clean(row.operational)]
    .filter(Boolean).join(' · ') || undefined;
  // Dining IDs are built from lot, address, and seating type and can be shared by tenants.
  const tenant = key === 'dining_out' ? `:${sha256(JSON.stringify([name, clean(row.date)])).slice(0, 12)}` : '';
  return {
    id: `${key}:${rid}${tenant}`, category: layers[key].category, name, status,
    address: clean(row.street), date: clean(row.date), dateLabel: clean(row.date_label), ...source,
    detail, point: activityPoint(row), addressId: clean(row.aid), zip: clean(row.zip)?.match(/^\d{5}/)?.[0],
  };
}

async function save(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, path);
}

const { files, downloaded } = await readInputs();
const manifest = JSON.parse(files['manifest.json']);
const snapshotDate = required(manifest.data_fetched, 'snapshot timestamp');
if (!/^\d{4}-\d{2}-\d{2}T/.test(snapshotDate) || !Number.isFinite(Date.parse(snapshotDate))) {
  throw new Error(`Unrecognized SLAM snapshot timestamp: ${snapshotDate}`);
}

const sources = Object.fromEntries(Object.entries(layers).map(([key, layer]) => {
  const { id, name, url, rowsUpdatedAtIso } = manifest.sources[key];
  if (id !== layer.dataset || url !== `https://${layer.portal}/d/${layer.dataset}`) {
    throw new Error(`Unexpected source for SLAM layer ${key}.`);
  }
  return [key, { id, name, url, rowsUpdatedAt: rowsUpdatedAtIso }];
}));

const districts = districtIds.map(id => {
  const { label, borough, cb, counts } = manifest.districts[id];
  if (!Number.isInteger(cb)) throw new Error(`Invalid district number for ${id}.`);
  const list = JSON.parse(files[`${id}/list.json`]);
  const records = Object.keys(layers).flatMap(key => {
    const rows = list[key];
    if (!Array.isArray(rows) || rows.length !== counts[key]) throw new Error(`${id} ${key} count disagrees with the SLAM manifest.`);
    return rows.map(row => normalize(row, key, sources));
  });
  const unique = new Map();
  for (const record of records) {
    const duplicate = unique.get(record.id);
    if (duplicate && JSON.stringify(duplicate) !== JSON.stringify(record)) throw new Error(`Conflicting versions of ${record.id} in ${id}.`);
    unique.set(record.id, record);
  }
  return { id, name: required(label, 'district label'), borough: required(borough, 'borough'), number: cb, url: new URL(`${id}/`, slam).href, records: [...unique.values()] };
});

const snapshot = `${JSON.stringify({ schema: 1, snapshotDate, districts })}\n`;
const included = districts.flatMap(district => district.records);
const provenance = {
  snapshotDate,
  slamGeneratedAt: manifest.generated,
  assetSha256: sha256(snapshot),
  attribution: 'BetaNYC Street License and Activity Map (SLAM) and its New York City and State open data sources. AskNowNYC is an independent prototype.',
  upstream: {
    site: slam,
    about: new URL('about/', slam).href,
    glossary: new URL('glossary/', slam).href,
    software: 'https://github.com/BetaNYC/SLAM/tree/v2',
    softwareLicense: 'https://github.com/BetaNYC/SLAM/blob/v2/LICENSE',
    notes: 'AskNowNYC reads selected public JSON records and uses its own importer and interface.',
  },
  terms: {
    newYorkCity: 'https://www.nyc.gov/content/dam/nycgov/opendata/downloads/open-data-coordinators/NYC_OpenData_TechnicalStandardsManual.pdf',
    newYorkState: 'https://data.ny.gov/dataset/OPEN-NY-Terms-Of-Use/77gx-ii52',
  },
  inputs: Object.entries(files).map(([path, bytes]) => ({ url: staticUrl(path), sha256: sha256(bytes) })),
  sources,
  districtIds,
  scope: [
    'Pending liquor applications, active liquor licenses, cannabis licenses and registrations, approved outdoor dining and reported City permitted events.',
    'Cannabis in-process rows refer to applicants with proximity protection. Some applications do not appear in public data.',
    'Events have district and street-description data without point coordinates. Available record points support approximate straight-line distance.',
    'This is a dated snapshot of six community districts, not a permit determination or live agency lookup.',
  ],
};

if (downloaded) await Promise.all(Object.entries(files).map(([path, bytes]) => save(resolve(cache, path), bytes)));
await save(resolve(output, 'slam-snapshot.json'), snapshot);
await save(resolve(output, 'SLAM-PROVENANCE.json'), `${JSON.stringify(provenance, null, 2)}\n`);
const withoutPoint = included.filter(record => record.category !== 'events' && !record.point).length;
console.log(`${snapshotDate}: ${included.length} district record entries, ${included.filter(record => record.point).length} mapped, ${withoutPoint} unmapped non-event records, ${Buffer.byteLength(snapshot)} bytes.`);
