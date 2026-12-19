import { streetTokens } from '../addresses/index';
import { distanceMiles } from '../boundaries/geometry';
import type { BoundaryPoint } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { seatingAssets, seatingProvenance, seatingRadius, type SeatingQuery } from './query';

type SeatRow = [id: string, borough: number, nearestAddress: string | null, street: string | null,
  from: string | null, to: string | null, lon: number, lat: number, subtypeIndex: number,
  installationDate: string | null, installed: 0 | 1];
export type SeatingSnapshot = { schema: 1; sourceDate: string; mapChecked: string; types: (string | null)[]; seats: SeatRow[] };
type SeatingManifest = { schema: 1; asset: string; sha256: string; count: number; sourceDate: string; mapChecked: string };
export type SeatingMatch = {
  id: string; label: string; crossStreets?: string; point: BoundaryPoint; distance: number;
  subtype: string | null; installed: boolean;
};
type SeatingPoint = { id: string; point: BoundaryPoint; seats: SeatingMatch[] };
export type SeatingResult = { kind: 'public-seating'; request: SeatingQuery; sourceDate: string; mapChecked: string; nearby: SeatingMatch[] };

const seatLabels: Record<string, string | undefined> = {
  'BACKED 1.0': 'Backed bench', 'BACKED 2.0': 'Backed bench',
  'BACKLESS 1.0': 'Backless bench', 'BACKLESS 2.0': 'Backless bench',
  'LEANING BAR': 'Leaning bar', 'WORLDS FAIR': 'World’s Fair seat', 'UNKNOWN BENCH': 'Bench type unknown',
};

export const seatingType = (subtype: string | null) => subtype ? seatLabels[subtype] ?? 'Seat type unknown' : 'Seat type unknown';
export const seatingStatus = (installed: boolean) => installed ? 'Installed in DOT inventory' : 'Installation unverified';
export const seatingRecord = (id: string) => 'https://data.cityofnewyork.us/resource/esmy-s8q5.json?' + new URLSearchParams({ siteid: id });

function siteLabel(nearestAddress: string | null, street: string | null) {
  if (nearestAddress && street
    && streetTokens(nearestAddress.replace(/^\d[\d\p{L}-]*\s+/u, '')).join(' ') === streetTokens(street).join(' ')) return nearestAddress;
  return street ?? nearestAddress ?? 'Location with no listed street name';
}

export function searchSeatingSnapshot(snapshot: SeatingSnapshot, request: SeatingQuery): SeatingResult {
  const nearby = snapshot.seats.flatMap(([id, , address, street, from, to, lon, lat, subtypeIndex, , installed]) => {
    const point: BoundaryPoint = [lon, lat];
    const distance = distanceMiles(request.location.point, point);
    if (distance > seatingRadius) return [];
    return [{ id, label: siteLabel(address, street),
      crossStreets: from && to ? from === to ? `At ${from}` : `Between ${from} and ${to}` : undefined,
      point, distance, subtype: snapshot.types[subtypeIndex], installed: installed === 1 }];
  }).sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
  return { kind: 'public-seating', request, sourceDate: snapshot.sourceDate, mapChecked: snapshot.mapChecked, nearby };
}

export function matchingSeats(result: SeatingResult, backed: boolean) {
  return backed ? result.nearby.filter(({ subtype }) => subtype === 'BACKED 1.0' || subtype === 'BACKED 2.0') : result.nearby;
}

export function seatingPoints(matches: SeatingMatch[]) {
  const points = new Map<string, SeatingPoint>();
  for (const seat of matches) {
    const id = seat.point.join(',');
    const group = points.get(id);
    if (group) group.seats.push(seat);
    else points.set(id, { id, point: seat.point, seats: [seat] });
  }
  return [...points.values()];
}

const load = retryableSnapshot(async (): Promise<SeatingSnapshot> => {
  const manifest: SeatingManifest = await readSnapshotJSON(seatingProvenance);
  if (manifest.schema !== 1 || !/^[a-f0-9]{64}$/.test(manifest.sha256)
      || manifest.asset !== `seats-${manifest.sha256.slice(0, 16)}.json.gz`) {
    throw new Error('Invalid public seating manifest.');
  }
  const snapshot: SeatingSnapshot = await readSnapshotJSON(seatingAssets + manifest.asset);
  if (snapshot.schema !== 1 || snapshot.sourceDate !== manifest.sourceDate || snapshot.mapChecked !== manifest.mapChecked
      || !Array.isArray(snapshot.types) || !Array.isArray(snapshot.seats) || snapshot.seats.length !== manifest.count) {
    throw new Error('Invalid public seating snapshot.');
  }
  return snapshot;
});

export async function searchPublicSeating(request: SeatingQuery) {
  return searchSeatingSnapshot(await load(), request);
}
