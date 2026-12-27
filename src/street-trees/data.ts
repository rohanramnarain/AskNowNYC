import { readPublicAsset } from '../search/public-cache';
import type { MapLocation } from '../addresses/types';
import type { BoundaryPoint } from '../boundaries/types';

const base = `${import.meta.env.BASE_URL}street-trees/`;
export const treeProvenanceUrl = `${base}PROVENANCE.json`;
export const cityTreeInventoryUrl = 'https://data.cityofnewyork.us/Environment/Forestry-Tree-Points/hn5i-inap';
export const treeSources = [
  { label: 'NYC Parks Tree Points', url: 'https://data.cityofnewyork.us/d/hn5i-inap' },
  { label: 'NYC Parks Planting Spaces', url: 'https://data.cityofnewyork.us/d/82zj-84is' },
  { label: 'District 33 Stewardship Map', url: 'https://treemap.lincolnrestler.nyc/' },
  { label: 'Snapshot provenance', url: treeProvenanceUrl },
];
export const treeRadiusFeet = 500;
export const treeRadiusMeters = treeRadiusFeet * .3048;
const coordinateScale = 10_000_000;
const cellSize = 50_000;
const recordBytes = 13;
const epoch = Date.UTC(2000, 0, 1);
const dayMillis = 86_400_000;

type Polygon = BoundaryPoint[][];
type Bounds = { west: number; south: number; east: number; north: number };
type StreetLine = [name: string, ...coordinates: number[]];
type Header = { species: string[]; conditions: string[]; streetNames: string[]; streets: number[][];
  land: Polygon[]; cells: [x: number, y: number, count: number][] };
export type TreeManifest = { schema: 2; version: string; file: string; bytes: number; uncompressedBytes: number;
  counts: { confirmed: number; newer: number }; treeUpdatedAt: string; spaceUpdatedAt: string };
type TreeSnapshot = { manifest: TreeManifest; species: string[]; conditions: string[]; records: DataView;
  cells: Map<string, { offset: number; count: number }>;
  streets: { bounds: Bounds; line: StreetLine }[]; land: { bounds: Bounds; polygon: Polygon }[] };
export type StreetTree = { id: number; point: BoundaryPoint; feet: number; species: string; condition: string; planted?: string };
export type StreetTreeResult = { kind: 'trees'; location: MapLocation; treeUpdatedAt: string; spaceUpdatedAt: string;
  streets: StreetLine[]; land: Polygon[]; confirmed: StreetTree[]; newer: StreetTree[];
  common: { name: string; count: number }[] };

function extent(points: readonly BoundaryPoint[]): Bounds {
  const bounds = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  for (const [x, y] of points) {
    bounds.west = Math.min(x, bounds.west);
    bounds.south = Math.min(y, bounds.south);
    bounds.east = Math.max(x, bounds.east);
    bounds.north = Math.max(y, bounds.north);
  }
  return bounds;
}

function intersects(a: Bounds, b: Bounds) {
  return a.west <= b.east && b.west <= a.east && a.south <= b.north && b.south <= a.north;
}

export function decodeStreetTrees(bytes: Uint8Array<ArrayBuffer>, manifest: TreeManifest): TreeSnapshot {
  const records = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 8 || records.getUint32(0) !== 0x4e594354 || bytes.byteLength !== manifest.uncompressedBytes) {
    throw new Error('Invalid street-tree snapshot');
  }
  const start = 8 + records.getUint32(4, true);
  if (start > bytes.byteLength) throw new Error('Incomplete street-tree directory');
  const { species, conditions, streetNames, streets, land, cells } = JSON.parse(new TextDecoder().decode(bytes.subarray(8, start))) as Header;
  let offset = start;
  const directory = new Map(cells.map(([x, y, count]) => {
    const cell = { offset, count };
    offset += count * recordBytes;
    return [`${x},${y}`, cell];
  }));
  if (directory.size !== cells.length || offset !== bytes.byteLength
    || offset - start !== (manifest.counts.confirmed + manifest.counts.newer) * recordBytes) {
    throw new Error('Street-tree record counts do not match the directory');
  }
  return {
    manifest, records, species, conditions, cells: directory,
    streets: streets.map(([name, ...coordinates]) => {
      const points: BoundaryPoint[] = [];
      for (let i = 0; i < coordinates.length; i += 2) {
        points.push([coordinates[i] / 100_000, coordinates[i + 1] / 100_000]);
      }
      return { bounds: extent(points), line: [streetNames[name], ...coordinates] };
    }),
    land: land.map(polygon => ({ bounds: extent(polygon[0]), polygon })),
  };
}

async function readStreetTrees() {
  const manifest = await readPublicAsset(treeProvenanceUrl, async response => {
    const manifest: TreeManifest = await response.json();
    if (manifest.schema !== 2 || !/^[a-f0-9]{16}$/.test(manifest.version) || manifest.file !== `trees-${manifest.version}.bin.gz`
      || !Number.isFinite(Date.parse(manifest.treeUpdatedAt)) || !Number.isFinite(Date.parse(manifest.spaceUpdatedAt))) {
      throw new Error('Invalid street-tree provenance');
    }
    return manifest;
  });
  return readPublicAsset(base + manifest.file, async response => {
    const bytes = new Uint8Array(await response.arrayBuffer());
    const compressed = bytes[0] === 31 && bytes[1] === 139;
    if (compressed && bytes.byteLength !== manifest.bytes) throw new Error('Incomplete street-tree download');
    const decoded = compressed
      ? new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
      : bytes;
    return decodeStreetTrees(decoded, manifest);
  });
}

let cached: Promise<TreeSnapshot> | undefined;
export function loadStreetTrees() {
  return cached ??= readStreetTrees().catch(error => { cached = undefined; throw error; });
}

export function commonTreeName(sourceName: string) {
  const separator = sourceName.indexOf(' - ');
  return separator < 0 ? sourceName : sourceName.slice(separator + 3).replace(/'([^']+)'/g, '‘$1’');
}

export function treeBounds([lon, lat]: BoundaryPoint, factor = 1): Bounds {
  const y = factor * treeRadiusMeters / 111_195;
  const x = y / Math.cos(lat * Math.PI / 180);
  return { west: lon - x, south: lat - y, east: lon + x, north: lat + y };
}

function nearbyDistanceMeters([lonA, latA]: BoundaryPoint, [lonB, latB]: BoundaryPoint) {
  // The local WGS84 radii of curvature keep the cutoff stable at this neighborhood scale.
  const radians = Math.PI / 180;
  const latitude = (latA + latB) * radians / 2;
  const eccentricitySquared = 0.00669437999014;
  const w = Math.sqrt(1 - eccentricitySquared * Math.sin(latitude) ** 2);
  const eastRadius = 6_378_137 * Math.cos(latitude) / w;
  const northRadius = 6_378_137 * (1 - eccentricitySquared) / w ** 3;
  return Math.hypot((lonB - lonA) * radians * eastRadius, (latB - latA) * radians * northRadius);
}

export function lookupStreetTrees(location: MapLocation, snapshot: TreeSnapshot): StreetTreeResult {
  const { records, species, conditions } = snapshot;
  const confirmed: StreetTree[] = [];
  const newer: StreetTree[] = [];
  // The margin covers the small difference between the bounding projection and the exact radius check.
  const bounds = treeBounds(location.point, 1.02);
  const cell = (value: number) => Math.floor(value * coordinateScale / cellSize);
  for (let x = cell(bounds.west); x <= cell(bounds.east); x++) {
    for (let y = cell(bounds.south); y <= cell(bounds.north); y++) {
      const group = snapshot.cells.get(`${x},${y}`);
      if (!group) continue;
      for (let i = 0; i < group.count; i++) {
        const offset = group.offset + i * recordBytes;
        const point: BoundaryPoint = [(x * cellSize + records.getUint16(offset + 4, true)) / coordinateScale,
          (y * cellSize + records.getUint16(offset + 6, true)) / coordinateScale];
        const meters = nearbyDistanceMeters(location.point, point);
        if (meters > treeRadiusMeters) continue;
        const day = records.getUint16(offset + 11, true);
        const tree: StreetTree = { id: records.getUint32(offset, true), point, feet: meters / .3048,
          species: species[records.getUint16(offset + 8, true)], condition: conditions[records.getUint8(offset + 10)] };
        if (day) newer.push({ ...tree, planted: new Date(epoch + day * dayMillis).toISOString().slice(0, 10) });
        else confirmed.push(tree);
      }
    }
  }
  const closestFirst = (a: StreetTree, b: StreetTree) => a.feet - b.feet || a.id - b.id;
  confirmed.sort(closestFirst);
  newer.sort(closestFirst);
  const identified = new Map<string, number>();
  for (const tree of confirmed) {
    if (/^unknown\b/i.test(tree.species)) continue;
    const name = commonTreeName(tree.species);
    identified.set(name, (identified.get(name) ?? 0) + 1);
  }
  const common = [...identified].sort(([aName, a], [bName, b]) => b - a || aName.localeCompare(bName)).slice(0, 3)
    .map(([name, count]) => ({ name, count }));
  const mapBounds = treeBounds(location.point, 2.1);
  const streets = snapshot.streets.filter(street => intersects(street.bounds, mapBounds)).map(street => street.line);
  const land = snapshot.land.filter(area => intersects(area.bounds, mapBounds)).map(area => area.polygon);
  return { kind: 'trees', location, treeUpdatedAt: snapshot.manifest.treeUpdatedAt, spaceUpdatedAt: snapshot.manifest.spaceUpdatedAt,
    confirmed, newer, common, streets, land };
}
