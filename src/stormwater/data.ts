import { readPublicAsset, verifyDigest } from '../search/public-cache';
import type { MapLocation } from '../addresses/types';
import type { BoundaryPoint } from '../boundaries/types';
import { stormwaterMapRadius, stormwaterProvenance } from './query';

import { boxIntersects, openStormwaterPack, type Box, type DepthBand, type FloodLayer, type Polygon } from './flood-pack';

export type { DepthBand } from './flood-pack';
export type StormwaterGeometry = { schema: 1; lookupScale: number; displayScale: number; lookup: Polygon[]; display: Polygon[] };
type PackedGeometry = ReturnType<typeof openStormwaterPack>;
type StormwaterManifest = { schema: 1 | 2; version: string; file: string; bytes: number; sha256: string;
  decodedBytes?: number; decodedSha256?: string; counts: Record<FloodLayer, number>;
  source: { cityPlanningVersion: string } };
export type StormwaterResult = {
  kind: 'flood'; location: MapLocation; band: DepthBand | null; nearEdge: boolean;
  overlays: { band: DepthBand; polygons: BoundaryPoint[][][] }[]; sourceDate: string;
};

function* matchingPolygons(geometry: StormwaterGeometry | PackedGeometry, layer: FloodLayer, box: Box) {
  if ('polygons' in geometry) yield* geometry.polygons(layer, box);
  else {
    for (const polygon of geometry[layer]) {
      if (boxIntersects(polygon[1], box)) yield polygon;
    }
  }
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

export function lookupStormwater(geometry: StormwaterGeometry | PackedGeometry, location: MapLocation, sourceDate: string): StormwaterResult {
  const { lookupScale, displayScale } = geometry;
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
  for (const [code, , rings] of matchingPolygons(geometry, 'lookup', queryBox)) {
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
  for (const [code, , rings] of matchingPolygons(geometry, 'display', displayBox)) {
    overlays[code - 1].polygons.push(rings.map(ring => decodeRing(ring, displayScale)));
  }
  return { kind: 'flood', location, band, nearEdge, overlays, sourceDate };
}

async function load() {
  const manifest = await readPublicAsset(stormwaterProvenance, async response => {
    const manifest: StormwaterManifest = await response.json();
    const extension = manifest.schema === 2 ? 'bin' : 'json';
    if (![1, 2].includes(manifest.schema) || !/^[a-f0-9]{64}$/.test(manifest.sha256)
      || manifest.version !== manifest.sha256.slice(0, 16) || !Number.isSafeInteger(manifest.bytes) || manifest.bytes < 1
      || !['lookup', 'display'].every(key => Number.isSafeInteger(manifest.counts?.[key as FloodLayer])
        && manifest.counts[key as FloodLayer] > 0)
      || manifest.file !== `flood-${manifest.version}.${extension}.gz`
      || !/^\d{4}-\d{2}-\d{2}$/.test(manifest.source?.cityPlanningVersion)
      || (manifest.schema === 2 && (!Number.isSafeInteger(manifest.decodedBytes) || manifest.decodedBytes! < 8
        || !/^[a-f0-9]{64}$/.test(manifest.decodedSha256 ?? '')))) {
      throw new Error('Invalid stormwater snapshot manifest.');
    }
    return manifest;
  });
  return readPublicAsset(`${import.meta.env.BASE_URL}stormwater/${manifest.file}`, async response => {
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const compressed = bytes[0] === 31 && bytes[1] === 139;
    if (compressed) {
      if (buffer.byteLength !== manifest.bytes) throw new Error('Incomplete stormwater download');
      await verifyDigest(buffer, manifest.sha256);
    }
    const decoded = compressed
      ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      : buffer;
    const sourceDate = manifest.source.cityPlanningVersion;
    if (manifest.schema === 2) {
      if (decoded.byteLength !== manifest.decodedBytes) throw new Error('Incomplete stormwater geometry');
      if (!compressed) await verifyDigest(decoded, manifest.decodedSha256!);
      return { geometry: openStormwaterPack(new Uint8Array(decoded), manifest.counts), sourceDate };
    }
    const geometry: StormwaterGeometry = JSON.parse(new TextDecoder().decode(decoded));
    if (geometry.schema !== 1 || geometry.lookupScale !== 1e9 || geometry.displayScale !== 1e7
      || !Array.isArray(geometry.lookup) || !Array.isArray(geometry.display)
      || geometry.lookup.length !== manifest.counts.lookup || geometry.display.length !== manifest.counts.display) {
      throw new Error('Invalid stormwater polygons.');
    }
    return { geometry, sourceDate };
  });
}

let loading: ReturnType<typeof load> | undefined;
export async function searchStormwater(location: MapLocation) {
  loading ??= load().catch(error => { loading = undefined; throw error; });
  const { geometry, sourceDate } = await loading;
  return lookupStormwater(geometry, location, sourceDate);
}
