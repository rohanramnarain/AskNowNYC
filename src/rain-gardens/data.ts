import { distanceMiles } from '../boundaries/geometry';
import type { BoundaryPoint } from '../boundaries/types';
import { readSnapshotJSON, retryableSnapshot } from '../search/snapshot-assets';
import { rainGardenAssetPath, rainGardenProvenance, rainGardenRadius, type GardenStage, type RainGardenQuery } from './query';

type SiteStage = Exclude<GardenStage, 'upcoming' | 'all'>;
export type RainGardenSite = {
  id: number; point: BoundaryPoint; type: string; status: string; stage: SiteStage;
  siteType: 'Onsite' | 'ROW'; borough: string; project: string;
};
export type RainGardenMatch = { site: RainGardenSite; distance: number };
export type RainGardenPoint = { id: string; point: BoundaryPoint; matches: RainGardenMatch[] };
type RainGardenSnapshot = { sourceDate: string; sites: RainGardenSite[] };
export type RainGardenResult = { kind: 'rain-gardens'; request: RainGardenQuery; sourceDate: string; nearby: RainGardenMatch[] };

type CompactManifest = { version: 1; asset: string; sha256: string; count: number; sourceUpdated: string };
type CompactSnapshot = {
  version: 1; dataset: string; sourceUpdated: string; boroughs: string[];
  types: string[]; statuses: [string, string][]; siteTypes: string[];
  assets: [id: number, lon: number, lat: number, type: number, status: number, site: number, borough: number, project: string][];
};

const types: Readonly<Record<string, string>> = {
  'Rain Garden': 'Rain garden', ROWRG: 'Right-of-way rain garden', ROWB: 'Right-of-way bioswale',
};
const stageByGroup: Readonly<Record<string, SiteStage>> = {
  Constructed: 'constructed', 'In Construction': 'construction', 'Final Design': 'design',
};

export function decodeRainGardenSnapshot(snapshot: CompactSnapshot, manifest: CompactManifest): RainGardenSnapshot {
  if (snapshot.version !== 1 || snapshot.dataset !== 'df32-vzax' || snapshot.sourceUpdated !== manifest.sourceUpdated
    || !Number.isFinite(Date.parse(snapshot.sourceUpdated)) || !Array.isArray(snapshot.assets) || snapshot.assets.length !== manifest.count) {
    throw new Error('Invalid rain garden snapshot.');
  }
  const ids = new Set<number>();
  const sites = snapshot.assets.map(([id, lon, lat, typeCode, statusCode, siteCode, boroughCode, project]): RainGardenSite => {
    const assetType = snapshot.types[typeCode];
    const [status, group] = snapshot.statuses[statusCode] ?? [];
    const siteType = snapshot.siteTypes[siteCode];
    const borough = snapshot.boroughs[boroughCode];
    if (!Number.isSafeInteger(id) || id < 1 || ids.has(id)
      || !Number.isInteger(lon) || lon < -74260000 || lon > -73690000
      || !Number.isInteger(lat) || lat < 40490000 || lat > 40920000
      || !Object.hasOwn(types, assetType) || typeof status !== 'string' || !Object.hasOwn(stageByGroup, group)
      || (siteType !== 'ROW' && siteType !== 'Onsite') || typeof borough !== 'string' || typeof project !== 'string') {
      throw new Error('Invalid rain garden record.');
    }
    ids.add(id);
    return { id, point: [lon / 1e6, lat / 1e6], type: types[assetType], status, stage: stageByGroup[group], siteType, borough, project };
  });
  return { sourceDate: snapshot.sourceUpdated.slice(0, 10), sites };
}

export function searchRainGardenSnapshot(snapshot: RainGardenSnapshot, request: RainGardenQuery): RainGardenResult {
  const nearby = snapshot.sites.map(site => ({ site, distance: distanceMiles(request.location.point, site.point) }))
    .filter(({ distance }) => distance <= rainGardenRadius)
    .sort((a, b) => a.distance - b.distance || a.site.id - b.site.id);
  return { kind: 'rain-gardens', request, sourceDate: snapshot.sourceDate, nearby };
}

export function matchingRainGardens(nearby: RainGardenMatch[], stage: GardenStage) {
  return stage === 'all' ? nearby : nearby.filter(({ site }) =>
    stage === 'upcoming' ? site.stage !== 'constructed' : site.stage === stage);
}

export function rainGardenPoints(matches: RainGardenMatch[]) {
  const points = new Map<string, RainGardenPoint>();
  for (const match of matches) {
    const point = match.site.point;
    const id = point.join(',');
    const existing = points.get(id);
    if (existing) existing.matches.push(match);
    else points.set(id, { id, point, matches: [match] });
  }
  return [...points.values()];
}

const schoolName = /^((?:P\.S\.|I\.S\.)\s+\d+)(?:\s+[KMXQR])?$/i;
export const rainGardenName = (site: RainGardenSite) => schoolName.exec(site.project)?.[1] ?? (site.project || site.type);
export const rainGardenSetting = (site: RainGardenSite) => site.siteType === 'ROW' ? 'Street or sidewalk installation'
  : schoolName.test(site.project) ? 'School-site installation' : 'On-site installation';
export const rainGardenSource = (site: RainGardenSite) => ({
  label: `DEP asset ${site.id}`,
  url: `https://data.cityofnewyork.us/resource/df32-vzax.json?asset_id=${site.id}`,
});

const loadRainGardenSnapshot = retryableSnapshot(async () => {
  const manifest: CompactManifest = await readSnapshotJSON(rainGardenProvenance);
  if (manifest.version !== 1 || !/^[a-f0-9]{64}$/.test(manifest.sha256)
    || manifest.asset !== `gardens-${manifest.sha256.slice(0, 16)}.json.gz` || !Number.isInteger(manifest.count) || manifest.count < 1) {
    throw new Error('Invalid rain garden manifest.');
  }
  return decodeRainGardenSnapshot(await readSnapshotJSON(rainGardenAssetPath + manifest.asset), manifest);
});

export async function searchRainGardens(request: RainGardenQuery) {
  return searchRainGardenSnapshot(await loadRainGardenSnapshot(), request);
}
