import { distanceMiles } from '../boundaries/geometry';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import operatorUpdates from './operator-updates.json';
import { computerAssetPath, computerProvenance, computerRadius, weekdays, type ComputerDay, type ComputerQuery } from './query';

type SiteStatus = 'Currently open' | 'Temporarily closed';
type SurveyFlag = 'Y' | 'N' | 'Partially' | null;
type SiteRow = [id: string, name: string, operator: string, point: [number, number], borough: string,
  reportedBorough: string | null, status: SiteStatus, address: string, phone: string | null,
  audience: string | null, hours: (string | null)[], wheelchair: SurveyFlag, wheelchairNotes: string | null,
  assistiveTechnology: SurveyFlag, accessRequirements: SurveyFlag, accessNotes: string | null,
  workstations: string | null, operatorUrl: string | null];
type ComputerSnapshot = { schema: 1; dataset: 'sejx-2gn3'; surveyYear: number; sourceUpdated: string; sites: SiteRow[] };
type ComputerManifest = { schema: 1; asset: string; sha256: string; count: number; sourceUpdated: string; surveyYear: number };

function readSite([id, name, operator, point, borough, , status, address, phone, audience, hours, wheelchair, wheelchairNotes,
  assistiveTechnology, accessRequirements, accessNotes, workstations, operatorUrl]: SiteRow, sourceDate: string) {
  const verified = operatorReopening(id, status, sourceDate);
  const publishedHours = verified?.sunday ? [...hours.slice(0, 6), verified.sunday] : hours;
  return { id, name, operator, point, borough, status, address, phone, audience, hours: publishedHours,
    wheelchair: verified?.wheelchair ?? wheelchair, wheelchairNotes,
    assistiveTechnology, accessRequirements, accessNotes, workstations, operatorUrl };
}
export type ComputerSite = ReturnType<typeof readSite>;
export type ComputerMatch = { site: ComputerSite; distance: number };
export type ComputerPoint = { id: string; point: ComputerSite['point']; matches: ComputerMatch[] };
export type ComputerResult = { kind: 'public-computers'; request: ComputerQuery; sourceDate: string; surveyYear: number; nearby: ComputerMatch[] };

const reservationSource = { label: 'BPL computer reservations', url: 'https://www.bklynlibrary.org/use-the-library/computer-reservations' };
export const printingSource = { label: 'BPL printing fees', url: 'https://www.bklynlibrary.org/use-the-library/tech' };
type Reopening = { date: string; branch: string; notice: string; wheelchair?: SurveyFlag; sunday?: string };
const reopenings: Record<string, Reopening | undefined> = operatorUpdates.reopenings as Record<string, Reopening>;
const closedByBpl = new Set(operatorUpdates.bplClosings.siteIds);
const reviewedOperatorPages: Record<string, string | undefined> = {
  DYCDPCCPH330: 'https://www.phippsny.org/community-centers/',
  DFTAPCCENC756: 'https://www.encorenyc.org/programs-services/',
};

const operatorDirectories: Record<string, string> = {
  'Brooklyn Public Library (BPL)': 'https://www.bklynlibrary.org/locations',
  'New York Public Library (NYPL)': 'https://www.nypl.org/locations',
  'Queens Public Library (QPL)': 'https://www.queenslibrary.org/about-us/locations',
  'NYC Parks & Recreation': 'https://www.nycgovparks.org/facilities/recreationcenters',
};

export function computerSources(site: ComputerSite, sourceDate: string, surveyYear: number) {
  const siteReopened = operatorReopening(site.id, site.status, sourceDate);
  const siteUrl = siteReopened?.branch ?? reviewedOperatorPages[site.id] ?? httpsUrl(site.operatorUrl);
  const directory = operatorDirectories[site.operator] ?? (site.audience === 'Older adults'
    ? 'https://www.nyc.gov/site/dfta/services/older-adult-center.page' : undefined);
  const sources = siteUrl ? [{ label: 'Operator information', url: siteUrl }]
    : directory ? [{ label: 'Official directory', url: directory }] : [];
  if (isBpl(site)) sources.push(reservationSource);
  if (siteReopened) sources.push({ label: 'BPL reopening notice', url: siteReopened.notice });
  if (site.id === 'QPL008') sources.push({ label: 'QPL published branch schedule', url: 'https://connect.queenslibrary.org/17895' });
  sources.push({ label: 'NYC Open Data record',
    url: 'https://data.cityofnewyork.us/resource/sejx-2gn3.json?' + new URLSearchParams({ oid: site.id, calendar_year: String(surveyYear) }) });
  return sources;
}

function httpsUrl(value: string | null) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    return;
  }
}

function operatorReopening(id: string, status: SiteStatus, sourceDate: string) {
  return status === 'Temporarily closed' && sourceDate < operatorUpdates.checkedOn ? reopenings[id] : undefined;
}

export function reopeningDate(site: ComputerSite, sourceDate: string) {
  return operatorReopening(site.id, site.status, sourceDate)?.date;
}

export function isBpl(site: ComputerSite) {
  return site.operator === 'Brooklyn Public Library (BPL)';
}

export function wheelchairLabel(site: ComputerSite) {
  if (site.wheelchair === 'Y') return 'Wheelchair access listed';
  if (site.wheelchair === 'N') return 'Wheelchair access unavailable in the inventory';
  if (site.wheelchair === 'Partially') return 'Partial wheelchair access';
  return 'Wheelchair access unknown';
}

const range = /^(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?m\.?\s*[-–—]\s*(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?m\.?$/i;
const timeLabel = (hour: string, minute: string | undefined, period: string) =>
  `${hour}${minute && minute !== '00' ? `:${minute}` : ''} ${period.toLowerCase()}.m.`;
const minutes = (hour: string, minute: string | undefined, period: string) =>
  (Number(hour) % 12 + (period.toLowerCase() === 'p' ? 12 : 0)) * 60 + Number(minute ?? 0);

function hoursSpan(hours: string) {
  const match = range.exec(hours);
  if (!match) return;
  const [, start, startMinutes, startPeriod, end, endMinutes, endPeriod] = match;
  if (minutes(start, startMinutes, startPeriod) < minutes(end, endMinutes, endPeriod)) {
    return `${timeLabel(start, startMinutes, startPeriod)} to ${timeLabel(end, endMinutes, endPeriod)}`;
  }
}

export function computerHours(site: ComputerSite, day: ComputerDay) {
  const hours = site.hours[weekdays.indexOf(day)];
  if (!hours || /^(?:n\/?a|unknown|not available|\W+)$/i.test(hours)) return 'Hours unknown';
  if (/^closed(?:\s*-\s*closed)?$/i.test(hours)) return 'Closed';
  return hoursSpan(hours) ?? hours;
}

export function matchingComputers(result: ComputerResult, wheelchair: boolean) {
  return result.nearby.filter(({ site }) => {
    if (result.sourceDate < operatorUpdates.checkedOn && closedByBpl.has(site.id)) return false;
    if (site.status !== 'Currently open' && !reopeningDate(site, result.sourceDate)) return false;
    if (wheelchair && site.wheelchair !== 'Y') return false;
    if (!result.request.day) return true;
    const hours = site.hours[weekdays.indexOf(result.request.day)];
    return Boolean(hours && hoursSpan(hours));
  });
}

export function computerMapPoints(matches: ComputerMatch[]) {
  const points = new Map<string, ComputerPoint>();
  for (const match of matches) {
    const point = match.site.point;
    const id = point.join(',');
    const group = points.get(id);
    if (group) group.matches.push(match);
    else points.set(id, { id, point, matches: [match] });
  }
  return [...points.values()];
}

export function searchComputerSnapshot(snapshot: ComputerSnapshot, request: ComputerQuery): ComputerResult {
  const sourceDate = snapshot.sourceUpdated.slice(0, 10);
  const nearby = snapshot.sites.map(row => {
    const site = readSite(row, sourceDate);
    return { site, distance: distanceMiles(request.location.point, site.point) };
  }).filter(({ distance }) => distance <= computerRadius)
    .sort((a, b) => a.distance - b.distance || a.site.name.localeCompare(b.site.name) || a.site.id.localeCompare(b.site.id));
  return { kind: 'public-computers', request, sourceDate, surveyYear: snapshot.surveyYear, nearby };
}

const load = retryableSnapshot(async (): Promise<ComputerSnapshot> => {
  const manifest: ComputerManifest = await readSnapshotJSON(computerProvenance);
  if (manifest.schema !== 1 || !/^[a-f0-9]{64}$/.test(manifest.sha256)
    || manifest.asset !== `computers-${manifest.sha256.slice(0, 16)}.json.gz`
    || !Number.isInteger(manifest.count) || manifest.count < 1 || !Number.isInteger(manifest.surveyYear)) {
    throw new Error('Invalid public computer manifest.');
  }
  const snapshot: ComputerSnapshot = await readSnapshotJSON(computerAssetPath + manifest.asset);
  if (snapshot.schema !== 1 || snapshot.dataset !== 'sejx-2gn3' || snapshot.sourceUpdated !== manifest.sourceUpdated
    || snapshot.surveyYear !== manifest.surveyYear || !Number.isFinite(Date.parse(snapshot.sourceUpdated))
    || !Array.isArray(snapshot.sites) || snapshot.sites.length !== manifest.count) {
    throw new Error('Invalid public computer snapshot.');
  }
  return snapshot;
});

export async function searchPublicComputers(request: ComputerQuery) {
  return searchComputerSnapshot(await load(), request);
}
