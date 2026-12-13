import type { MapLocation } from '../addresses/types';
import { distanceMiles } from '../boundaries/geometry';
import type { BoundaryPoint } from '../boundaries/types';
import type { PlaygroundFilter } from './query';

const base = import.meta.env.BASE_URL;
export const playgroundProvenanceUrl = `${base}playgrounds/PROVENANCE.json`;
export const parksPlaygroundDirectory = 'https://www.nycgovparks.org/facilities/playgrounds';
export const parksOpenDataDirectory = 'https://data.cityofnewyork.us/d/buk3-3qpr';
export const playgroundSources = [
  { label: 'NYC Parks playground directory', url: parksPlaygroundDirectory },
  { label: 'NYC Open Data · Parks sites', url: parksOpenDataDirectory },
  { label: 'Snapshot provenance', url: playgroundProvenanceUrl },
];
export type PlaygroundSite = {
  id: string;
  name: string;
  location: string;
  borough: string;
  point: BoundaryPoint;
  play: 'accessible' | 'limited' | 'inaccessible' | 'unknown';
  restroom: 'accessible' | 'limited' | 'none' | 'unknown';
  inclusive: boolean | null;
  sources: { id: string; detail: number }[];
};
type PlaygroundSnapshot = { schema: 1; checkedDate: string; sites: PlaygroundSite[] };
export type PlaygroundMatch = { site: PlaygroundSite; distance: number };
type PlaygroundRequest = { location: MapLocation; filters: readonly PlaygroundFilter[] };
export type PlaygroundResult = PlaygroundRequest & {
  kind: 'playgrounds';
  nearby: PlaygroundMatch[];
  checkedDate: string;
};
export const playgroundRadii = [1, 2] as const;
export const playgroundSourceUrl = (detail: number) => `${parksPlaygroundDirectory}/${detail}`;

export function playgroundSiteSources(site: PlaygroundSite) {
  return site.sources.flatMap(({ id, detail }) => {
    const openData = new URL('https://data.cityofnewyork.us/resource/buk3-3qpr.json');
    openData.searchParams.set('prop_id', id);
    openData.searchParams.set('$select', 'prop_id,site_name,site_location,publicrestroom');
    return [
      { label: `NYC Parks details · ${id}`, url: playgroundSourceUrl(detail) },
      { label: `NYC Open Data · ${id}`, url: openData.href },
    ];
  });
}

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { redirect: 'error' });
  if (!response.ok) throw new Error('Could not load the NYC Parks snapshot');
  return response.json();
}

let snapshot: Promise<PlaygroundSnapshot> | undefined;
async function loadSnapshot() {
  const provenance = await readJson<{ file: string; version: string; counts: { listings: number } }>(playgroundProvenanceUrl);
  if (!/^[a-f0-9]{16}$/.test(provenance.version) || provenance.file !== `sites-${provenance.version}.json`) {
    throw new Error('Invalid playground asset name');
  }
  const data = await readJson<PlaygroundSnapshot>(`${base}playgrounds/${provenance.file}`);
  if (data.schema !== 1 || !Array.isArray(data.sites) || data.sites.length !== provenance.counts.listings) {
    throw new Error('Invalid playground snapshot');
  }
  return data;
}

export function lookupPlaygrounds(data: PlaygroundSnapshot, request: PlaygroundRequest): PlaygroundResult {
  const nearby = data.sites.map(site => ({ site, distance: distanceMiles(request.location.point, site.point) }))
    .filter(match => match.distance <= playgroundRadii[1])
    .sort((a, b) => a.distance - b.distance || a.site.id.localeCompare(b.site.id));
  return { ...request, kind: 'playgrounds', nearby, checkedDate: data.checkedDate };
}

export function filterPlaygrounds(nearby: PlaygroundMatch[], filters: readonly PlaygroundFilter[], radius: number) {
  return nearby.filter(({ site, distance }) => distance <= radius && filters.every(filter =>
    filter === 'inclusive' ? site.inclusive === true
      : filter === 'publicRestroom' ? site.restroom === 'accessible' || site.restroom === 'limited'
        : site[filter] === 'accessible'));
}

export async function searchPlaygrounds(request: PlaygroundRequest) {
  snapshot ??= loadSnapshot().catch(error => { snapshot = undefined; throw error; });
  return lookupPlaygrounds(await snapshot, request);
}
