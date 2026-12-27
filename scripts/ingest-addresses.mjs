import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';
import { expandedStreets, packStreet } from '../src/addresses/codec.mjs';

const release = {
  version: '2026-07-07',
  published: '2026-07-10',
  sha256: 'f0783376b2897f257db090429f316f4b41cf2f9a578d77250f9268247a4f1330',
};
const columns = ['objectid', 'house_number', 'house_number_suffix', 'full_street_name', 'zipcode', 'boroughcode',
  'the_geom', 'address_status', 'address_source'];
const source = new URL('https://data.cityofnewyork.us/resource/uf93-f8nk.csv');
source.search = new URLSearchParams({ $select: columns.join(','), $order: 'objectid', $limit: '1000000' });
const sourceUrl = source.href;
const root = fileURLToPath(new URL('..', import.meta.url));
const cache = resolve(process.env.ASKNOWNYC_ADDRESSES_CACHE ?? resolve(root, '.cache/addresses'));
const output = resolve(process.env.ASKNOWNYC_ADDRESSES_OUTPUT ?? resolve(root, 'public/addresses'));
const versionKey = release.version.replaceAll('-', '');
const csv = resolve(cache, `oti-${versionKey}.csv`);
const flags = process.argv.slice(2);
assert.ok(flags.length <= 1 && flags.every(flag => flag === '--refresh' || flag === '--offline'),
  'Usage: node scripts/ingest-addresses.mjs [--refresh|--offline]');

async function fileHash(path) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex');
}

async function sourceFile() {
  await mkdir(cache, { recursive: true });
  const cached = await stat(csv).then(() => true, error => {
    if (error.code !== 'ENOENT') throw error;
    return false;
  });
  if (cached && !flags.includes('--refresh')) return csv;
  assert.ok(!flags.includes('--offline'), `No cached OTI ${release.version} export at ${csv}`);
  const temporary = `${csv}.${process.pid}.download`;
  try {
    const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(240_000) });
    if (!response.ok || !response.body) throw new Error(`OTI download returned HTTP ${response.status}`);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary, { flags: 'wx' }));
    assert.equal(await fileHash(temporary), release.sha256, 'OTI export changed. Confirm the source version and checksum before rebuilding.');
    await rename(temporary, csv);
  } finally {
    await rm(temporary, { force: true });
  }
  return csv;
}

function csvFields(line) {
  const fields = [];
  let position = 0;
  while (position <= line.length) {
    if (line[position] !== '"') {
      const comma = line.indexOf(',', position);
      if (comma === -1) return [...fields, line.slice(position)];
      fields.push(line.slice(position, comma));
      position = comma + 1;
      continue;
    }
    let field = '';
    position++;
    while (position < line.length) {
      const character = line[position++];
      if (character !== '"') field += character;
      else if (line[position] === '"') {
        field += '"';
        position++;
      } else break;
    }
    fields.push(field);
    if (position === line.length) return fields;
    assert.equal(line[position++], ',', 'Unexpected character after quoted address field');
  }
  return fields;
}

const clean = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ');

async function* normalizedRows(path) {
  const rows = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  let header = true;
  for await (const line of rows) {
    const fields = csvFields(line);
    if (header) {
      assert.deepEqual(fields, columns, 'Unexpected OTI schema');
      header = false;
      continue;
    }
    assert.equal(fields.length, columns.length, 'Unexpected OTI field count');
    const [, number, numberSuffix, streetName, ZIP, borough, geom] = fields;
    const suffix = clean(numberSuffix);
    const house = clean(number) + (suffix ? `${/^\p{L}$/u.test(suffix) ? '' : ' '}${suffix}` : '');
    const street = clean(streetName);
    if (!/^[1-5]$/.test(borough) || !street || !/^\d[\d\p{L}/ -]{0,23}$/iu.test(house)) continue;
    const point = /^POINT \((-?[\d.]+)\s+(-?[\d.]+)\)$/i.exec(geom);
    const lon = Number(point?.[1]);
    const lat = Number(point?.[2]);
    if (!(lon > -74.27 && lon < -73.68 && lat > 40.48 && lat < 40.94)) continue;
    yield `${street}\t${borough}\t${house}\t${/^\d{5}$/.test(ZIP) ? ZIP : ''}\t${lon.toFixed(5)}\t${lat.toFixed(5)}\n`;
  }
}

function sortRows(input, sorted, temporary) {
  return new Promise((ready, reject) => {
    const sort = spawn('sort', ['-u', '-T', temporary, '-o', sorted, input], {
      env: { ...process.env, LC_ALL: 'C' }, stdio: 'inherit',
    });
    sort.once('error', reject);
    sort.once('close', code => code === 0 ? ready() : reject(new Error(`sort failed with exit ${code}`)));
  });
}

const counts = Object.fromEntries(['1', '2', '3', '4', '5'].map(borough => [borough, 0]));
let groups = 0;
let decodedBytes = 0;

const decodedHash = createHash('sha256');
const canonicalHash = createHash('sha256');

async function* groupedRows(path) {
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  let group;
  let points = [];
  let chunk = '';
  function finishStreet() {
    const [street, borough] = group.split('\t');
    const packed = packStreet(street, borough, points);
    const original = '\t' + group + '\n' + points.map(row => row.join('\t') + '\n').join('');
    assert.equal([...expandedStreets(packed)].join(''), original, 'Address rows changed during packing');
    canonicalHash.update(original);
    decodedHash.update(packed);
    decodedBytes += Buffer.byteLength(packed);
    points = [];
    return packed;
  }
  for await (const line of lines) {
    const [street, borough, ...point] = line.split('\t');
    const key = street + '\t' + borough;
    if (key !== group) {
      if (group) chunk += finishStreet();
      group = key;
      groups++;
      if (chunk.length >= 64_000) {
        yield chunk;
        chunk = '';
      }
    }
    counts[borough]++;
    points.push(point);
  }
  if (group) yield chunk + finishStreet();
}

const input = await sourceFile();
assert.equal(await fileHash(input), release.sha256, 'OTI source file checksum mismatch');
await mkdir(output, { recursive: true });
const staging = await mkdtemp(resolve(output, '.build-'));
try {
  const rows = resolve(staging, 'rows.tsv');
  const sorted = resolve(staging, 'sorted.tsv');
  await pipeline(normalizedRows(input), createWriteStream(rows));
  await sortRows(rows, sorted, staging);
  const result = resolve(staging, 'addresses.tsv.gz');
  await pipeline(groupedRows(sorted), createGzip({ level: 9 }), createWriteStream(result));
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  assert.ok(total > 900_000 && Object.values(counts).every(count => count > 50_000), 'Incomplete NYC address coverage');
  const sha256 = await fileHash(result);
  const asset = `nyc-oti-${versionKey}-${sha256.slice(0, 12)}.tsv.gz`;
  const manifest = {
    schema: 2, version: release.version, asset, count: total, groups,
    counts, decodedBytes, bytes: (await stat(result)).size, sha256,
    decodedSha256: decodedHash.digest('hex'), rowsSha256: canonicalHash.digest('hex'),
    source: {
      name: 'NYC AddressPoint',
      publisher: 'NYC Office of Technology and Innovation',
      version: release.version, published: release.published,
      url: sourceUrl, sha256: release.sha256,
      catalog: 'https://data.cityofnewyork.us/d/uf93-f8nk',
      methodology: 'https://github.com/CityOfNewYork/nyc-geo-metadata/blob/main/Metadata/Metadata_AddressPoint.md',
      terms: 'https://www.nyc.gov/home/terms-of-use.page',
    },
    coverage: 'Numbered points from the City address file in all five boroughs. The source may omit alternate, recently added, or interpolated addresses. Named places without a house number are excluded.',
    format: 'Gzipped UTF-8 TSV. Each street and borough has a point count and four signed delta columns (house, ZIP, longitude and latitude). Printable 5-bit varints reset per street. Negative houses encode a hyphen before the last two digits. !literal! preserves other spellings. Zero ZIP means missing. Coordinates use 1/100000 degree units. rowsSha256 covers the original grouped TSV in pickup route order.',
  };
  await writeFile(resolve(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  await rename(result, resolve(output, asset));
  await rename(resolve(staging, 'manifest.json'), resolve(output, 'manifest.json'));
  console.log(`Published ${total.toLocaleString('en-US')} OTI address points across ${groups.toLocaleString('en-US')} street and borough groups (${manifest.bytes.toLocaleString('en-US')} gzip bytes).`);
} finally {
  await rm(staging, { recursive: true, force: true });
}
