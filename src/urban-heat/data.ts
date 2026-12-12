import type { MapLocation } from '../addresses/types';
import { containsPoint, nearBoundary } from '../boundaries/geometry';
import type { BoundaryRegion } from '../boundaries/types';
import type { OutdoorHeatPlace } from './query';
import { readSummerAirTemperatures, type SummerAirTemperature } from './temperatures';
import type { UrbanHeatResult } from './types';

const revision = '8b6489fde30d874df4e1d749f7e04fc9840e586f';
const publisherFiles = `https://raw.githubusercontent.com/BetaNYC/nyc-urban-heat/${revision}/public`;
const temperatureCsv = 'air_temp_nta.csv';
const temperatureSource = { label: 'Air temperature data · NYC Urban Heat Portal',
  url: `https://github.com/BetaNYC/nyc-urban-heat/blob/${revision}/public/${temperatureCsv}` };
const source = { label: 'NYC Urban Heat Portal · Source data', url: 'https://urbanheat.nyc/#/download' };
const methods = { label: 'Explore the original heat map', url: 'https://urbanheat.nyc/' };
const boroughs = { MN: 'Manhattan', BX: 'Bronx', BK: 'Brooklyn', QN: 'Queens', SI: 'Staten Island' };
const isAreaCode = (value: string): value is `${keyof typeof boroughs}${number}` => /^(MN|BX|BK|QN|SI)\d{2}$/.test(value);

type HeatScore = { name: string; score: number; sourceId: string };
export interface UrbanHeatSnapshot {
  regions: BoundaryRegion[];
  scores: Map<string, HeatScore>;
  average: number;
  summerTemperatures?: ReadonlyMap<string, SummerAirTemperature | undefined> | null;
}

export function readHeatScores(csv: string) {
  const [header, ...rows] = csv.trimEnd().split(/\r?\n/).map(line => line.split(','));
  const codeIndex = header.indexOf('ntacode');
  const sourceIndex = header.indexOf('NTA_Unq_ID');
  const nameIndex = header.indexOf('ntaname');
  const scoreIndex = header.indexOf('Outdooor_Heat_Volnerability_Index');
  if (codeIndex < 0 || sourceIndex < 0 || nameIndex < 0 || scoreIndex < 0 || csv.includes('"')) {
    throw new Error('Unexpected Outdoor Heat Exposure Index export format');
  }
  const scores = new Map<string, HeatScore>();
  const sourceIds = new Set<string>();
  for (const row of rows) {
    const code = row[codeIndex];
    const sourceId = row[sourceIndex];
    const name = row[nameIndex]?.trim();
    const score = Number(row[scoreIndex]);
    if (row.length !== header.length || !isAreaCode(code) || !/^\d+$/.test(sourceId) || !name
      || !Number.isFinite(score) || score < 1 || score > 5 || scores.has(code) || sourceIds.has(sourceId)) {
      throw new Error('Invalid Outdoor Heat Exposure Index record');
    }
    scores.set(code, { name, score, sourceId });
    sourceIds.add(sourceId);
  }
  if (!scores.size) throw new Error('Empty Outdoor Heat Exposure Index export');
  return scores;
}

export function findUrbanHeat(location: MapLocation, snapshot: UrbanHeatSnapshot): UrbanHeatResult {
  const { regions } = snapshot;
  const matches = regions.filter(region => containsPoint(region, location.point));
  const area = matches[0];
  if (matches.length > 1 || (area ? nearBoundary(area, location.point, 30)
    : regions.some(region => nearBoundary(region, location.point, 30)))) return {
    kind: 'unavailable', message: 'This address is close to a mapped neighborhood edge. The heat snapshot can’t reliably assign it to one area.',
  };
  if (!area) return {
    kind: 'unavailable', message: 'This address falls outside the neighborhood areas in the heat snapshot.',
  };
  return describeHeatArea(area, snapshot, location.point);
}

function normalizePlace(name: string) {
  return name.toLowerCase().replace(/[’']/g, '').replace(/[\s.–-]+/g, ' ').trim();
}

export function findNeighborhoodHeat(place: OutdoorHeatPlace, snapshot: UrbanHeatSnapshot): UrbanHeatResult {
  const name = normalizePlace(place.name);
  const matches = snapshot.regions.filter(region => normalizePlace(snapshot.scores.get(region.id)?.name ?? '') === name
    && (!place.borough || region.borough?.toLowerCase() === place.borough.toLowerCase()));
  if (matches.length !== 1) return {
    kind: 'unavailable',
    message: matches.length > 1 ? 'More than one heat area has that name. Add the borough or enter a street address.'
      : 'I couldn’t match that name to a single neighborhood in the heat dataset. Enter a street address for suggestions.',
  };
  return describeHeatArea(matches[0], snapshot);
}

function describeHeatArea(area: BoundaryRegion, { regions, scores, average, summerTemperatures }: UrbanHeatSnapshot, point?: MapLocation['point']): UrbanHeatResult {
  const entry = scores.get(area.id);
  if (!entry || !isAreaCode(area.id)) return {
    kind: 'unavailable', message: 'The heat snapshot has no Outdoor Heat Exposure Index score for this area.',
  };

  const relation = entry.score > average ? 'above' : entry.score < average ? 'below' : 'equal to';
  const prefix = area.id.slice(0, 2) as keyof typeof boroughs;
  const sample = summerTemperatures?.get(entry.sourceId);
  const summerTemperature = sample ? { sample, source: temperatureSource }
    : summerTemperatures === null ? { message: 'The historical air temperature data couldn’t load. The heat exposure score is still available below.' }
    : summerTemperatures ? { message: 'The air temperature dataset has no sampled summer afternoons for this neighborhood.' } : undefined;
  return {
    kind: 'heat', neighborhood: entry.name, borough: boroughs[prefix], point, polygons: area.polygons,
    contextPolygons: regions.filter(region => region !== area && region.id.startsWith(prefix)).flatMap(region => region.polygons),
    comparison: `${entry.name} scored ${entry.score.toFixed(1)} out of 5 for outdoor heat exposure, ${relation} the NYC average of ${average.toFixed(1)} across ${scores.size} scored areas.`,
    detail: 'The exposure score combines surface temperature, radiant heat, tree cover, permeable surfaces, and cool roofs across the neighborhood.',
    summerTemperature,
    source, supportingSources: [methods], snapshotDate: '2025-03-26',
    datasetNote: 'Historical data · 2010 Neighborhood Tabulation Areas',
  };
}

async function loadPublisherCsv<T>(filename: string, integrity: string, parse: (csv: string) => T) {
  const url = `${publisherFiles}/${filename}`;
  const cache = await globalThis.caches?.open('asknownyc-urban-heat-v1').catch(() => undefined);
  const cached = await cache?.match(url).catch(() => undefined);
  if (cached) return parse(await cached.text());
  const response = await fetch(url, {
    credentials: 'omit', referrerPolicy: 'no-referrer', integrity, signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Urban Heat download failed: ${filename}`);
  const copy = cache && response.clone();
  const data = parse(await response.text());
  if (copy) await cache.put(url, copy).catch(() => undefined);
  return data;
}

async function downloadGeography(): Promise<BoundaryRegion[]> {
  const response = await fetch('/urban-heat/neighborhoods.json', { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error('Urban Heat neighborhood map download failed');
  const snapshot = await response.json();
  if (snapshot?.schema !== 1 || !Array.isArray(snapshot.regions)) throw new Error('Invalid Urban Heat neighborhood map');
  return snapshot.regions;
}

let snapshotPromise: Promise<UrbanHeatSnapshot> | undefined;
let temperaturesPromise: Promise<Map<string, SummerAirTemperature | undefined>> | undefined;

function loadUrbanHeat() {
  const downloadScores = () => loadPublisherCsv('NTA_Outdoor_Heat_Index.csv',
    'sha256-e7pW+tQTwSOTMDW5XhQpRXDTo4O8T5Ky5p11w9KXf3M=', readHeatScores);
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

function loadSummerTemperatures() {
  temperaturesPromise ??= loadPublisherCsv(temperatureCsv,
    'sha256-W4HJnMIZh+sSYev8j8UYQ4pOnWZqNJmHagWkzAHf8Ro=', readSummerAirTemperatures).catch(error => {
    temperaturesPromise = undefined;
    throw error;
  });
  return temperaturesPromise;
}

export async function lookupUrbanHeat(location: MapLocation | OutdoorHeatPlace, includeTemperature: boolean) {
  const [heat, temperatures] = await Promise.all([loadUrbanHeat(), includeTemperature ? loadSummerTemperatures().catch(() => null) : undefined]);
  const matchesSource = temperatures && temperatures.size === heat.scores.size
    && [...heat.scores.values()].every(({ sourceId }) => temperatures.has(sourceId));
  const snapshot = includeTemperature ? { ...heat, summerTemperatures: matchesSource ? temperatures : null } : heat;
  return 'point' in location ? findUrbanHeat(location, snapshot) : findNeighborhoodHeat(location, snapshot);
}
