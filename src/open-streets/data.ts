import { nextPermitDate } from '../after-hours/query';
import { distanceMiles } from '../boundaries/geometry';
import type { BoundaryPoint } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { openStreetsProvenance, type OpenStreetsQuery } from './query';

export const openStreetsRadius = 0.5;

type Hours = [start: number, end: number, event: 'Arrival' | 'Recess' | 'Dismissal' | null];
export type Corridor = {
  id: string; borough: string; street: string; fromStreet: string; toStreet: string; start: string; end: string;
  closure: 'full' | 'limited' | 'school'; school?: string; publicSchool?: string; hours: Hours[][] | null; lines: BoundaryPoint[][]; segments: string[];
};
type SchoolClosure = [start: string, end: string, reason: string];
type Manifest = {
  schema: number; asset: string; snapshotDate: string; firstDate: string; lastDate: string; listings: number; mapped: number;
  publicSchoolClosures: SchoolClosure[];
};
export type ScheduledWindow = { hours: Hours; previousDay: boolean };
export type OpenStreetsMatch = Corridor & { distance: number; point: BoundaryPoint; windows: ScheduledWindow[] };
export type OpenStreetsResult = {
  kind: 'open-streets'; request: OpenStreetsQuery; matches: OpenStreetsMatch[]; total: number;
  snapshotDate: string; firstDate: string; lastDate: string; unmapped: number; publicSchoolException?: string;
};

const snapshot = retryableSnapshot(async () => {
  const manifest: Manifest = await readSnapshotJSON(openStreetsProvenance);
  if (manifest.schema !== 2 || !Array.isArray(manifest.publicSchoolClosures) || !/^corridors-[a-f0-9]{12}\.json\.gz$/.test(manifest.asset)) throw new Error('Invalid Open Streets manifest.');
  const corridors: Corridor[] = await readSnapshotJSON(`${import.meta.env.BASE_URL}open-streets/${manifest.asset}`);
  if (!Array.isArray(corridors) || corridors.length !== manifest.listings) throw new Error('Invalid Open Streets snapshot.');
  return { manifest, corridors };
});

function nearestPoint(origin: BoundaryPoint, lines: BoundaryPoint[][]) {
  const scale = Math.cos(origin[1] * Math.PI / 180);
  let nearest: { distance: number; point: BoundaryPoint } | undefined;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const dx = (b[0] - a[0]) * scale;
      const dy = b[1] - a[1];
      const length = dx * dx + dy * dy;
      const fraction = length ? Math.max(0, Math.min(1,
        ((origin[0] - a[0]) * scale * dx + (origin[1] - a[1]) * dy) / length)) : 0;
      const point: BoundaryPoint = [a[0] + (b[0] - a[0]) * fraction, a[1] + dy * fraction];
      const distance = distanceMiles(origin, point);
      if (!nearest || distance < nearest.distance) nearest = { distance, point };
    }
  }
  return nearest;
}

export function windowsOn(corridor: Corridor, date: string): ScheduledWindow[] {
  if (!corridor.hours) return [];
  const yesterday = nextPermitDate(date, -1);
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const within = (day: string) => corridor.start <= day && day <= corridor.end;
  const carryover = within(yesterday) ? corridor.hours[(weekday + 6) % 7].filter(([, end]) => end > 1440) : [];
  const today = within(date) ? corridor.hours[weekday] : [];
  return [...carryover.map(hours => ({ hours, previousDay: true })), ...today.map(hours => ({ hours, previousDay: false }))];
}

export function schoolException(closures: SchoolClosure[], date: string) {
  return closures.find(([start, end]) => start <= date && date <= end)?.[2];
}

export function nearbyOpenStreets(corridors: Corridor[], request: OpenStreetsQuery, closures: SchoolClosure[] = []) {
  const publicSchoolException = schoolException(closures, request.date);
  const matches = corridors.flatMap(corridor => {
    if (corridor.publicSchool && publicSchoolException) return [];
    const windows = windowsOn(corridor, request.date);
    const hoursUnknown = !corridor.hours && corridor.start <= request.date && request.date <= corridor.end;
    if (!windows.length && !hoursUnknown) return [];
    const nearest = nearestPoint(request.location.point, corridor.lines);
    return nearest && nearest.distance <= openStreetsRadius ? [{ ...corridor, ...nearest, windows }] : [];
  });
  // Regular published hours appear before conditional school-day listings or unknown hours.
  const confidence = (match: OpenStreetsMatch) => !match.hours ? 2 : match.closure === 'school' ? 1 : 0;
  return matches.sort((a, b) => confidence(a) - confidence(b) || a.distance - b.distance || a.id.localeCompare(b.id));
}

export async function searchOpenStreets(request: OpenStreetsQuery): Promise<OpenStreetsResult> {
  const { corridors, manifest } = await snapshot();
  const nearby = nearbyOpenStreets(corridors, request, manifest.publicSchoolClosures);
  return { kind: 'open-streets', request, matches: nearby.slice(0, 10), total: nearby.length,
    snapshotDate: manifest.snapshotDate, firstDate: manifest.firstDate, lastDate: manifest.lastDate,
    unmapped: manifest.listings - manifest.mapped,
    publicSchoolException: schoolException(manifest.publicSchoolClosures, request.date) };
}

export function clock(minutes: number) {
  const hour = Math.floor(minutes % 1440 / 60);
  const minute = minutes % 60;
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${hour < 12 ? 'a.m.' : 'p.m.'}`;
}
