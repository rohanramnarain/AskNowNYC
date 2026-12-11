import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cache = resolve(process.env.ASKNOWNYC_BOUNDARIES_CACHE ?? resolve(root, '.cache/nyc-boundaries'));
const output = resolve(process.env.ASKNOWNYC_BOUNDARIES_OUTPUT ?? resolve(root, 'public/boundaries'));
const portal = 'https://data.cityofnewyork.us';
const config = [
  { id: 'borough', label: 'Boroughs', dataset: 'gthc-hcne', field: 'borocode', count: 5 },
  { id: 'community', label: 'Community districts', dataset: '5crt-au7u', field: 'boro_cd', count: 59 },
  { id: 'council', label: 'City Council districts', dataset: '872g-cjhh', field: 'coundist', count: 51 },
  { id: 'police', label: 'Police precincts', dataset: 'y76i-bdw7', field: 'precinct', count: 78 },
  { id: 'school', label: 'School districts', dataset: '8ugf-3d8u', field: 'schooldist', count: 32 },
];
const boroughs = ['', 'Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'];
const flags = process.argv.slice(2);
assert.ok(flags.length <= 1 && flags.every(flag => flag === '--refresh' || flag === '--offline'),
  'Usage: node scripts/ingest-boundaries.mjs [--refresh|--offline]');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function save(directory, filename, bytes) {
  await mkdir(directory, { recursive: true });
  const target = resolve(directory, filename);
  const staging = `${target}.${process.pid}.tmp`;
  await writeFile(staging, bytes);
  await rename(staging, target);
}

async function getSource(filename, url) {
  if (!flags.includes('--refresh')) {
    try {
      return { url, bytes: await readFile(resolve(cache, filename)) };
    } catch (error) {
      if (error.code !== 'ENOENT' || flags.includes('--offline')) throw error;
    }
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  JSON.parse(bytes);
  await save(cache, filename, bytes);
  return { url, bytes };
}

function screenDistance(point, a, b = a) {
  const scale = Math.cos(40.72 * Math.PI / 180);
  const dx = (b[0] - a[0]) * scale;
  const dy = b[1] - a[1];
  const x = (point[0] - a[0]) * scale;
  const y = point[1] - a[1];
  const sq = dx * dx + dy * dy;
  const position = sq ? Math.max(0, Math.min(1, (dx * x + dy * y) / sq)) : 0;
  return Math.hypot(x - position * dx, y - position * dy);
}

// Keep coincident boundaries together by simplifying the arcs between shared
// junctions in a canonical direction. The tolerance is approximately 12 m.
function simplifyArc(points, tolerance = 0.00011) {
  if (points.length <= 2) return points;
  if (String(points[0]) > String(points.at(-1))) return simplifyArc(points.toReversed(), tolerance).toReversed();
  const last = points.length - 1;
  const kept = new Uint8Array(points.length);
  kept[0] = kept[last] = 1;
  const spans = [[0, last]];
  while (spans.length) {
    const [start, end] = spans.pop();
    let furthest = start;
    let maximum = tolerance;
    for (let i = start + 1; i < end; i++) {
      const distance = screenDistance(points[i], points[start], points[end]);
      if (distance > maximum) {
        maximum = distance;
        furthest = i;
      }
    }
    if (furthest !== start) {
      kept[furthest] = 1;
      spans.push([start, furthest], [furthest, end]);
    }
  }
  return points.filter((_, index) => kept[index]);
}

function area(ring) {
  const [x, y] = ring[0];
  return ring.slice(1).reduce((sum, [lon, lat], i) => sum +
    (ring[i][0] - x) * (lat - y) - (lon - x) * (ring[i][1] - y), 0);
}

function simplifyRegions(regions) {
  const graph = new Map();
  function connect(a, b) {
    if (!graph.has(a)) graph.set(a, new Set());
    graph.get(a).add(b);
  }
  const normalized = regions.map(region => ({ ...region, polygons: region.polygons.map(polygon => polygon.map(ring => {
    const rounded = ring.map(point => point.slice(0, 2).map(value => Math.round(value * 1e6) / 1e6));
    const precise = area(rounded) ? rounded : ring;
    const path = precise.filter((point, index) => !index || String(point) !== String(precise[index - 1]));
    assert.equal(String(path[0]), String(path.at(-1)), 'Source polygon rings should be closed');
    for (let i = 1; i < path.length; i++) {
      const a = String(path[i - 1]);
      const b = String(path[i]);
      connect(a, b);
      connect(b, a);
    }
    return path;
  })) }));
  function simplifyRing(ring) {
    assert.ok(ring.length >= 4 && area(ring), 'Empty polygon ring after rounding');
    const perimeter = ring.slice(0, -1);
    const cuts = perimeter.flatMap((point, index) => graph.get(String(point)).size > 2 ? [index] : []);
    if (!cuts.length) cuts.push(0);
    if (cuts.length === 1) {
      const origin = perimeter[cuts[0]];
      let furthest = 0;
      for (let i = 1; i < perimeter.length; i++) {
        if (screenDistance(perimeter[i], origin) > screenDistance(perimeter[furthest], origin)) furthest = i;
      }
      cuts.push(furthest);
      cuts.sort((a, b) => a - b);
    }
    const shape = cuts.flatMap((index, i) => {
      const next = cuts[i + 1];
      const arc = next === undefined ? [...perimeter.slice(index), ...perimeter.slice(0, cuts[0] + 1)] : perimeter.slice(index, next + 1);
      return simplifyArc(arc).slice(0, -1);
    });
    shape.push(shape[0]);
    return shape.length >= 4 && Math.sign(area(shape)) === Math.sign(area(ring)) ? shape : ring;
  }
  return normalized.map(region => ({ ...region, polygons: region.polygons.map(polygon => polygon.map(simplifyRing)) }));
}

function regionFor(layer, feature) {
  const id = String(feature.properties[layer.field]);
  assert.match(id, /^\d{1,3}$/);
  const number = Number(id);
  const borough = boroughs[layer.id === 'borough' ? number : Math.floor(number / 100)];
  if (layer.id === 'community' && number % 100 >= 20) return; // Joint Interest Areas have no community board.
  const names = {
    borough: feature.properties.boroname,
    community: `${borough} Community District ${number % 100}`,
    council: `City Council District ${number}`,
    police: `Police Precinct ${number}`,
    school: `School District ${number}`,
  };
  const geometry = feature.geometry;
  assert.ok(geometry?.type === 'MultiPolygon' || geometry?.type === 'Polygon', 'Unexpected boundary geometry');
  if (layer.id === 'borough' || layer.id === 'community') assert.ok(borough && names[layer.id]);
  return { id, name: names[layer.id], ...(['borough', 'community'].includes(layer.id) ? { borough } : {}),
    polygons: geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates };
}

const prepared = await Promise.all(config.map(async config => {
  const { dataset, id, label, count } = config;
  const sourceUrl = `${portal}/d/${dataset}`;
  const exportUrl = id === 'borough' ? `${portal}/resource/${dataset}.geojson?$limit=10` : `${portal}/api/v3/views/${dataset}/query.geojson?accessType=DOWNLOAD`;
  const [input, metadata] = await Promise.all([
    getSource(`${id}.geojson`, exportUrl), getSource(`${id}.meta.json`, `${portal}/api/views/${dataset}.json`),
  ]);
  const { features } = JSON.parse(input.bytes);
  const meta = JSON.parse(metadata.bytes);
  assert.equal(meta.id, dataset);
  assert.ok(features?.length);
  const grouped = new Map();
  for (const feature of features) {
    const region = regionFor(config, feature);
    if (!region) continue;
    const existing = grouped.get(region.id);
    if (existing) existing.polygons.push(...region.polygons);
    else grouped.set(region.id, region);
  }
  assert.equal(grouped.size, count, `Unexpected number of ${label}`);
  const rows = [...grouped.values()].sort((a, b) => Number(a.id) - Number(b.id));
  const sourceDate = new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10);
  return {
    layer: { id, label, sourceUrl, regions: simplifyRegions(rows) },
    provenance: { id, label, dataset, sourceUrl, sourceDate, publisher: meta.attribution,
      release: /Current version:\s*([\w.-]+)/i.exec(meta.description)?.[1], originalFeatures: features.length, regionCount: rows.length,
      inputs: [input, metadata].map(({ url, bytes }) => ({ url, sha256: sha256(bytes) })) },
  };
}));

const snapshotDate = prepared.map(({ provenance }) => provenance.sourceDate).sort().at(-1);
const snapshot = JSON.stringify({ schema: 1, snapshotDate, layers: prepared.map(({ layer }) => layer) }) + '\n';
const provenance = {
  snapshotDate,
  assetSha256: sha256(snapshot),
  geometry: 'NYC Department of City Planning shoreline polygons simplified at approximately 12 meters for map display. Coordinates are rounded to six decimal places where this preserves the polygon. Small polygons and holes are retained. Community Joint Interest Areas are outside the community district layer.',
  limitations: 'School districts are administrative areas. Check New York City Public Schools separately for attendance zones or assignment. Use the linked publisher map for official boundary decisions.',
  inspiration: {
    title: 'BetaNYC NYC Boundaries Map',
    url: 'https://boundaries.beta.nyc/',
    repository: 'https://github.com/BetaNYC/nyc-boundaries',
    referenceRevision: 'ad5028dd2405d9ee5faff84a87e50b68a831ea3f',
    license: 'https://github.com/BetaNYC/nyc-boundaries/blob/ad5028dd2405d9ee5faff84a87e50b68a831ea3f/LICENSE',
    notice: 'BetaNYC credits non-code under CC BY 4.0 and code under GPL, as described in the upstream repository. AskNowNYC independently ingests the city datasets and uses its own code and interface.',
  },
  terms: 'https://www.nyc.gov/home/terms-of-use.page',
  openDataPolicy: 'https://opendata.cityofnewyork.us/wp-content/uploads/NYC_OpenData_TechnicalStandardsManual.pdf#page=6',
  layers: prepared.map(({ provenance }) => provenance),
};
await save(output, 'districts.json', snapshot);
await save(output, 'PROVENANCE.json', JSON.stringify(provenance, null, 2) + '\n');
console.log(`${snapshotDate}: ${prepared.map(({ layer }) => `${layer.id} ${layer.regions.length}`).join(', ')}. ${Buffer.byteLength(snapshot)} bytes.`);
