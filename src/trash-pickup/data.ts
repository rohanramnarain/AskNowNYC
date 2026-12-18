import { resolveIndexedAddresses } from '../addresses/client';
import type { AddressMatch } from '../addresses/types';
import type { BoundaryPoint, BoundaryRegion } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { pickupAssets, pickupProvenance, type PickupQuery } from './query';

type Route = [code: string, trash: string | null, recycling: string | null];
type Holiday = { date: string; published: string; setOut: string; collectionStarts: string; source: string };
type Schedule = { schema: 1; sourceDate: string; routes: Route[]; holidays: Holiday[] };
type AddressRoutes = { schema: 1; addressAsset: string; groups: number[][] };
type Geometry = { schema: 1; scale: number; areas: number[][][][] };
type Manifest = { schema: 1 } & Record<'schedule' | 'addresses' | 'geometry', { asset: string }>;

const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekdays = new Map(weekdayNames.map(day => [day.slice(0, 3), day]));

function expand(schedule: string | null) {
  if (!schedule) return null;
  const days = schedule.split(', ').map(day => weekdays.get(day));
  return days.every(day => day !== undefined) ? days : null;
}

export function addressRouteIndex(routes: AddressRoutes, row: AddressMatch['indexRow']) {
  if (!row || routes.addressAsset !== row.asset) return 0;
  return routes.groups[row.group]?.[row.row] ?? 0;
}

export function collectionOn(date: string, days: string[] | null) {
  if (!days) return null;
  return days.includes(weekdayNames[new Date(`${date}T00:00:00Z`).getUTCDay()]);
}

export function summarizePickup(schedule: Schedule, routeIndex: number, request: PickupQuery) {
  const route = schedule.routes[routeIndex - 1];
  const trash = expand(route?.[1] ?? null);
  const recycling = expand(route?.[2] ?? null);
  const holiday = schedule.holidays.find(item => item.date === request.date);
  const movedStreams = holiday ? [
    collectionOn(holiday.date, trash) === true ? 'trash' : undefined,
    collectionOn(holiday.date, recycling) === true ? 'recycling' : undefined,
  ].filter(stream => stream !== undefined) : [];
  return {
    kind: 'trash-pickup', request, sourceDate: schedule.sourceDate,
    route: route ? { index: routeIndex, code: route[0], trash, recycling } : undefined,
    holiday, movedStreams,
  } as const;
}

export type PickupResult = ReturnType<typeof summarizePickup>;

const manifest = retryableSnapshot(async (): Promise<Manifest> => {
  const value = await readSnapshotJSON(pickupProvenance);
  if (value.schema !== 1) throw new Error('Unsupported DSNY manifest.');
  return value;
});

async function load<T extends { schema: 1 }>(kind: keyof Omit<Manifest, 'schema'>, prefix: string): Promise<T> {
  const asset = (await manifest())[kind].asset;
  if (!asset.startsWith(prefix + '-') || !/^[a-z]+-[a-f0-9]{16}\.json\.gz$/.test(asset)) throw new Error('Invalid DSNY asset.');
  const data = await readSnapshotJSON(pickupAssets + asset);
  if (data.schema !== 1) throw new Error('Unsupported DSNY snapshot.');
  return data;
}

const schedules = retryableSnapshot(() => load<Schedule>('schedule', 'schedules'));
const addressRoutes = retryableSnapshot(() => load<AddressRoutes>('addresses', 'routes'));
const geometry = retryableSnapshot(() => load<Geometry>('geometry', 'areas'));

export async function searchPickup(query: PickupQuery) {
  const location = query.location;
  if (!location) return summarizePickup(await schedules(), 0, query);
  const [schedule, routes, places] = await Promise.all([schedules(), addressRoutes(), resolveIndexedAddresses(location.label)]);
  const sameAddress = places.filter(place => place.label === location.label);
  const exact = sameAddress.some(place =>
    place.point[0] === location.point[0] && place.point[1] === location.point[1]);
  // The autocomplete normally groups nearby copies of an address. If its underlying
  // points disagree about the route, leave the address unverified.
  const matches = new Set(sameAddress.map(place => addressRouteIndex(routes, place.indexRow)));
  return summarizePickup(schedule, exact && places.length < 6 && matches.size === 1 ? [...matches][0] : 0, query);
}

export function decodePickupArea(data: Geometry, route: NonNullable<PickupResult['route']>): BoundaryRegion | undefined {
  const packed = data.areas[route.index - 1];
  if (!packed) return;
  const polygons = packed.map(polygon => polygon.map(ring => {
    let lon = 0;
    let lat = 0;
    const points: BoundaryPoint[] = [];
    for (let index = 0; index < ring.length; index += 2) {
      lon += ring[index];
      lat += ring[index + 1];
      points.push([lon / data.scale, lat / data.scale]);
    }
    return points;
  }));
  return { id: route.code, name: `DSNY collection route ${route.code}`, polygons };
}

export async function loadPickupArea(route: NonNullable<PickupResult['route']>) {
  const area = decodePickupArea(await geometry(), route);
  if (!area) throw new Error('DSNY collection area is missing.');
  return area;
}
