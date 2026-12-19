import { distanceMiles } from '../boundaries/geometry';
import type { BoundaryPoint } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { parkingAddressKey, parkingAssets, parkingProvenance, type CurbSide, type ParkingQuery } from './query';

type Calendar = { schema: 1; coverage: [string, string]; holidays: [date: string, name: string, major: boolean][] };
type SignRef = [design: number, orders: string[]];
type Block = [from: string, to: string, roadbed: string, fromSuffix: string, toSuffix: string, curbs: Partial<Record<CurbSide, SignRef[]>>];
type Street = [shapes: [points: number[], block: number | null][], blocks: Block[]];
type Signs = { schema: 1; scale: number; designs: [code: string, text: string][]; streets: Record<string, Record<string, Street>> };
type Manifest = { schema: 1; snapshotDate: string; calendar: { asset: string }; blocks: { asset: string } };
type CalendarResult = { kind: 'parking-calendar'; date: string; snapshotDate: string; coverage: Calendar['coverage'];
  status: 'holiday' | 'sunday' | 'unlisted' | 'outside'; holidays: string[] };
type Sign = { code: string; text: string; orders: string[] };
export type CurbResult = { side: CurbSide; signs: Sign[]; line?: BoundaryPoint[] };
type BlockResult = { kind: 'parking-block'; snapshotDate: string; request: Exclude<ParkingQuery, { kind: 'calendar' }>;
  street?: string; borough?: string; endpoints?: [string, string]; line?: BoundaryPoint[]; curbs: CurbResult[];
  reason?: 'address' | 'block' | 'near-boundary' };
export type ParkingResult = CalendarResult | BlockResult;

const manifest = retryableSnapshot(async (): Promise<Manifest> => {
  const data = await readSnapshotJSON(parkingProvenance);
  if (data.schema !== 1) throw new Error('Unsupported parking provenance.');
  return data;
});

async function load<T extends { schema: 1 }>(part: 'calendar' | 'blocks'): Promise<T> {
  const { asset } = (await manifest())[part];
  if (!new RegExp(`^${part}-[a-f0-9]{16}\\.json\\.gz$`).test(asset)) throw new Error('Invalid parking snapshot filename.');
  const data = await readSnapshotJSON(parkingAssets + asset);
  if (data.schema !== 1) throw new Error('Unsupported parking snapshot.');
  return data;
}

const calendar = retryableSnapshot(() => load<Calendar>('calendar'));
const blocks = retryableSnapshot(() => load<Signs>('blocks'));

export function parkingDay(calendar: Calendar, date: string, snapshotDate: string): CalendarResult {
  const holidays = calendar.holidays.filter(([day]) => day === date).map(([, name]) => name);
  const status = date < calendar.coverage[0] || date > calendar.coverage[1] ? 'outside' : holidays.length ? 'holiday'
    : new Date(`${date}T00:00:00Z`).getUTCDay() === 0 ? 'sunday' : 'unlisted';
  return { kind: 'parking-calendar', date, snapshotDate, coverage: calendar.coverage, status, holidays };
}

function linePoints(packed: number[], scale: number) {
  const points: BoundaryPoint[] = [];
  for (let i = 0; i < packed.length; i += 2) points.push([packed[i] / scale, packed[i + 1] / scale]);
  return points;
}

function nearest(origin: BoundaryPoint, line: BoundaryPoint[]) {
  const lonScale = Math.cos(origin[1] * Math.PI / 180);
  let distance = Infinity;
  let endpoint = false;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const x = (b[0] - a[0]) * lonScale;
    const y = b[1] - a[1];
    const length = x ** 2 + y ** 2;
    if (!length) continue;
    const t = Math.max(0, Math.min(1, ((origin[0] - a[0]) * lonScale * x + (origin[1] - a[1]) * y) / length));
    const projected: BoundaryPoint = [a[0] + (b[0] - a[0]) * t, a[1] + y * t];
    const away = distanceMiles(origin, projected);
    if (away >= distance) continue;
    distance = away;
    endpoint = distanceMiles(projected, line[0]) < .004 || distanceMiles(projected, line.at(-1)!) < .004;
  }
  return { distance, endpoint };
}

// An approximate lateral offset illustrates the named side of a verified block.
// For a direction that cannot be inferred from the line, leave the curb unmarked.
function curbLine(line: BoundaryPoint[], side: CurbSide): BoundaryPoint[] | undefined {
  const [start, end] = [line[0], line.at(-1)!];
  const scale = Math.cos(start[1] * Math.PI / 180);
  const [dx, dy] = [(end[0] - start[0]) * scale, end[1] - start[1]];
  const length = Math.hypot(dx, dy);
  if (!length) return;
  const [east, north] = [-dy / length, dx / length];
  const dot = { N: north, S: -north, E: east, W: -east }[side];
  if (Math.abs(dot) < .5) return;
  const offset = Math.sign(dot) * .000039;
  return line.map(([lon, lat]) => [lon + east * offset / scale, lat + north * offset]);
}

export function parkingBlock(data: Signs, request: BlockResult['request'], snapshotDate: string): BlockResult {
  const empty: BlockResult = { kind: 'parking-block', request, snapshotDate, curbs: [] };
  const key = request.kind === 'block' ? request.block : parkingAddressKey(request.location.label);
  if (!key) return { ...empty, reason: 'address' };
  const street = data.streets[key.borough]?.[key.street];
  if (!street) return { ...empty, reason: 'block' };
  const [shapes, entries] = street;
  let index: number | null;
  let line: BoundaryPoint[] | undefined;

  if (request.kind === 'address') {
    const nearby = shapes.map(([packed, block]) => {
      const points = linePoints(packed, data.scale);
      return { points, block, ...nearest(request.location.point, points) };
    }).sort((a, b) => a.distance - b.distance);
    const [first, second] = nearby;
    if (!first || first.distance > .022) return { ...empty, reason: 'block' };
    if (first.endpoint || second && second.distance - first.distance < .003) return { ...empty, reason: 'near-boundary' };
    index = first.block;
    line = first.points;
  } else {
    const [a, b] = [...request.block.ends].sort();
    const matches = entries.flatMap(([from, to], i) => from === a && to === b ? [i] : []);
    if (matches.length !== 1) return { ...empty, reason: matches.length ? 'near-boundary' : 'block' };
    [index] = matches;
    const geometry = shapes.filter(([, block]) => block === index);
    if (geometry.length === 1) line = linePoints(geometry[0][0], data.scale);
  }
  const block = index === null ? undefined : entries[index];
  if (!block) return { ...empty, reason: 'block' };
  const [from, to, roadbed, fromSuffix, toSuffix, evidence] = block;
  const curbs: CurbResult[] = (['N', 'S', 'E', 'W'] as const).flatMap(side => {
    const refs = evidence[side];
    if (!refs) return [];
    const signs = refs.map(([id, orders]) => ({ code: data.designs[id][0], text: data.designs[id][1], orders }));
    return [{ side, signs, line: line && curbLine(line, side) }];
  });
  return { ...empty, borough: key.borough, street: [key.street, roadbed].filter(Boolean).join(' '),
    endpoints: [[from, fromSuffix].filter(Boolean).join(' '), [to, toSuffix].filter(Boolean).join(' ')], line, curbs };
}

export async function searchParkingSnapshot(query: ParkingQuery): Promise<ParkingResult> {
  const { snapshotDate } = await manifest();
  return query.kind === 'calendar' ? parkingDay(await calendar(), query.date, snapshotDate) : parkingBlock(await blocks(), query, snapshotDate);
}
