import type { MapLocation } from '../addresses/types';
import { distanceMiles } from '../boundaries/geometry';
import { wifiProvenance } from './query';

type WifiSite = [
  id: string, borough: string, address: string | null, crossStreet1: string | null, crossStreet2: string | null,
  longitude: number, latitude: number, kioskStatus: string, wifiStatus: string | null, reportedAt: string | null,
];
type WifiSnapshot = { schema: 1; source: 'n6c5-95xh'; generatedOn: string; sites: WifiSite[] };
type WifiManifest = { schema: 1; version: string; file: string; count: number };
type WifiMatch = { id: string; point: [number, number]; name: string; borough: string; crossStreets: string[]; distance: number; reportedAt: string };
export type WifiResult = {
  kind: 'wifi'; location: MapLocation; generatedOn: string; matches: WifiMatch[]; hasNearbyKiosks: boolean;
};

export const wifiRadius = .5;
const resultsLimit = 5;
const oneDay = 86_400_000;
// Interpret the publisher's zone-free timestamps consistently for elapsed time.
const sourceTime = (value: string) => Date.parse(value + 'Z');
const streetTitle = (value: string) => value === value.toUpperCase()
  ? value.toLowerCase().replace(/\b[a-z][a-z]*/g, word => word[0].toUpperCase() + word.slice(1)) : value;

export function lookupFreeWifi(snapshot: WifiSnapshot, location: MapLocation): WifiResult {
  const batch = sourceTime(snapshot.generatedOn);
  const near = snapshot.sites.map((site) => ({ site, distance: distanceMiles(location.point, [site[5], site[6]]) }))
    .filter(({ distance }) => distance <= wifiRadius);
  const matches = near.flatMap(({ site, distance }): WifiMatch[] => {
    const [id, borough, address, crossStreet1, crossStreet2, longitude, latitude, kiosk, wifi, reportedAt] = site;
    if (kiosk !== 'Live' || wifi !== 'up' || !reportedAt) return [];
    const age = batch - sourceTime(reportedAt);
    if (!Number.isFinite(age) || age < 0 || age > oneDay) return [];
    const crossStreets = [...new Set([crossStreet1, crossStreet2].flatMap(street => street ? [streetTitle(street)] : []))];
    return [{ id, borough, point: [longitude, latitude], name: address ? streetTitle(address) : crossStreets.join(' & ') || `LinkNYC ${id}`,
      crossStreets, reportedAt, distance }];
  }).sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id)).slice(0, resultsLimit);
  return { kind: 'wifi', location, generatedOn: snapshot.generatedOn, matches, hasNearbyKiosks: near.length > 0 };
}

async function fetchAsset(url: string) {
  const response = await fetch(url, { redirect: 'error' });
  if (!response.ok) throw new Error('LinkNYC snapshot download failed.');
  return response;
}

async function load(): Promise<WifiSnapshot> {
  const manifest: WifiManifest = await (await fetchAsset(wifiProvenance)).json();
  if (manifest.schema !== 1 || !/^[a-f0-9]{16}$/.test(manifest.version)
    || manifest.file !== `kiosks-${manifest.version}.json.gz` || !Number.isInteger(manifest.count) || manifest.count < 1) {
    throw new Error('Invalid LinkNYC manifest.');
  }
  const response = await fetchAsset(`${import.meta.env.BASE_URL}free-wifi/${manifest.file}`);
  const bytes = await response.arrayBuffer();
  const signature = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  const json = signature[0] === 31 && signature[1] === 139
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
    : JSON.parse(new TextDecoder().decode(bytes));
  if (json.schema !== 1 || json.source !== 'n6c5-95xh' || !Number.isFinite(sourceTime(json.generatedOn))
    || !Array.isArray(json.sites) || json.sites.length !== manifest.count) {
    throw new Error('Invalid LinkNYC snapshot.');
  }
  return json;
}

let snapshot: ReturnType<typeof load> | undefined;
export async function searchFreeWifi(location: MapLocation) {
  snapshot ??= load().catch(error => { snapshot = undefined; throw error; });
  return lookupFreeWifi(await snapshot, location);
}
