import { distanceMiles } from '../boundaries/geometry';
import type { BoundaryPoint } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { crashAssetPath, crashProvenance, crashRadius, crashYear, type CrashQuery } from './query';

type CrashRow = [id: string, day: number, lon: number, lat: number, reportedBorough: number, geographicBorough: number,
  onStreet: number, offStreet: number, crossStreet: number, cyclist: number, pedestrian: number, injured: number];
export type CrashSnapshot = {
  schema: number; dataset: string; year: number; coverage: string; streetNames: string[]; crashes: CrashRow[];
};
type Manifest = {
  schema: number; asset: string; count: number; sourceCount: number; geocodedCount: number; snapshotDate: string;
};
export type CrashRecord = { id: string; date: string; cyclist: number; pedestrian: number };
export type CrashPoint = {
  id: string; point: BoundaryPoint; label: string; distance: number; crashes: CrashRecord[];
};
export type CrashResult = {
  kind: 'traffic-crashes'; request: CrashQuery; points: CrashPoint[]; crashes: number; cyclists: number; pedestrians: number;
  snapshotDate: string; sourceCount: number; geocodedCount: number;
};

const snapshot = retryableSnapshot(async () => {
  const manifest: Manifest = await readSnapshotJSON(crashProvenance);
  if (manifest.schema !== 1 || !/^crashes-[a-f0-9]{16}\.json\.gz$/.test(manifest.asset)) throw new Error('Invalid crash manifest.');
  const data: CrashSnapshot = await readSnapshotJSON(crashAssetPath + manifest.asset);
  if (data.schema !== 1 || data.dataset !== 'h9gi-nx95' || data.year !== crashYear || data.coverage !== 'cyclist-or-pedestrian'
    || !Array.isArray(data.crashes) || !Array.isArray(data.streetNames) || data.crashes.length !== manifest.count) {
    throw new Error('Invalid crash snapshot.');
  }
  return { manifest, data };
});

export function nearbyTrafficCrashes(data: CrashSnapshot, request: CrashQuery) {
  const groups = new Map<string, CrashPoint>();
  const { location, filter } = request;
  let crashes = 0;
  let cyclists = 0;
  let pedestrians = 0;
  for (const [id, day, lon, lat, , , on, off, cross, cyclist, pedestrian] of data.crashes) {
    if (filter === 'cyclist' && !cyclist || filter === 'pedestrian' && !pedestrian) continue;
    const point: BoundaryPoint = [lon, lat];
    const distance = distanceMiles(location.point, point);
    if (distance > crashRadius) continue;
    const key = point.join(',');
    let group = groups.get(key);
    if (!group) {
      const intersection = [...new Set([on, cross].filter(Boolean).map(street => data.streetNames[street - 1]))].sort();
      const label = intersection.join(' & ') || data.streetNames[off - 1] || 'Reported map point';
      group = { id: key, point, label, distance, crashes: [] };
      groups.set(key, group);
    }
    const date = new Date(Date.UTC(crashYear, 0, 1 + day)).toISOString().slice(0, 10);
    group.crashes.push({ id, date, cyclist, pedestrian });
    crashes++;
    cyclists += cyclist;
    pedestrians += pedestrian;
  }
  const points = [...groups.values()].sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
  for (const group of points) group.crashes.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return { points, crashes, cyclists, pedestrians };
}

export async function searchTrafficCrashes(request: CrashQuery): Promise<CrashResult> {
  const { data, manifest } = await snapshot();
  return { kind: 'traffic-crashes', request, ...nearbyTrafficCrashes(data, request), snapshotDate: manifest.snapshotDate,
    sourceCount: manifest.sourceCount, geocodedCount: manifest.geocodedCount };
}
