import { distanceMiles } from '../boundaries/geometry';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { restroomAssetPath, restroomProvenance, restroomRadius, type RestroomFilters, type RestroomQuery, type RestroomTime } from './query';

export type RestroomSite = {
  ids: string[]; facility_name: string; coordinates: [number, number]; borough: string;
  location_type: string; operator?: string; status: string; open?: string;
  accessibility?: string; hours_of_operation?: string; changing_stations?: string;
  restroom_type?: string; additional_notes?: string; website?: string;
};
type RestroomSnapshot = { schema: 1; dataset: 'i7jb-7jku'; sourceUpdatedAt: string; restrooms: RestroomSite[] };
type RestroomManifest = { schema: 1; asset: string; sha256: string; count: number; sourceUpdatedAt: string };
export type RestroomMatch = { site: RestroomSite; distance: number };
export type RestroomPoint = { id: string; coordinates: RestroomSite['coordinates']; matches: RestroomMatch[] };
export type RestroomResult = { kind: 'restrooms'; request: RestroomQuery; sourceDate: string; nearby: RestroomMatch[] };

const rowId = /^row-[a-z0-9]{4}[-_.~][a-z0-9]{4}[-_.~][a-z0-9]{4}$/;
const publishedRange = /^([1-9]|1[0-2])(?::([0-5]\d))?\s*([ap])\.?m\.?\s*[-–]\s*([1-9]|1[0-2])(?::([0-5]\d))?\s*([ap])\.?m\.?(\s+daily)?$/i;
const clock = (hour: string, minute: string | undefined, meridiem: string) =>
  (Number(hour) % 12 + (meridiem.toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(minute ?? 0);
const friendlyClock = (minute: number) => {
  const hour = Math.floor(minute / 60);
  const rest = minute % 60;
  return `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, '0')}` : ''} ${hour < 12 ? 'a.m.' : 'p.m.'}`;
};
const sourceHours = (site: RestroomSite) => site.hours_of_operation?.trim().replaceAll('\\n', '\n').replaceAll('\\t', ' ');

function timeRange(text: string) {
  const range = publishedRange.exec(text);
  const start = range && clock(range[1], range[2], range[3]);
  const end = range && clock(range[4], range[5], range[6]);
  return range && start !== null && end !== null && end > start ? { start, end, daily: Boolean(range[7]) } : undefined;
}

export function restroomHours(site: RestroomSite) {
  const hours = sourceHours(site);
  if (!hours) return 'Hours unknown';
  const range = timeRange(hours);
  if (!range) return hours;
  return `${friendlyClock(range.start)} to ${friendlyClock(range.end)}${range.daily || site.operator === 'Throne Labs' ? ' daily' : ''}`;
}

export function isScheduledOpen(site: RestroomSite, { weekday, minute }: RestroomTime) {
  if (site.status !== 'Operational' || site.open !== 'Year Round') return false;
  const hours = sourceHours(site);
  if (!hours) return false;
  if (/^(?:open )?24\/7$|^24 hours(?: daily)?$/i.test(hours)) return true;
  const daily = timeRange(hours);
  const dayLine = hours.split(/\r?\n/).filter(line => line.trim().toLowerCase().startsWith(weekday.toLowerCase()));
  const byDay = dayLine.length === 1 ? timeRange(dayLine[0].trim().slice(weekday.length).replace(/^\s*:?\s*/, '')) : undefined;
  // Use explicit daily or weekday schedules. NYC DOT publishes daily hours for the modular pilot.
  const range = daily && (daily.daily || site.operator === 'Throne Labs') ? daily : byDay;
  return Boolean(range && minute >= range.start && minute < range.end);
}

export const changingTable = (site: RestroomSite) => site.changing_stations?.trim().replace(/^"|"$/g, '');

export function restroomSiteSources(site: RestroomSite) {
  const sources = site.website && /^https:\/\//i.test(site.website) ? [{ label: 'Operator information', url: site.website }] : [];
  for (const id of site.ids.filter(id => rowId.test(id))) {
    const params = new URLSearchParams({ $where: `:id = '${id}'`, $select: '*, :id as row_id' });
    sources.push({ label: `NYC Open Data record${site.ids.length > 1 ? ` · ${id}` : ''}`,
      url: `https://data.cityofnewyork.us/resource/i7jb-7jku.json?${params}` });
  }
  return sources;
}

export function searchRestroomSnapshot(snapshot: RestroomSnapshot, request: RestroomQuery): RestroomResult {
  const nearby = snapshot.restrooms.map(site => ({ site, distance: distanceMiles(request.location.point, site.coordinates) }))
    .filter(({ distance }) => distance <= restroomRadius)
    .sort((a, b) => a.distance - b.distance || a.site.facility_name.localeCompare(b.site.facility_name));
  return { kind: 'restrooms', request, sourceDate: snapshot.sourceUpdatedAt.slice(0, 10), nearby };
}

export function matchingRestrooms(nearby: RestroomMatch[], filters: RestroomFilters, time?: RestroomTime) {
  return nearby.filter(({ site }) => site.status === 'Operational'
    && (!filters.wheelchair || site.accessibility === 'Fully Accessible')
    && (!filters.changing || /^yes(?:,|$)/i.test(changingTable(site) ?? ''))
    && (!time || isScheduledOpen(site, time)));
}

export function restroomMapPoints(matches: RestroomMatch[]) {
  const points = new Map<string, RestroomPoint>();
  for (const match of matches) {
    const coordinates = match.site.coordinates;
    const id = coordinates.join(',');
    const point = points.get(id);
    if (point) point.matches.push(match);
    else points.set(id, { id, coordinates, matches: [match] });
  }
  return [...points.values()];
}

const load = retryableSnapshot(async (): Promise<RestroomSnapshot> => {
  const manifest: RestroomManifest = await readSnapshotJSON(restroomProvenance);
  if (manifest.schema !== 1 || !/^[a-f0-9]{64}$/.test(manifest.sha256)
    || manifest.asset !== `restrooms-${manifest.sha256.slice(0, 16)}.json.gz` || !Number.isInteger(manifest.count) || manifest.count < 1) {
    throw new Error('Invalid public restroom manifest.');
  }
  const snapshot: RestroomSnapshot = await readSnapshotJSON(restroomAssetPath + manifest.asset);
  if (snapshot.schema !== 1 || snapshot.dataset !== 'i7jb-7jku' || snapshot.sourceUpdatedAt !== manifest.sourceUpdatedAt
    || !Number.isFinite(Date.parse(snapshot.sourceUpdatedAt)) || !Array.isArray(snapshot.restrooms) || snapshot.restrooms.length !== manifest.count) {
    throw new Error('Invalid public restroom snapshot.');
  }
  return snapshot;
});

export async function searchRestrooms(request: RestroomQuery) {
  return searchRestroomSnapshot(await load(), request);
}
