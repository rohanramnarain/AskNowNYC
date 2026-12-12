import type { MapLocation } from '../addresses/types';
import type { BoundarySnapshot } from '../boundaries/types';
import { addCityLicenseResults, loadCityLicenses, selectCityLicenseCategories } from './city-licenses';
import { lookupNeighborhood } from './lookup';
import type { NeighborhoodRequestFilters, NeighborhoodSnapshot } from './types';

let snapshot: Promise<NeighborhoodSnapshot> | undefined;
let boundarySnapshot: Promise<BoundarySnapshot> | undefined;

function loadSnapshot() {
  snapshot ??= fetch(`${import.meta.env.BASE_URL}neighborhood/slam-snapshot.json`).then(async response => {
    if (!response.ok) throw new Error('Neighborhood snapshot download failed');
    const data = await response.json() as NeighborhoodSnapshot;
    if (data.schema !== 1 || !data.snapshotDate || !Array.isArray(data.districts) || !data.districts.length) {
      throw new Error('Neighborhood snapshot format is unsupported');
    }
    return data;
  }).catch(error => {
    snapshot = undefined;
    throw error;
  });
  return snapshot;
}

function loadBoundaries() {
  boundarySnapshot ??= fetch(`${import.meta.env.BASE_URL}boundaries/districts.json`).then(async response => {
    if (!response.ok) throw new Error('Boundary snapshot download failed');
    const data = await response.json() as BoundarySnapshot;
    if (data.schema !== 1 || !Array.isArray(data.layers) || !data.layers.some(layer => layer.id === 'community' && layer.regions.length)) {
      throw new Error('Community districts missing');
    }
    return data;
  }).catch(error => {
    boundarySnapshot = undefined;
    throw error;
  });
  return boundarySnapshot;
}

self.addEventListener('message', async ({ data }: MessageEvent<{ id: number; question: string; address?: MapLocation; filters?: NeighborhoodRequestFilters }>) => {
  const { id, question, address, filters } = data;
  try {
    const [activity, boundaries] = await Promise.all(address
      ? [loadSnapshot().catch(() => undefined), loadBoundaries().catch(() => undefined)]
      : [loadSnapshot(), undefined]);
    const confirmed = address ? { address, boundaries } : undefined;
    const result = lookupNeighborhood(question, activity, confirmed, filters);
    const categories = selectCityLicenseCategories(question, result);
    if (!categories.length) {
      self.postMessage({ id, result });
      return;
    }
    try {
      self.postMessage({ id, result: addCityLicenseResults(result, categories, await loadCityLicenses()) });
    } catch {
      self.postMessage({ id, result: { ...result, cityLicenses: { state: 'unavailable' } } });
    }
  } catch {
    self.postMessage({ id, error: 'The neighborhood snapshot couldn’t load. Try again in a moment.' });
  }
});
