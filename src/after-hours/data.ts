import { distanceMiles } from '../boundaries/geometry';
import { neighborhoodRadiusMeters } from '../neighborhood/lookup';
import { nextPermitDate, type AfterHoursRequest } from './query';

const base = `${import.meta.env.BASE_URL}after-hours/`;
export const afterHoursProvenanceUrl = `${base}PROVENANCE.json`;
export const dobPermitDataset = 'https://data.cityofnewyork.us/d/g76y-dcqj';
export const dobActiveMap = 'https://www.nyc.gov/assets/buildings/html/active-after-hour-variance.html';
export const afterHoursRadiusMiles = neighborhoodRadiusMeters / 1609.344;
export const dobPermitUrl = (permit: string) => `https://data.cityofnewyork.us/resource/g76y-dcqj.json?ahv_permit_number=${encodeURIComponent(permit)}`;

export type PermitWindow = readonly [permit: string, start: string, end: string];
type PermitSite = [address: string, borough: string, longitude: number, latitude: number, windows: PermitWindow[]];
type Coverage = { from: string; through: string };
export type AfterHoursSnapshot = { schema: 1; coverage: Coverage; sites: PermitSite[] };
export type AfterHoursMatch = { id: number; name: string; borough: string; point: [number, number]; distance: number; windows: PermitWindow[] };
type ResultBase = { request: AfterHoursRequest; coverage: Coverage; sourceUpdatedAt: string };
export type AfterHoursResult = ResultBase & ({ kind: 'permits'; matches: AfterHoursMatch[] } | { kind: 'outside-window' });

async function read(url: string) {
  const response = await fetch(url, { redirect: 'error' });
  if (!response.ok || !response.body) throw new Error('DOB snapshot download failed');
  return response;
}

let loaded: Promise<{ data: AfterHoursSnapshot; sourceUpdatedAt: string }> | undefined;
async function loadAfterHours() {
  const manifest: { schema: number; version: string; file: string; sourceUpdatedAt: string; counts: { sites: number } }
    = await (await read(afterHoursProvenanceUrl)).json();
  if (manifest.schema !== 1 || !/^[a-f0-9]{16}$/.test(manifest.version) || manifest.file !== `permits-${manifest.version}.json.gz`) {
    throw new Error('Invalid DOB snapshot manifest');
  }
  const response = await read(base + manifest.file);
  const decodedByFetch = response.headers.get('Content-Encoding') === 'gzip'
    && response.headers.get('Content-Type')?.startsWith('application/json');
  const stream = decodedByFetch ? response.body : response.body!.pipeThrough(new DecompressionStream('gzip'));
  const data: AfterHoursSnapshot = await new Response(stream).json();
  if (data.schema !== 1 || !Array.isArray(data.sites) || data.sites.length !== manifest.counts.sites) {
    throw new Error('Invalid DOB snapshot');
  }
  return { data, sourceUpdatedAt: manifest.sourceUpdatedAt };
}

export function lookupAfterHours(data: AfterHoursSnapshot, sourceUpdatedAt: string, request: AfterHoursRequest): AfterHoursResult {
  const base = { request, coverage: data.coverage, sourceUpdatedAt };
  const { date, time, overnight } = request;
  if (date < data.coverage.from || date > data.coverage.through) return { ...base, kind: 'outside-window' };
  const start = `${date}T${time ?? '00:00'}:00.000`;
  const end = `${nextPermitDate(date)}T00:00:00.000`;
  const matches = data.sites.flatMap(([name, borough, lon, lat, windows], id): AfterHoursMatch[] => {
    const point: [number, number] = [lon, lat];
    const distance = distanceMiles(request.location.point, point);
    if (distance > afterHoursRadiusMiles) return [];
    const matching = windows.filter(([, from, through]) => {
      if (through <= start || (time ? from > start : from >= end)) return false;
      return !overnight || from < `${date}T07:00:00.000` || through > `${date}T18:00:00.000`;
    });
    return matching.length ? [{ id, name, borough, point, distance, windows: matching }] : [];
  }).sort((a, b) => a.distance - b.distance || a.id - b.id);
  return { ...base, kind: 'permits', matches };
}

export async function searchAfterHours(request: AfterHoursRequest) {
  loaded ??= loadAfterHours().catch(error => { loaded = undefined; throw error; });
  const { data, sourceUpdatedAt } = await loaded;
  return lookupAfterHours(data, sourceUpdatedAt, request);
}
