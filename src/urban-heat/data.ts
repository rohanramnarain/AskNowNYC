import type { MapLocation } from '../addresses/types';
import { containsPoint, nearBoundary } from '../boundaries/geometry';
import type { BoundaryRegion } from '../boundaries/types';
import type { UrbanHeatResult } from './types';

const revision = '8b6489fde30d874df4e1d749f7e04fc9840e586f';
const exportUrl = `https://raw.githubusercontent.com/BetaNYC/nyc-urban-heat/${revision}/public/NTA_Outdoor_Heat_Index.csv`;
const integrity = 'sha256-e7pW+tQTwSOTMDW5XhQpRXDTo4O8T5Ky5p11w9KXf3M=';
const source = { label: 'NYC Urban Heat Portal · Source data', url: 'https://urbanheat.nyc/#/download' };
const methods = { label: 'Explore the original heat map', url: 'https://urbanheat.nyc/' };
const boroughs = { MN: 'Manhattan', BX: 'Bronx', BK: 'Brooklyn', QN: 'Queens', SI: 'Staten Island' };
const isAreaCode = (value: string): value is `${keyof typeof boroughs}${number}` => /^(MN|BX|BK|QN|SI)\d{2}$/.test(value);

type HeatScore = { name: string; score: number };
export interface UrbanHeatSnapshot {
  regions: BoundaryRegion[];
  scores: Map<string, HeatScore>;
  average: number;
}

export function readHeatScores(csv: string) {
  const [header, ...rows] = csv.trimEnd().split(/\r?\n/).map(line => line.split(','));
  const codeIndex = header.indexOf('ntacode');
  const nameIndex = header.indexOf('ntaname');
  const scoreIndex = header.indexOf('Outdooor_Heat_Volnerability_Index');
  if (codeIndex < 0 || nameIndex < 0 || scoreIndex < 0 || csv.includes('"')) {
    throw new Error('Unexpected Outdoor Heat Exposure Index export format');
  }
  const scores = new Map<string, HeatScore>();
  for (const row of rows) {
    const code = row[codeIndex];
    const name = row[nameIndex]?.trim();
    const score = Number(row[scoreIndex]);
    if (row.length !== header.length || !isAreaCode(code) || !name || !Number.isFinite(score) || score < 1 || score > 5
      || scores.has(code)) throw new Error('Invalid Outdoor Heat Exposure Index record');
    scores.set(code, { name, score });
  }
  if (!scores.size) throw new Error('Empty Outdoor Heat Exposure Index export');
  return scores;
}

export function findUrbanHeat(location: MapLocation, { regions, scores, average }: UrbanHeatSnapshot): UrbanHeatResult {
  const matches = regions.filter(region => containsPoint(region, location.point));
  const area = matches[0];
  if (matches.length > 1 || (area ? nearBoundary(area, location.point, 30)
    : regions.some(region => nearBoundary(region, location.point, 30)))) return {
    kind: 'unavailable', message: 'This address is close to a mapped neighborhood edge. The heat snapshot can’t reliably assign it to one area.',
  };
  if (!area) return {
    kind: 'unavailable', message: 'This address falls outside the neighborhood areas in the heat snapshot.',
  };
  const entry = scores.get(area.id);
  if (!entry || !isAreaCode(area.id)) return {
    kind: 'unavailable', message: 'The heat snapshot has no Outdoor Heat Exposure Index score for this area.',
  };

  const relation = entry.score > average ? 'above' : entry.score < average ? 'below' : 'equal to';
  const prefix = area.id.slice(0, 2) as keyof typeof boroughs;
  return {
    kind: 'heat', neighborhood: entry.name, borough: boroughs[prefix], point: location.point, polygons: area.polygons,
    contextPolygons: regions.filter(region => region !== area && region.id.startsWith(prefix)).flatMap(region => region.polygons),
    comparison: `${entry.name} scored ${entry.score.toFixed(1)} out of 5 for outdoor heat exposure, ${relation} the NYC average of ${average.toFixed(1)} across ${scores.size} scored areas.`,
    detail: 'Higher scores mean greater outdoor heat exposure. The study combines surface temperature, radiant heat, tree cover, permeable surfaces, and cool roofs. The score describes the whole neighborhood using historical data.',
    source, supportingSources: [methods], snapshotDate: '2025-03-26',
    datasetNote: 'Historical data · 2010 Neighborhood Tabulation Areas',
  };
}

async function downloadScores() {
  // The public URL is pinned and independent of any question or location.
  // This cache holds publisher assets, never reader inputs or computed replies.
  const cache = await globalThis.caches?.open('asknownyc-urban-heat-v1').catch(() => undefined);
  const cached = await cache?.match(exportUrl).catch(() => undefined);
  if (cached) return readHeatScores(await cached.text());
  const response = await fetch(exportUrl, {
    credentials: 'omit', referrerPolicy: 'no-referrer', integrity, signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error('Outdoor Heat Exposure Index download failed');
  const copy = cache && response.clone();
  const scores = readHeatScores(await response.text());
  if (copy) await cache.put(exportUrl, copy).catch(() => undefined);
  return scores;
}

async function downloadGeography(): Promise<BoundaryRegion[]> {
  const response = await fetch('/urban-heat/neighborhoods.json', { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error('Urban Heat neighborhood map download failed');
  const snapshot = await response.json();
  if (snapshot?.schema !== 1 || !Array.isArray(snapshot.regions)) throw new Error('Invalid Urban Heat neighborhood map');
  return snapshot.regions;
}

let snapshotPromise: Promise<UrbanHeatSnapshot> | undefined;

function loadUrbanHeat() {
  snapshotPromise ??= Promise.all([downloadGeography(), downloadScores()]).then(([regions, scores]) => {
    const ids = new Set(regions.map(region => region.id));
    if (regions.length !== 195 || ids.size !== regions.length || scores.size !== ids.size || ![...scores.keys()].every(code => ids.has(code))) {
      throw new Error('Outdoor Heat Exposure Index and geography coverage differ');
    }
    const average = [...scores.values()].reduce((sum, entry) => sum + entry.score, 0) / scores.size;
    return { regions, scores, average: Number(average.toFixed(1)) };
  }).catch(error => {
    snapshotPromise = undefined;
    throw error;
  });
  return snapshotPromise;
}

export async function lookupUrbanHeat(location: MapLocation) {
  return findUrbanHeat(location, await loadUrbanHeat());
}
