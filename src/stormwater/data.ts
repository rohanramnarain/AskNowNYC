import type { MapLocation } from '../addresses/types';
import type { BoundaryPoint } from '../boundaries/types';
import { stormwaterMapRadius, stormwaterProvenance } from './query';

export type DepthBand = 1 | 2;
type Box = [west: number, south: number, east: number, north: number];
type Polygon = [band: DepthBand, bounds: Box, rings: number[][]];
export type StormwaterGeometry = { schema: 1; lookupScale: number; displayScale: number; lookup: Polygon[]; display: Polygon[] };
type StormwaterManifest = { schema: 1; version: string; file: string; counts: { lookup: number; display: number };
  source: { cityPlanningVersion: string } };
export type StormwaterResult = {
  kind: 'flood'; location: MapLocation; band: DepthBand | null; nearEdge: boolean;
  overlays: { band: DepthBand; polygons: BoundaryPoint[][][] }[]; sourceDate: string;
};

function boxIntersects(a: Box, b: Box) {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

function decodeRing(ring: number[], scale: number): BoundaryPoint[] {
  let x = 0;
  let y = 0;
  const coordinates: BoundaryPoint[] = [];
  for (let i = 0; i < ring.length; i += 2) {
    x += ring[i];
    y += ring[i + 1];
    coordinates.push([x / scale, y / scale]);
  }
  return coordinates;
}

function surveyRing(ring: number[], x: number, y: number, scale: number, metresLongitude: number): [boolean, boolean] {
  let ax = ring[0];
  let ay = ring[1];
  let inside = false;
  let nearEdge = false;
  for (let i = 2; i < ring.length; i += 2) {
    const bx = ax + ring[i];
    const by = ay + ring[i + 1];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
    if (!nearEdge) {
      const ix = (ax - x) * metresLongitude / scale;
      const iy = (ay - y) * 111_195 / scale;
      const jx = (bx - x) * metresLongitude / scale;
      const jy = (by - y) * 111_195 / scale;
      const dx = jx - ix;
      const dy = jy - iy;
      const length = dx * dx + dy * dy;
      const along = length ? Math.max(0, Math.min(1, -(ix * dx + iy * dy) / length)) : 0;
      nearEdge = (ix + dx * along) ** 2 + (iy + dy * along) ** 2 <= 4;
    }
    ax = bx;
    ay = by;
  }
  return [inside, nearEdge];
}

export function lookupStormwater(geometry: StormwaterGeometry, location: MapLocation, sourceDate: string): StormwaterResult {
  const { lookup, display, lookupScale, displayScale } = geometry;
  const [lon, lat] = location.point;
  const cosLatitude = Math.cos(lat * Math.PI / 180);
  const longitudeMetres = 111_195 * cosLatitude;
  const marginX = 2 / longitudeMetres;
  const marginY = 2 / 111_195;
  const boxAt = (x: number, y: number, scale: number): Box =>
    [(lon - x) * scale, (lat - y) * scale, (lon + x) * scale, (lat + y) * scale];
  const queryBox = boxAt(marginX, marginY, lookupScale);
  let band: DepthBand | null = null;
  let nearEdge = false;
  for (const [code, bounds, rings] of lookup) {
    if (!boxIntersects(bounds, queryBox)) continue;
    let inside = false;
    for (const ring of rings) {
      const [crossed, nearRing] = surveyRing(ring, lon * lookupScale, lat * lookupScale, lookupScale, longitudeMetres);
      if (crossed) inside = !inside;
      nearEdge ||= nearRing;
    }
    if (inside && (!band || code > band)) band = code;
  }
  // Allow for the existing map's fixed aspect ratio and padding beyond the requested center.
  const view = stormwaterMapRadius / 69.05;
  const displayBox = boxAt(2.1 * view / cosLatitude, 1.4 * view, displayScale);
  const overlays: StormwaterResult['overlays'] = [{ band: 1, polygons: [] }, { band: 2, polygons: [] }];
  for (const [code, bounds, rings] of display) {
    if (boxIntersects(bounds, displayBox)) overlays[code - 1].polygons.push(rings.map(ring => decodeRing(ring, displayScale)));
  }
  return { kind: 'flood', location, band, nearEdge, overlays, sourceDate };
}

async function fetchAsset(url: string) {
  const response = await fetch(url, { redirect: 'error' });
  if (!response.ok || !response.body) throw new Error('Stormwater snapshot download failed.');
  return response;
}

async function load() {
  const manifest: StormwaterManifest = await (await fetchAsset(stormwaterProvenance)).json();
  if (manifest.schema !== 1 || !/^[a-f0-9]{16}$/.test(manifest.version)
    || manifest.file !== `flood-${manifest.version}.json.gz` || !/^\d{4}-\d{2}-\d{2}$/.test(manifest.source?.cityPlanningVersion)) {
    throw new Error('Invalid stormwater snapshot manifest.');
  }
  const response = await fetchAsset(`${import.meta.env.BASE_URL}stormwater/${manifest.file}`);
  const bytes = await response.arrayBuffer();
  const prefix = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  const geometry: StormwaterGeometry = prefix[0] === 31 && prefix[1] === 139
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
    : JSON.parse(new TextDecoder().decode(bytes));
  if (geometry.schema !== 1 || geometry.lookupScale !== 1e9 || geometry.displayScale !== 1e7
    || !Array.isArray(geometry.lookup) || !Array.isArray(geometry.display)
    || geometry.lookup.length !== manifest.counts.lookup || geometry.display.length !== manifest.counts.display) {
    throw new Error('Invalid stormwater polygons.');
  }
  return { geometry, sourceDate: manifest.source.cityPlanningVersion };
}

let loading: ReturnType<typeof load> | undefined;
export async function searchStormwater(location: MapLocation) {
  loading ??= load().catch(error => { loading = undefined; throw error; });
  const { geometry, sourceDate } = await loading;
  return lookupStormwater(geometry, location, sourceDate);
}
