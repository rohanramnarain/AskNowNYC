import { containsPoint, nearBoundary } from '../boundaries/geometry';
import type { BoundaryRegion } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import type { BroadbandRequest } from './broadband-query';

type Snapshot = {
  year: number;
  citywide: number;
  areas: Record<string, { name: string; rate: number }>;
  geometryAsset: string;
};

const loadStats = retryableSnapshot(async (): Promise<Snapshot> => (await import('./broadband-2024.json')).default);
const loadGeometry = retryableSnapshot(async (): Promise<Record<string, BoundaryRegion['polygons']>> => {
  const { geometryAsset } = await loadStats();
  if (!/^areas-[0-9a-f]{16}\.json\.gz$/.test(geometryAsset)) throw new Error('Invalid PUMA geometry asset');
  const data = await readSnapshotJSON(`${import.meta.env.BASE_URL}broadband/${geometryAsset}`);
  if (data?.schema !== 1 || Object.keys(data.areas ?? {}).length !== 55) throw new Error('Invalid PUMA geometry');
  return data.areas;
});

export type BroadbandResult =
  | { kind: 'broadband'; year: number; citywide: number; replay: string;
      area?: { region: BoundaryRegion; rate: number; difference: number } }
  | { kind: 'broadband-unavailable'; message: string };

const boroughByPrefix: Record<string, string> = { 41: 'manhattan', 42: 'bronx', 43: 'brooklyn', 44: 'queens', 45: 'staten island' };
const normalizeName = (name: string) => name.toLowerCase().replace(/['’]/g, '').replace(/&/g, ' and ')
  .replace(/[^a-z\d]+/g, ' ').trim();

function identifyArea(snapshot: Snapshot, input: string) {
  const name = normalizeName(input);
  const qualifier = /\s+(manhattan|(?:the )?bronx|brooklyn|queens|staten island)$/.exec(name);
  const withoutBorough = qualifier ? name.slice(0, qualifier.index) : name;
  return Object.entries(snapshot.areas).filter(([code, area]) => {
    const title = normalizeName(area.name);
    const names = area.name.split(/\s*&\s*|,\s*/).map(normalizeName);
    if (name === title || names.includes(name)) return true;
    if (qualifier && boroughByPrefix[code.slice(0, 2)] !== qualifier[1].replace(/^the /, '')) return false;
    return title === withoutBorough || names.includes(withoutBorough);
  }).map(([code]) => code);
}

export async function lookupBroadband(request: BroadbandRequest): Promise<BroadbandResult> {
  if (request.scope === 'unavailable') return { kind: 'broadband-unavailable', message: request.message };
  const snapshot = await loadStats();
  const { citywide, year } = snapshot;
  if (request.year !== undefined && request.year !== year) {
    return { kind: 'broadband-unavailable', message: `The local broadband snapshot covers ${year}. Explore EquityNYC for other reporting years.` };
  }
  if (request.scope === 'citywide') {
    return { kind: 'broadband', citywide, year, replay: `What was NYC citywide broadband access in ${year}?` };
  }
  const named = request.scope === 'named' ? identifyArea(snapshot, request.name) : undefined;
  if (named && named.length !== 1) {
    return { kind: 'broadband-unavailable', message: 'I couldn’t match one published survey area. Enter a NYC street address or the full area name.' };
  }
  const geometry = await loadGeometry();
  const regionFor = (id: string): BoundaryRegion => ({ id, name: snapshot.areas[id].name, polygons: geometry[id] });
  const regions = request.scope === 'address'
    ? Object.keys(snapshot.areas).filter(id => geometry[id]).map(regionFor)
      .filter(region => containsPoint(region, request.point) && !nearBoundary(region, request.point, 2))
    : named?.filter(id => geometry[id]).map(regionFor) ?? [];
  const [region] = regions;
  if (!region || regions.length !== 1) {
    return { kind: 'broadband-unavailable', message: 'I couldn’t verify a single broadband survey area for that location. Try a nearby street address or the full survey area name.' };
  }
  const { rate } = snapshot.areas[region.id];
  return { kind: 'broadband', citywide, year, area: { region, rate, difference: Math.round((rate - citywide) * 10) / 10 },
    replay: `What was household broadband access in ${region.name} in ${year}?` };
}
