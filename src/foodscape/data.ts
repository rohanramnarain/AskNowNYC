import { containsPoint } from '../boundaries/geometry';
import type { BoundaryPoint, BoundaryRegion, BoundarySnapshot } from '../boundaries/types';
import type { FoodRequest, FoodService } from './query';

const base = import.meta.env.BASE_URL;
export const foodProvenanceUrl = `${base}foodscape/PROVENANCE.json`;
export const foodHelpUrl = 'https://finder.nyc.gov/foodhelp/?mView=map';
export const foodSources = [
  { label: 'Food Help NYC', url: foodHelpUrl },
  { label: 'NYC HRA directory data', url: 'https://www.arcgis.com/home/item.html?id=8184828a802d45dc950a57a481272819' },
  { label: 'BetaNYC Foodscape', url: 'https://github.com/BetaNYC/nyc-foodscape-mcp' },
  { label: 'Snapshot provenance', url: foodProvenanceUrl },
];
export const foodServiceNames: Record<FoodService, string> = { pantry: 'Food pantry', kitchen: 'Community kitchen' };
export const foodRadiusMiles = 1;
const maxResults = 15;

type FoodWindow = [start: number, end: number];
type FoodSchedule = { days: (FoodWindow[] | null)[]; confirm: boolean; weeks?: Partial<Record<number, number[]>> };
export type FoodSite = {
  id: number; name: string; address: string; borough: string; zip: string;
  point: BoundaryPoint; phone?: string; services: Partial<Record<FoodService, FoodSchedule>>;
};
export type FoodSnapshot = { schema: 1; checkedDate: string; sourceDate: string; sites: FoodSite[] };
type ServiceMatch = { kind: FoodService; schedule: FoodSchedule };
export type FoodMatch = { site: FoodSite; distance?: number; matching: ServiceMatch[]; unknown: ServiceMatch[] };
export type FoodResult = {
  request: FoodRequest; directory: FoodSnapshot; boundaries: BoundarySnapshot; region?: BoundaryRegion;
  matches: FoodMatch[]; unknown: FoodMatch[]; shown: FoodMatch[];
};

function cache<T>(load: () => Promise<T>) {
  let data: Promise<T> | undefined;
  return () => data ??= load().catch(error => { data = undefined; throw error; });
}

async function staticJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { redirect: 'error' });
  if (!response.ok) throw new Error('Could not load the public directory files');
  return response.json();
}

export const loadFoodDirectory = cache(async () => {
  const provenance = await staticJson<{ file: string; version: string; counts: { official: number } }>(foodProvenanceUrl);
  if (!/^sites-[\da-f]{16}\.json$/.test(provenance.file) || provenance.file !== `sites-${provenance.version}.json`) throw new Error('Invalid Foodscape asset name');
  const data = await staticJson<FoodSnapshot>(`${base}foodscape/${provenance.file}`);
  if (data.schema !== 1 || !Array.isArray(data.sites) || data.sites.length !== provenance.counts.official) throw new Error('Invalid Foodscape snapshot');
  return data;
});

export const loadFoodBoundaries = cache(async () => {
  const snapshot = await staticJson<BoundarySnapshot>(`${base}boundaries/districts.json`);
  if (snapshot.schema !== 1 || !snapshot.layers.some(layer => layer.id === 'community' && layer.regions.length === 59)) {
    throw new Error('Community district data unavailable');
  }
  return snapshot;
});

export function distanceMiles([lonA, latA]: BoundaryPoint, [lonB, latB]: BoundaryPoint) {
  const rad = Math.PI / 180;
  const h = Math.sin((latA - latB) * rad / 2) ** 2
    + Math.cos(latA * rad) * Math.cos(latB * rad) * Math.sin((lonA - lonB) * rad / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

export function lookupFood(directory: FoodSnapshot, boundaries: BoundarySnapshot, request: FoodRequest): FoodResult {
  const { area, days, minute } = request;
  const region = area.kind === 'district' ? boundaries.layers.find(layer => layer.id === 'community')?.regions.find(item => item.id === area.id) : undefined;
  const sites = directory.sites.flatMap((site): FoodMatch[] => {
    const distance = area.kind === 'address' ? distanceMiles(area.location.point, site.point) : undefined;
    if (area.kind === 'district' ? !region || !containsPoint(region, site.point) : distance === undefined || distance > foodRadiusMiles) return [];
    const matching: ServiceMatch[] = [];
    const unknown: ServiceMatch[] = [];
    for (const kind of request.services) {
      const schedule = site.services[kind];
      if (!schedule) continue;
      const hours = days ? days.map(day => schedule.days[day]) : schedule.days;
      if (hours.some(intervals => intervals?.some(([start, end]) => minute === undefined || start <= minute && minute < end))) {
        matching.push({ kind, schedule });
      } else if (hours.some(intervals => intervals === null) || !days) {
        unknown.push({ kind, schedule });
      }
    }
    return matching.length || unknown.length ? [{ site, distance, matching, unknown }] : [];
  });
  sites.sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0) || a.site.name.localeCompare(b.site.name, 'en-US') || a.site.id - b.site.id);
  const matches = sites.filter(site => site.matching.length);
  const unknown = sites.filter(site => !site.matching.length);
  return { request, directory, boundaries, region, matches, unknown, shown: [...matches, ...unknown].slice(0, maxResults) };
}
