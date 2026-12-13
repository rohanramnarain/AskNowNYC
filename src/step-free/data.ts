import { distanceMiles } from '../boundaries/geometry';
import type { BoundaryPoint } from '../boundaries/types';
import { stationProvenance, type CardinalDirection, type StationQuery, type StationSystem } from './query';

type Station = {
  id: number; complexId: number; stopId: string; name: string; borough: string; system: StationSystem;
  point: BoundaryPoint; routes: string[]; ada: 0 | 1 | 2; northbound: boolean; southbound: boolean;
  northLabel: string | null; southLabel: string | null; notes?: string;
};
type Snapshot = { schema: 1; dataset: '39hk-dx4f'; sourceUpdatedAt: string; stations: Station[] };
type Manifest = { schema: 1; version: string; file: string; count: number; sourceUpdatedAt: string };
type Departure = { direction: CardinalDirection; label: string };
export type StationService = {
  routes: string[]; departures: Departure[]; notes?: string;
};
export type StationMatch = {
  id: number; name: string; point: BoundaryPoint; distance: number; borough: string; services: StationService[];
};
export type StepFreeResult = {
  kind: 'stations'; request: StationQuery; matches: StationMatch[]; updatedAt: string; needsDirection: boolean;
};

export const stationRadius = 1;
const resultLimit = 5;
const boroughs: Record<string, string> = { M: 'Manhattan', Bx: 'Bronx', Bk: 'Brooklyn', Q: 'Queens', SI: 'Staten Island' };

function departures(station: Station): Departure[] {
  const directions: Departure[] = [];
  if (station.northbound && station.northLabel && station.northLabel !== 'Last Stop') {
    directions.push({ direction: 'northbound', label: station.northLabel === 'Ferry' && station.system === 'sir' ? 'St. George' : station.northLabel });
  }
  if (station.southbound && station.southLabel && station.southLabel !== 'Last Stop') {
    const label = station.southLabel === 'Outbound' && station.borough === 'Bk' && station.northLabel === 'Manhattan'
      ? 'Brooklyn' : station.southLabel;
    directions.push({ direction: 'southbound', label });
  }
  return directions;
}

function matchesDirection(direction: string, departure: Departure, system: StationSystem) {
  if (departure.direction === direction) return true;
  const label = departure.label.toLowerCase().replace('.', '').replace(/^the /, '');
  return label === direction || label.split(' & ').some(part => part.replace(/^the /, '') === direction)
    || (system === 'sir' && ((label === 'st george' && direction === 'ferry') || (label === 'south shore' && direction === 'tottenville')));
}

function accessibleRoutes(station: Station) {
  if (!station.notes?.toLowerCase().includes('local only')) return station.routes;
  // At Lexington Avenue's 86 St, only the uptown local 6 platform has step-free access.
  return station.stopId === '626' ? station.routes.filter(route => route === '6') : [];
}

function serviceFor(station: Station, request: StationQuery): StationService | undefined {
  const { direction, routes: requested, system } = request;
  if ((station.ada !== 1 && station.ada !== 2) || (system && system !== station.system)) return;
  const routes = accessibleRoutes(station);
  if (!routes.length || (requested.length && !routes.some(route => requested.includes(route)))) return;
  const available = departures(station);
  if (!available.length || (direction === 'both directions' && available.length !== 2)) return;
  if (direction && direction !== 'both directions' && !available.some(departure => matchesDirection(direction, departure, station.system))) return;
  return { routes, departures: available, notes: station.notes };
}

export function lookupStepFree(snapshot: Snapshot, request: StationQuery): StepFreeResult {
  const candidates = snapshot.stations.flatMap(station => {
    const service = serviceFor(station, request);
    if (!service) return [];
    const distance = distanceMiles(request.location.point, station.point);
    return distance <= stationRadius ? [{ station, service, distance }] : [];
  }).sort((left, right) => left.distance - right.distance || left.station.stopId.localeCompare(right.station.stopId));
  const groups = new Map<number, StationMatch>();
  for (const { station, service, distance } of candidates) {
    const group = groups.get(station.complexId);
    if (group) group.services.push(service);
    else groups.set(station.complexId, { id: station.complexId, name: station.name === 'St George' ? 'St. George' : station.name,
      borough: boroughs[station.borough], point: station.point, distance, services: [service] });
  }
  const matches = [...groups.values()].slice(0, resultLimit);
  const first = candidates[0];
  const needsDirection = Boolean(!request.direction && request.routes.length && first?.station.ada === 2
    && first.service.departures.length === 1);
  return { kind: 'stations', request, matches, updatedAt: snapshot.sourceUpdatedAt, needsDirection };
}

async function read(url: string) {
  const response = await fetch(url, { redirect: 'error' });
  if (!response.ok) throw new Error('MTA station snapshot download failed.');
  return response;
}

async function load(): Promise<Snapshot> {
  const manifest: Manifest = await (await read(stationProvenance)).json();
  if (manifest.schema !== 1 || !/^[a-f0-9]{16}$/.test(manifest.version)
    || manifest.file !== `stations-${manifest.version}.json.gz` || !Number.isInteger(manifest.count) || manifest.count < 1) {
    throw new Error('Invalid MTA station manifest.');
  }
  const bytes = await (await read(`${import.meta.env.BASE_URL}step-free/${manifest.file}`)).arrayBuffer();
  const signature = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  const snapshot: Snapshot = signature[0] === 31 && signature[1] === 139
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
    : JSON.parse(new TextDecoder().decode(bytes));
  if (snapshot.schema !== 1 || snapshot.dataset !== '39hk-dx4f'
    || snapshot.sourceUpdatedAt !== manifest.sourceUpdatedAt || !Number.isFinite(Date.parse(snapshot.sourceUpdatedAt))
    || !Array.isArray(snapshot.stations) || snapshot.stations.length !== manifest.count) {
    throw new Error('Invalid MTA station snapshot.');
  }
  return snapshot;
}

let snapshot: ReturnType<typeof load> | undefined;
export async function searchStepFree(request: StationQuery) {
  snapshot ??= load().catch(error => { snapshot = undefined; throw error; });
  return lookupStepFree(await snapshot, request);
}
