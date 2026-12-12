import type { MapLocation } from '../addresses/types';
import { containsPoint, nearBoundary } from '../boundaries/geometry';
import type { BoundaryPoint, BoundaryRegion, BoundarySnapshot } from '../boundaries/types';
import { bikeVehicles, type BikeFilter, type BikePeriod, type BikeVehicle } from './query';

const base = import.meta.env.BASE_URL;
export const bikeProvenanceUrl = `${base}bikestat/PROVENANCE.json`;
export const bikeSources = [
  ['BetaNYC BikeStat', 'https://bikestat.beta.nyc/'],
  ['NYPD historic data', 'https://data.cityofnewyork.us/d/bme5-7ty4'],
  ['NYPD year-to-date data', 'https://data.cityofnewyork.us/d/57p3-pdcj'],
] as const;

export const bikeVehicleLabels: Record<BikeFilter, string> = {
  all: 'All vehicle types', BIKE: 'Pedal bicycles', EBIKE: 'E-bikes', ESCOOTER: 'E-scooters', DBIKE: 'Dirt bikes', MOPED: 'Mopeds',
};
export const bikeVehiclePrefixes: Record<BikeFilter, string> = {
  all: '', BIKE: 'pedal bicycle ', EBIKE: 'e-bike ', ESCOOTER: 'e-scooter ', DBIKE: 'dirt bike ', MOPED: 'moped ',
};

type FileEntry = { file: string; bytes: number; sha256: string };
export type BikeManifest = {
  schema: 1;
  version: string;
  firstMonth: string;
  lastMonth: string;
  vehicleStart: Record<BikeVehicle, string>;
  rows: { included: number; source: number; missingCoordinates: number; unassignedDistrict: number; jointInterestAreas: number };
  assets: { counts: FileEntry; map: FileEntry };
};
type PackedPoint = [lon: number, lat: number, label: string];
type PackedCount = [month: number, vehicle: number, pointIndex: number, count: number];
export type DistrictCounts = { points: PackedPoint[]; years: Record<number, PackedCount[]> };
export type DistrictBackdrop = { streets: number[][]; routes: number[][] };
type BikeSnapshot<T> = { schema: 1; districts: Record<string, T> };
type Coverage = { from: string; through: string };
type Marker = { point: BoundaryPoint; label: string; count: number };
export type BikeCount = {
  kind: 'count';
  coverage: Coverage;
  partial: boolean;
  count: number;
  markers: Marker[];
} | { kind: 'unavailable'; coverage: Coverage };

function cached<T>(load: () => Promise<T>) {
  let current: Promise<T> | undefined;
  return () => current ??= load().catch(error => { current = undefined; throw error; });
}

async function get(url: string) {
  const response = await fetch(url, { redirect: 'error' });
  if (!response.ok) throw new Error('BikeStat asset unavailable');
  return response;
}

async function readPacked<T>(asset: FileEntry, prefix: 'summons' | 'map') {
  if (!new RegExp(`^${prefix}-[a-f0-9]{16}\\.json\\.gz$`).test(asset.file)) throw new Error('Unexpected BikeStat filename');
  const bytes = await (await get(`${base}bikestat/${asset.file}`)).arrayBuffer();
  const header = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  const contents = header[0] === 31 && header[1] === 139
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
    : JSON.parse(new TextDecoder().decode(bytes));
  const snapshot = contents as BikeSnapshot<T>;
  if (snapshot.schema !== 1 || Object.keys(snapshot.districts ?? {}).length !== 59) throw new Error('Unexpected BikeStat asset schema');
  return snapshot.districts;
}

export const loadBikeManifest = cached(async () => {
  const manifest = await (await get(bikeProvenanceUrl)).json() as BikeManifest;
  if (manifest.schema !== 1 || !manifest.assets?.counts || !manifest.assets?.map || !bikeVehicles.every(vehicle => manifest.vehicleStart?.[vehicle])) {
    throw new Error('Unexpected BikeStat manifest');
  }
  return manifest;
});

export const loadBikeCounts = cached(async () => readPacked<DistrictCounts>((await loadBikeManifest()).assets.counts, 'summons'));
const loadBackdrop = cached(async () => readPacked<DistrictBackdrop>((await loadBikeManifest()).assets.map, 'map'));
export async function loadBikeBackdrop(districtId: string) {
  return (await loadBackdrop())[districtId];
}

export const loadBikeDistricts = cached(async () => {
  const snapshot = await (await get(`${base}boundaries/districts.json`)).json() as BoundarySnapshot;
  const regions = snapshot.schema === 1 && snapshot.layers.find(layer => layer.id === 'community')?.regions;
  if (!regions || regions.length !== 59) throw new Error('Unexpected community districts');
  return regions;
});

export function bikeAddressDistrict(regions: BoundaryRegion[], location: MapLocation) {
  const matches = regions.filter(region => containsPoint(region, location.point));
  if (matches.length !== 1 || regions.some(region => region !== matches[0] && nearBoundary(region, location.point))) return;
  return matches[0];
}

export function countBikeSummonses(district: DistrictCounts, period: BikePeriod, vehicle: BikeFilter, manifest: BikeManifest): BikeCount {
  const covered = { from: vehicle === 'all' ? manifest.firstMonth : manifest.vehicleStart[vehicle], through: manifest.lastMonth };
  const year = String(period.year);
  const requestedMonth = period.month && `${year}-${String(period.month).padStart(2, '0')}`;
  const from = requestedMonth || `${year}-01`;
  const through = requestedMonth || `${year}-12`;
  if (from > covered.through || through < covered.from) return { kind: 'unavailable', coverage: covered };
  const coverage = { from: from < covered.from ? covered.from : from, through: through > covered.through ? covered.through : through };
  const vehicleIndex = vehicle === 'all' ? undefined : bikeVehicles.indexOf(vehicle);
  const locations = new Map<number, number>();
  let count = 0;
  for (const [month, type, point, events] of district.years[period.year] ?? []) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    if (key < coverage.from || key > coverage.through || (vehicleIndex !== undefined && vehicleIndex !== type)) continue;
    count += events;
    locations.set(point, (locations.get(point) ?? 0) + events);
  }
  const markers = [...locations].sort(([a, aCount], [b, bCount]) => bCount - aCount || a - b).map(([index, markerCount]): Marker => {
    const [x, y, street] = district.points[index];
    const point: BoundaryPoint = [x / 100_000, y / 100_000];
    const label = street ? `Near ${street}` : `Map point ${point[1].toFixed(5)}, ${point[0].toFixed(5)}`;
    return { point, count: markerCount, label };
  });
  return { kind: 'count', coverage, partial: coverage.from !== from || coverage.through !== through, count, markers };
}
