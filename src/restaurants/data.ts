import { distanceMiles } from '../boundaries/geometry';
import type { BoundaryPoint } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { restaurantProvenance, type RestaurantQuery } from './query';

type Grade = 'A' | 'B' | 'C';
type GradeCode = Grade | 'N' | 'P' | 'Z';
type Inspection = [date: string, type: string, action: string, score: number | null, grade: GradeCode | '', issued: string];
type Letter = [grade: Grade, issued: string, inspected: string];
type Notice = [date: string, action: 'closed' | 'reopened'];

type Establishment = {
  i: string; n: string; b: string; a: string; z: string; c: string; p: BoundaryPoint | null;
  g: GradeCode[]; l: Letter[]; r: Inspection[]; o: Notice[]; d: string;
};
export type RestaurantSnapshot = { schema: 1; dataset: '43nn-pn8j'; recordDate: string; establishments: Establishment[] };
export type RestaurantMatch = {
  id: string; name: string; address: string; borough: string; cuisine: string; point: BoundaryPoint | null; distance?: number;
  status: Grade | 'pending' | 'closed' | 'ungraded' | 'unknown'; gradeDate?: string; previousLetter?: Letter;
  latestInspections: Inspection[]; notices: Notice[];
};
export type RestaurantResult = {
  kind: 'restaurants'; request: RestaurantQuery; matches: RestaurantMatch[]; total: number; snapshotDate: string;
};

export const restaurantRadius = .5;
const resultLimit = 5;
const letters = new Set<GradeCode>(['A', 'B', 'C']);
const titles = (value: string) => value === value.toUpperCase()
  ? value.toLowerCase().replace(/\b[a-z][a-z]*/g, word => word[0].toUpperCase() + word.slice(1)).replace(/’S\b|'S\b/g, '’s') : value;
const normalize = (value: string) => value.normalize('NFKD').toLowerCase().replace(/\p{M}|['’]/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();

function matchRank(name: string, term: string, tokens: string[]) {
  if (name === term) return 3;
  if (name.startsWith(`${term} `)) return 2;
  return tokens.every(token => ` ${name} `.includes(` ${token} `)) ? 1 : 0;
}

function statusOf(row: Establishment): RestaurantMatch['status'] {
  if (row.o.some(([, action]) => action === 'closed')) return 'closed';
  if (row.g.length > 1) return 'unknown';
  const [grade] = row.g;
  if (grade === 'P' || grade === 'Z') return 'pending';
  if (letters.has(grade)) return grade as Grade;
  return grade === 'N' || !row.r.length ? 'ungraded' : 'unknown';
}

export function lookupRestaurants(snapshot: RestaurantSnapshot, request: RestaurantQuery): RestaurantResult {
  const term = request.name && normalize(request.name);
  const tokens = term ? term.split(' ') : [];
  const candidates = snapshot.establishments.flatMap(row => {
    if (request.name && !term) return [];
    if (request.borough && row.b.toLowerCase() !== request.borough.toLowerCase()) return [];
    const rank = term ? matchRank(normalize(row.n), term, tokens) : 1;
    if (!rank) return [];
    const distance = request.location && row.p ? distanceMiles(request.location.point, row.p) : undefined;
    if (request.location && (distance === undefined || distance > restaurantRadius)) return [];
    const status = statusOf(row);
    if (request.grade !== 'all' && status !== request.grade) return [];
    return [{ row, status, rank, distance }];
  });
  const preferred = candidates.some(candidate => candidate.rank === 3) ? candidates.filter(candidate => candidate.rank === 3) : candidates;
  preferred.sort((a, b) => b.rank - a.rank || (a.distance ?? 0) - (b.distance ?? 0) || a.row.i.localeCompare(b.row.i));
  const matches = preferred.slice(0, resultLimit).map(({ row, status, distance }): RestaurantMatch => ({
    id: row.i, name: titles(row.n) || `Permit ${row.i}`, address: titles(row.a), borough: row.b === '0' ? '' : row.b, cuisine: row.c,
    point: row.p, distance, status, gradeDate: row.d || undefined, previousLetter: row.l.length === 1 ? row.l[0] : undefined,
    latestInspections: row.r, notices: row.o,
  }));
  return { kind: 'restaurants', request, matches, total: preferred.length, snapshotDate: snapshot.recordDate };
}

const load = retryableSnapshot(async (): Promise<RestaurantSnapshot> => {
  const manifest = await readSnapshotJSON(restaurantProvenance);
  if (manifest.schema !== 1 || !/^[a-f0-9]{16}$/.test(manifest.version) || manifest.file !== `grades-${manifest.version}.json.gz`
    || !Number.isInteger(manifest.count) || manifest.count < 1) throw new Error('Invalid restaurant snapshot manifest.');
  const snapshot = await readSnapshotJSON(`${import.meta.env.BASE_URL}restaurants/${manifest.file}`);
  if (snapshot.schema !== 1 || snapshot.dataset !== '43nn-pn8j' || snapshot.recordDate !== manifest.recordDate
    || !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.recordDate) || !Array.isArray(snapshot.establishments)
    || snapshot.establishments.length !== manifest.count) throw new Error('Invalid restaurant snapshot.');
  return snapshot;
});

export async function searchRestaurantSnapshot(request: RestaurantQuery) {
  return lookupRestaurants(await load(), request);
}
