import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(process.env.ASKNOWNYC_SLAM_OUTPUT ?? resolve(root, 'public/neighborhood'));
const dataset = 'inkn-q76z';
const portal = 'https://data.cityofnewyork.us';
const sourceUrl = `${portal}/d/${dataset}`;
const metadataUrl = `${portal}/api/views/${dataset}.json`;
const radius = 550;
const metersPerLatitude = 111_195;
const metersPerLongitude = metersPerLatitude * Math.cos(40.72 * Math.PI / 180);
const pageSize = 5000;
// Named streets, highways, bridges, tunnels, boardwalks, paths, step streets and alleys.
const roadTypes = [1, 2, 3, 4, 5, 6, 7, 10];
const constructedStatus = '2';
const flags = process.argv.slice(2);
if (flags.length > 1 || flags.some(flag => !['--refresh', '--offline'].includes(flag))) {
  throw new Error('Usage: node scripts/ingest-neighborhood-streets.mjs [--refresh|--offline]');
}

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const activity = await readFile(resolve(output, 'slam-snapshot.json'));
const activityHash = digest(activity);
const queryHash = digest(JSON.stringify({ dataset, radius, roadTypes, constructedStatus }));
const cache = resolve(process.env.ASKNOWNYC_SLAM_STREETS_CACHE ?? resolve(root, '.cache/slam-neighborhood/streets'), `${activityHash.slice(0, 16)}-${queryHash.slice(0, 8)}`);
const snapshot = JSON.parse(activity);
const districts = snapshot.districts.map(({ id, records }) => ({ id, points: records.flatMap(record => record.point ? [record.point] : []) }));
if (snapshot.schema !== 1 || !districts.length || districts.some(district => !district.points.length)) {
  throw new Error('The SLAM snapshot needs a recognized schema and mapped records in each district.');
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return Buffer.from(await response.arrayBuffer());
}

async function save(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, path);
}

function query(district, offset) {
  const latitudes = district.points.map(point => point[0]);
  const longitudes = district.points.map(point => point[1]);
  const west = (Math.min(...longitudes) - radius / metersPerLongitude).toFixed(7);
  const east = (Math.max(...longitudes) + radius / metersPerLongitude).toFixed(7);
  const south = (Math.min(...latitudes) - radius / metersPerLatitude).toFixed(7);
  const north = (Math.max(...latitudes) + radius / metersPerLatitude).toFixed(7);
  const polygon = `POLYGON ((${west} ${south}, ${east} ${south}, ${east} ${north}, ${west} ${north}, ${west} ${south}))`;
  const url = new URL(`${portal}/resource/${dataset}.json`);
  url.search = new URLSearchParams({
    $select: 'objectid,full_street_name,stname_label,the_geom',
    $where: `status = '${constructedStatus}' and rw_type in (${roadTypes.join(',')}) and intersects(the_geom, '${polygon}')`,
    $order: 'objectid',
    $limit: String(pageSize),
    $offset: String(offset),
  }).toString();
  return url.href;
}

async function downloadDistrict(district) {
  const pages = [];
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const url = query(district, offset);
    const bytes = await download(url);
    const current = JSON.parse(bytes);
    if (!Array.isArray(current)) throw new Error(`Unexpected Centerline response for ${district.id}.`);
    pages.push({ url, sha256: digest(bytes) });
    rows.push(...current);
    if (current.length < pageSize) break;
  }
  return { id: district.id, pages, rows };
}

async function fetchInputs() {
  const path = resolve(cache, 'inputs.json');
  if (!flags.includes('--refresh')) {
    try {
      return JSON.parse(await readFile(path, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT' || flags.includes('--offline')) throw error;
    }
  }
  const metadata = await download(metadataUrl);
  const { rowsUpdatedAt } = JSON.parse(metadata);
  if (!Number.isInteger(rowsUpdatedAt)) throw new Error('Centerline did not identify a data update timestamp.');
  const areas = await Promise.all(districts.map(downloadDistrict));
  const latest = JSON.parse(await download(metadataUrl));
  if (rowsUpdatedAt !== latest.rowsUpdatedAt) throw new Error('Centerline changed during ingestion. Retry the refresh.');
  const inputs = { activityHash, sourceDate: new Date(rowsUpdatedAt * 1000).toISOString(), metadataSha256: digest(metadata), areas };
  await save(path, `${JSON.stringify(inputs)}\n`);
  return inputs;
}

const project = ([lat, lon]) => [lon * metersPerLongitude, lat * metersPerLatitude];
const cell = coordinate => Math.floor(coordinate / radius);
const nearby = new Map();
for (const location of districts.flatMap(district => district.points)) {
  const point = project(location);
  const key = `${cell(point[0])},${cell(point[1])}`;
  if (!nearby.has(key)) nearby.set(key, []);
  nearby.get(key).push(point);
}

function distanceSquaredToSegment([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const fraction = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared)) : 0;
  return (x - ax - fraction * dx) ** 2 + (y - ay - fraction * dy) ** 2;
}

function crossesActivityArea(points) {
  const projected = points.map(project);
  for (let i = 1; i < projected.length; i += 1) {
    const a = projected[i - 1];
    const b = projected[i];
    for (let x = cell(Math.min(a[0], b[0]) - radius); x <= cell(Math.max(a[0], b[0]) + radius); x += 1) {
      for (let y = cell(Math.min(a[1], b[1]) - radius); y <= cell(Math.max(a[1], b[1]) + radius); y += 1) {
        if (nearby.get(`${x},${y}`)?.some(point => distanceSquaredToSegment(point, a, b) <= radius ** 2)) return true;
      }
    }
  }
  return false;
}

const round = number => Math.round(number * 1e6) / 1e6;
const validPair = pair => Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite);
function streetSegments(row) {
  const sourceName = row.stname_label?.trim() || row.full_street_name?.trim();
  if (!sourceName || /^(?:unnamed|no name|unknown)(?: (?:street|road))?$/i.test(sourceName)) return [];
  const geometry = row.the_geom;
  const lines = geometry?.type === 'MultiLineString' ? geometry.coordinates
    : geometry?.type === 'LineString' ? [geometry.coordinates] : [];
  const name = sourceName.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase());
  return lines.flatMap(line => {
    if (!Array.isArray(line) || line.length < 2 || !line.every(validPair)) return [];
    const points = line.map(([lon, lat]) => [round(lat), round(lon)]).filter((point, i, all) =>
      i === 0 || point[0] !== all[i - 1][0] || point[1] !== all[i - 1][1]);
    return points.length > 1 && crossesActivityArea(points) ? [{ name, points }] : [];
  });
}

const inputs = await fetchInputs();
if (inputs.activityHash !== activityHash) throw new Error('The cached Centerline inputs belong to a different activity snapshot.');
const rows = new Map(inputs.areas.flatMap(area => area.rows).map(row => [row.objectid, row]));
const seen = new Set();
const streets = [...rows.values()].sort((left, right) => Number(left.objectid) - Number(right.objectid)).flatMap(streetSegments).filter(street => {
  const key = JSON.stringify(street);
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});
if (streets.length < 100) throw new Error('Centerline returned too few named streets for this area.');

const bytes = `${JSON.stringify({ schema: 1, sourceUrl, sourceDate: inputs.sourceDate, streets })}\n`;
await save(resolve(output, 'slam-streets.json'), bytes);
const provenance = {
  attribution: 'NYC Street Centerline, Office of Technology and Innovation (OTI), NYC Open Data.',
  sourceUrl,
  sourceDate: inputs.sourceDate,
  metadata: { url: metadataUrl, sha256: inputs.metadataSha256 },
  activitySnapshot: { date: snapshot.snapshotDate, sha256: activityHash },
  assetSha256: digest(bytes),
  boundingBoxQueries: inputs.areas.map(({ id, pages }) => ({ district: id, pages })),
  scope: 'Selected named, constructed road geometries within roughly 550 m of mapped SLAM locations. Coordinates are rounded to six decimal places and represented as latitude, longitude pairs.',
};
await save(resolve(output, 'SLAM-STREETS-PROVENANCE.json'), `${JSON.stringify(provenance, null, 2)}\n`);
console.log(`${inputs.sourceDate}: ${streets.length} named street geometry entries, ${Buffer.byteLength(bytes)} bytes.`);
