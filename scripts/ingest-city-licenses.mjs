import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cache = resolve(process.env.ASKNOWNYC_CITY_LICENSE_CACHE ?? resolve(root, '.cache/city-licenses'));
const output = resolve(process.env.ASKNOWNYC_CITY_LICENSE_OUTPUT ?? resolve(root, 'public/neighborhood'));
const portal = 'https://data.cityofnewyork.us';
const pageSize = 5000;
const boroughs = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'];
const configurations = [
  {
    category: 'business', dataset: 'w7w3-xahh', publisher: 'NYC Department of Consumer and Worker Protection',
    fields: 'license_nbr,business_name,dba_trade_name,business_category,license_status,lic_expir_dd,address_building,address_street_name,address_borough,latitude,longitude',
    conditions: "license_type = 'Premises' AND address_type = 'Complete Address' AND address_state = 'NY' AND license_status = 'Active'",
  },
  {
    category: 'dining', dataset: 'fpeh-f7ci', publisher: 'NYC Department of Transportation',
    fields: ':id,business_legal_name,assumed_name_s,street,borough,license_type,license_status,license_expiration_date,latitude,longitude',
    conditions: "license_status = 'Issued' AND license_type IN ('Sidewalk', 'Roadway') AND borough IS NOT NULL",
  },
];
const flags = process.argv.slice(2);
if (flags.length > 1 || flags.some(flag => !['--refresh', '--offline'].includes(flag))) {
  throw new Error('Usage: node scripts/ingest-city-licenses.mjs [--refresh|--offline]');
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
const calendarDay = value => /^\d{4}-\d{2}-\d{2}/.test(value ?? '') ? value.slice(0, 10) : undefined;
const round = value => Math.round(value * 1e6) / 1e6;

async function save(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, path);
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function readSource(config) {
  const { category, dataset, fields, conditions } = config;
  const path = resolve(cache, `${dataset}.json`);
  if (!flags.includes('--refresh')) {
    try {
      return JSON.parse(await readFile(path, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT' || flags.includes('--offline')) throw error;
    }
  }
  const metadataUrl = `${portal}/api/views/${dataset}.json`;
  const metadata = await download(metadataUrl);
  const { id, rowsUpdatedAt } = JSON.parse(metadata);
  if (id !== dataset || !Number.isInteger(rowsUpdatedAt)) throw new Error(`Missing dataset version for ${dataset}`);
  const pages = [];
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const url = new URL(`${portal}/resource/${dataset}.json`);
    url.search = new URLSearchParams({
      $select: fields, $where: `${conditions} AND latitude IS NOT NULL AND longitude IS NOT NULL`,
      $order: ':id', $limit: String(pageSize), $offset: String(offset),
    }).toString();
    const page = await download(url.href);
    const values = JSON.parse(page);
    if (!Array.isArray(values)) throw new Error(`Unexpected export response for ${dataset}`);
    pages.push({ url: url.href, sha256: sha256(page), rows: values.length });
    rows.push(...values);
    if (values.length < pageSize) break;
  }
  const after = JSON.parse(await download(metadataUrl));
  if (after.rowsUpdatedAt !== rowsUpdatedAt) throw new Error(`${dataset} changed during ingestion. Retry the refresh.`);
  const source = {
    category, dataset, rowsUpdatedAt: new Date(rowsUpdatedAt * 1000).toISOString(),
    metadata: { url: metadataUrl, sha256: sha256(metadata) }, pages, rows,
  };
  await save(path, `${JSON.stringify(source)}\n`);
  return source;
}

function normalize(row, category, sourceDay) {
  const business = category === 'business';
  const id = clean(business ? row.license_nbr : row[':id']);
  const name = business ? clean(row.dba_trade_name) || clean(row.business_name)
    : clean(row.assumed_name_s) || clean(row.business_legal_name);
  const street = business ? [clean(row.address_building), clean(row.address_street_name)].filter(Boolean).join(' ') : clean(row.street);
  const borough = clean(business ? row.address_borough : row.borough);
  const detail = clean(business ? row.business_category : row.license_type);
  const expirationDate = calendarDay(business ? row.lic_expir_dd : row.license_expiration_date);
  const status = clean(row.license_status);
  const supportedStatus = business ? status === 'Active' : status === 'Issued';
  const point = [Number(row.latitude), Number(row.longitude)];
  const [lat, lon] = point;
  if (!/^[a-z0-9._~-]+$/i.test(id) || !name || !/^\d/.test(street) || !boroughs.includes(borough) || !detail) return;
  if (!supportedStatus || (expirationDate ? expirationDate < sourceDay : !business)) return;
  if (!(lat >= 40.45 && lat <= 40.95 && lon >= -74.3 && lon <= -73.65)) return;
  return { category, id, name, address: `${street}, ${borough}`,
    detail: business ? detail : `${detail} dining`, status, ...(expirationDate ? { expirationDate } : {}), point: point.map(round) };
}

const inputs = await Promise.all(configurations.map(readSource));
const records = [];
const sources = {};
const provenanceSources = {};
for (const [index, config] of configurations.entries()) {
  const source = inputs[index];
  if (source.dataset !== config.dataset || !source.rowsUpdatedAt || !Array.isArray(source.rows)) {
    throw new Error(`Unexpected cached source for ${config.dataset}`);
  }
  const categoryRecords = new Map();
  for (const row of source.rows) {
    const record = normalize(row, config.category, source.rowsUpdatedAt.slice(0, 10));
    if (!record) continue;
    if (categoryRecords.has(record.id)) throw new Error(`Duplicate ${config.category} source ID ${record.id}`);
    categoryRecords.set(record.id, record);
  }
  if (categoryRecords.size < 100 || !boroughs.every(borough =>
    [...categoryRecords.values()].some(record => record.address.endsWith(`, ${borough}`)))) {
    throw new Error(`Unexpected coverage for ${config.dataset}`);
  }
  const rights = { publisher: config.publisher, url: `${portal}/d/${config.dataset}`, date: source.rowsUpdatedAt.slice(0, 10) };
  sources[config.category] = rights;
  records.push(...categoryRecords.values());
  provenanceSources[config.category] = { ...rights, metadata: source.metadata, pages: source.pages,
    sourceRows: source.rows.length, mappedRecords: categoryRecords.size };
  console.log(`${config.publisher}: ${categoryRecords.size} mapped licenses, source updated ${rights.date}.`);
}

const snapshot = `${JSON.stringify({ schema: 1, sources, records })}\n`;
await save(resolve(output, 'city-licenses.json'), snapshot);
await save(resolve(output, 'CITY-LICENSES-PROVENANCE.json'), `${JSON.stringify({
  schema: 1,
  attribution: 'NYC Open Data, NYC Department of Consumer and Worker Protection and NYC Department of Transportation.',
  terms: 'https://www.nyc.gov/opendata/get-started/FAQs',
  assetSha256: sha256(snapshot),
  scope: 'Mapped DCWP premises licenses listed Active and issued DOT sidewalk and roadway dining licenses. Requires complete premises addresses and coordinates within NYC bounds. Excludes licenses past the listed expiration date as of the source release and omits personal contact fields and individual licenses. Coordinates are rounded to six decimals. This snapshot covers these two datasets, with no liquor, cannabis, event or other agency permit coverage.',
  sources: provenanceSources,
}, null, 2)}\n`);
console.log(`${Buffer.byteLength(snapshot)} bytes written.`);
