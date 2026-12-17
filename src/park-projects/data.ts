import { distanceMiles } from '../boundaries/geometry';
import type { BoundaryPoint } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { parkProjectAssets, parkProjectProvenance, parkProjectRadius, parkProjectTracker,
  type ParkProjectFilter, type ParkProjectQuery } from './query';

export const parkPhases = {
  proposed: 'Proposed',
  design: 'Design',
  procurement: 'Procurement',
  'design-procurement': 'Design and procurement',
  construction: 'Construction',
  completed: 'Completed',
  plan: 'Planning',
  canceled: 'Canceled',
} as const;
type Phase = keyof typeof parkPhases;
type ForecastKind = 'original' | 'adjusted';
type SiteRow = [parkId: string | null, location: string | null, borough: number, lon: number, lat: number, name: string | null];
type ProjectRow = [id: number, fmsId: string | null, title: string, phase: Phase, updated: string,
  forecast: string | null, forecastKind: ForecastKind | null, completed: string | null,
  constructionProgress: number | null, sites: SiteRow[]];
type CompactSnapshot = { schema: 1; published: string; boroughs: string[]; projects: ProjectRow[] };
type Manifest = { schema: 1; asset: string; sha256: string; sourceUpdated: string; counts: { projects: number; sites: number } };
type ParkSite = { id: string; parkId: string | null; name: string; description: string | null; borough: string; point: BoundaryPoint };
type ParkProject = { id: number; title: string; phase: Phase; updated: string; forecast: string | null;
  forecastKind: ForecastKind | null; completed: string | null; sites: ParkSite[] };
type Snapshot = { sourceDate: string; projects: ParkProject[] };
export type ParkProjectMatch = { project: ParkProject; site: ParkSite; distance: number; pointId: string };
export type ParkProjectResult = { kind: 'park-projects'; request: ParkProjectQuery; sourceDate: string; nearby: ParkProjectMatch[] };

const dateOnly = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const optionalDate = (value: unknown) => value === null || dateOnly(value);
const optionalText = (value: unknown) => value === null || typeof value === 'string';

export function decodeParkProjects(snapshot: CompactSnapshot, manifest: Manifest): Snapshot {
  const { published, boroughs, projects } = snapshot;
  if (snapshot.schema !== 1 || published !== manifest.sourceUpdated || !Number.isFinite(Date.parse(published))
    || !Array.isArray(boroughs) || boroughs.length !== 5 || boroughs.some(name => typeof name !== 'string' || !name)
    || !Array.isArray(projects) || projects.length !== manifest.counts.projects) {
    throw new Error('Invalid NYC Parks project snapshot.');
  }
  const ids = new Set<number>();
  let siteCount = 0;
  const decoded = projects.map(([id, , title, phase, updated, forecast, forecastKind, completed, , sites]): ParkProject => {
    if (!Number.isSafeInteger(id) || id <= 0 || ids.has(id) || typeof title !== 'string' || !title.trim()
      || !Object.hasOwn(parkPhases, phase) || !dateOnly(updated) || !optionalDate(forecast) || !optionalDate(completed)
      || (forecast === null ? forecastKind !== null : forecastKind !== 'original' && forecastKind !== 'adjusted')
      || !Array.isArray(sites) || !sites.length) throw new Error('Invalid NYC Parks project.');
    ids.add(id);
    siteCount += sites.length;
    return { id, title, phase, updated, forecast, forecastKind, completed,
      sites: sites.map(([parkId, description, borough, lon, lat, name], index) => {
        if (!optionalText(parkId) || !optionalText(description) || !optionalText(name)
          || !Number.isInteger(borough) || borough < 1 || borough > boroughs.length
          || !Number.isInteger(lon) || lon < -74300000 || lon > -73650000
          || !Number.isInteger(lat) || lat < 40450000 || lat > 40950000) throw new Error('Invalid NYC Parks project site.');
        return { id: `${id}:${index}`, parkId, name: name || description || (parkId ? `Park site ${parkId}` : title),
          description, borough: boroughs[borough - 1], point: [lon / 1e6, lat / 1e6] };
      }),
    };
  });
  if (siteCount !== manifest.counts.sites) throw new Error('Invalid NYC Parks project site count.');
  return { sourceDate: published.slice(0, 10), projects: decoded };
}

export function searchParkProjectSnapshot(snapshot: Snapshot, request: ParkProjectQuery): ParkProjectResult {
  const nearby = snapshot.projects.flatMap(project => project.sites.flatMap(site => {
    const distance = distanceMiles(request.location.point, site.point);
    return distance <= parkProjectRadius ? [{ project, site, distance, pointId: site.point.join(',') }] : [];
  })).sort((a, b) => a.distance - b.distance || a.project.id - b.project.id);
  return { kind: 'park-projects', request, sourceDate: snapshot.sourceDate, nearby };
}

export function matchingParkProjects(nearby: ParkProjectMatch[], filter: ParkProjectFilter) {
  if (filter === 'all') return nearby;
  if (filter === 'upcoming') return nearby.filter(({ project }) => ['proposed', 'plan', 'design', 'procurement', 'design-procurement'].includes(project.phase));
  return nearby.filter(({ project }) => project.phase === filter);
}

export function groupParkMatches<Key>(matches: ParkProjectMatch[], keyFor: (match: ParkProjectMatch) => Key) {
  const groups = new Map<Key, ParkProjectMatch[]>();
  for (const match of matches) {
    const key = keyFor(match);
    const group = groups.get(key) ?? [];
    group.push(match);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export const parkProjectSources = (id: number) => [
  { label: `NYC Parks project ${id}`, url: `${parkProjectTracker}/project/${id}` },
  { label: `NYC Open Data project ${id}`, url: `https://data.cityofnewyork.us/resource/4hcv-tc5r.json?trackerid=${id}` },
];

const load = retryableSnapshot(async () => {
  const manifest: Manifest = await readSnapshotJSON(parkProjectProvenance);
  if (manifest.schema !== 1 || !/^[a-f0-9]{64}$/.test(manifest.sha256)
    || manifest.asset !== `projects-${manifest.sha256.slice(0, 16)}.json.gz`
    || !Number.isInteger(manifest.counts?.projects) || manifest.counts.projects < 1
    || !Number.isInteger(manifest.counts.sites) || manifest.counts.sites < manifest.counts.projects) {
    throw new Error('Invalid NYC Parks project manifest.');
  }
  return decodeParkProjects(await readSnapshotJSON(parkProjectAssets + manifest.asset), manifest);
});

export async function searchParkProjects(request: ParkProjectQuery) {
  return searchParkProjectSnapshot(await load(), request);
}
