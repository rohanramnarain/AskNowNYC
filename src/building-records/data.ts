import { readPublicAsset } from '../search/public-cache';
import { streetTokens } from '../addresses/index';
import type { MapLocation } from '../addresses/types';
import { validHpdBuildingId } from './query';

const base = `${import.meta.env.BASE_URL}building-records/`;
export const hpdProvenanceUrl = `${base}PROVENANCE.json`;
export const hpdViolationsDataset = 'https://data.cityofnewyork.us/d/wvxf-dwi5';
export const hpdOnline = 'https://hpdonline.nyc.gov/hpdonline/';
export const hpdBuildingUrl = (id: number) => `${hpdOnline}building/${id}/violations`;
const boroughs = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island'];
const streetKey = (borough: string, street: string) => `${borough} ${streetTokens(street).join(' ')}`;

export type Counts = readonly [a: number, b: number, c: number, i: number, other: number];
type PublishedBuilding = [house: string, zip: number, id: number, bin: number, aliases: string[], counts: Counts];
type Snapshot = { schema: 1; streets: Record<string, PublishedBuilding[]> };
export type BuildingMatch = { id: number; bin: number; address: string; counts: Counts };
export type BuildingRecordsRequest = { address: MapLocation; buildingId?: number; lookup?: 'rent-stabilization' };
type Provenance = { buildingsUpdatedAt: string; violationsUpdatedAt: string; version: string };
type Base = Provenance & { location: MapLocation };
export type BuildingRecordsResult = Base & (
  | { kind: 'building'; building: BuildingMatch }
  | { kind: 'ambiguous'; choices: BuildingMatch[] }
  | { kind: 'unmatched' }
);

function indexSnapshot(data: Snapshot) {
  const streets = new Map<string, { name: string; rows: PublishedBuilding[] }[]>();
  for (const [group, rows] of Object.entries(data.streets)) {
    const name = group.slice(2);
    const key = streetKey(group[0], name);
    const entries = streets.get(key) ?? [];
    entries.push({ name, rows });
    streets.set(key, entries);
  }
  return streets;
}

export function parseBuildingAddress(label: string) {
  const match = /^(\d+(?:\.5|[A-Z]?(?:[-–]\d+[A-Z]?)?))\s+([^,]+),\s*(Manhattan|Bronx|Brooklyn|Queens|Staten Island)(?:\s+(\d{5}))?$/i.exec(label);
  if (!match) return;
  const [, house, street, borough, zip] = match;
  const boroughIndex = boroughs.findIndex(name => name.toLowerCase() === borough.toLowerCase());
  return { house: house.toUpperCase().replace('–', '-'), street, borough: boroughs[boroughIndex], code: String(boroughIndex + 1), zip: Number(zip ?? 0) };
}

function hpdLabel(house: string, street: string, borough: string, zip: number) {
  const name = street.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase());
  return `${house} ${name}, ${borough}${zip ? ` ${zip}` : ''}`;
}

export function lookupBuildingRecords(streets: ReturnType<typeof indexSnapshot>, provenance: Provenance,
  { address, buildingId }: BuildingRecordsRequest): BuildingRecordsResult {
  const base = { ...provenance, location: address };
  const parts = parseBuildingAddress(address.label);
  if (!parts) return { ...base, kind: 'unmatched' };
  const { house, street, borough, code, zip } = parts;
  const buckets = streets.get(streetKey(code, street)) ?? [];
  const verySameHouse = (candidate: string) => candidate === house || code === '4' && candidate.replace('-', '') === house.replace('-', '');
  const matches = new Map<number, BuildingMatch>();
  for (const bucket of buckets) {
    for (const [listedHouse, listedZip, id, bin, aliases, counts] of bucket.rows) {
      if (zip && listedZip && zip !== listedZip) continue;
      if (!verySameHouse(listedHouse) && !aliases.some(verySameHouse)) continue;
      matches.set(id, { id, bin, address: hpdLabel(listedHouse, bucket.name, borough, listedZip), counts });
    }
  }
  const choices = [...matches.values()].sort((a, b) => a.id - b.id);
  const building = buildingId === undefined ? choices.length === 1 ? choices[0] : undefined : matches.get(buildingId);
  if (building) return { ...base, kind: 'building', building };
  return choices.length ? { ...base, kind: 'ambiguous', choices } : { ...base, kind: 'unmatched' };
}

const options = { credentials: 'omit', referrerPolicy: 'no-referrer' } as const;

type HpdIndex = { streets: ReturnType<typeof indexSnapshot>; provenance: Provenance };

async function load(previous?: HpdIndex): Promise<HpdIndex> {
  const manifest = await readPublicAsset(hpdProvenanceUrl, async response => {
    const manifest: Provenance & { schema: number; version: string; file: string; counts: { streets: number } }
      = await response.json();
    if (manifest.schema !== 1 || !/^[a-f0-9]{16}$/.test(manifest.version)
      || manifest.file !== `buildings-${manifest.version}.json.gz`
      || ![manifest.buildingsUpdatedAt, manifest.violationsUpdatedAt].every(value => typeof value === 'string' && Number.isFinite(Date.parse(value)))) {
      throw new Error('Invalid HPD snapshot manifest');
    }
    return manifest;
  }, { ...options, cache: 'no-cache' });
  if (previous?.provenance.version === manifest.version) {
    return { ...previous, provenance: { version: manifest.version, buildingsUpdatedAt: manifest.buildingsUpdatedAt,
      violationsUpdatedAt: manifest.violationsUpdatedAt } };
  }
  return readPublicAsset(base + manifest.file, async response => {
    const decodedByFetch = response.headers.get('Content-Encoding') === 'gzip'
      && response.headers.get('Content-Type')?.startsWith('application/json');
    const stream = decodedByFetch ? response.body : response.body!.pipeThrough(new DecompressionStream('gzip'));
    const data: Snapshot = await new Response(stream).json();
    if (data.schema !== 1 || !data.streets || Object.keys(data.streets).length !== manifest.counts.streets) {
      throw new Error('Invalid HPD snapshot');
    }
    for (const [key, rows] of Object.entries(data.streets)) {
      if (!/^[1-5] .+/.test(key) || !Array.isArray(rows) || !rows.every(row => Array.isArray(row)
        && typeof row[0] === 'string' && Number.isInteger(row[1]) && validHpdBuildingId(row[2])
        && Number.isInteger(row[3]) && Array.isArray(row[4]) && row[4].every(alias => typeof alias === 'string')
        && Array.isArray(row[5]) && row[5].length === 5 && row[5].every(count => Number.isSafeInteger(count) && count >= 0))) {
        throw new Error('Invalid HPD building records');
      }
    }
    const { buildingsUpdatedAt, violationsUpdatedAt, version } = manifest;
    return { streets: indexSnapshot(data), provenance: { buildingsUpdatedAt, violationsUpdatedAt, version } };
  }, options);
}

let loading: ReturnType<typeof load> | undefined;
let refreshing: ReturnType<typeof load> | undefined;
function hpdIndex(refresh = false) {
  if (refresh && globalThis.navigator?.onLine === false) {
    return loading ?? Promise.reject(new Error('HPD records are unavailable offline'));
  }
  if (refresh && loading) {
    refreshing ??= loading.then(previous => load(previous)).then(current => {
      loading = Promise.resolve(current);
      return current;
    }).finally(() => { refreshing = undefined; });
    return refreshing;
  }
  loading ??= load().catch(error => { loading = undefined; throw error; });
  return loading;
}

export async function searchBuildingRecords(request: BuildingRecordsRequest) {
  const { streets, provenance } = await hpdIndex();
  return lookupBuildingRecords(streets, provenance, request);
}

export async function hpdLabels(ids: Map<string, number>) {
  const labels = new Map<string, string>();
  if (!ids.size) return labels;
  const { streets } = await hpdIndex();
  for (const [key, buckets] of streets) {
    for (const { name, rows } of buckets) {
      for (const [house, zip, id, bin] of rows) {
        if (ids.get(String(bin)) !== id) continue;
        labels.set(String(bin), hpdLabel(house, name, boroughs[Number(key[0]) - 1], zip));
      }
    }
  }
  return labels;
}

export async function checkHpdBuilding(bin: string, id: number) {
  const { streets, provenance } = await hpdIndex(true);
  let counts: Counts | undefined;
  for (const buckets of streets.values()) {
    for (const { rows } of buckets) {
      for (const [, , rowId, rowBin, , rowCounts] of rows) {
        if (rowId !== id) continue;
        if (String(rowBin) !== bin || counts?.some((count, i) => count !== rowCounts[i])) return { provenance };
        counts = rowCounts;
      }
    }
  }
  return { provenance, counts };
}

export { indexSnapshot };
