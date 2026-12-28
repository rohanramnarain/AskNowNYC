import { loadLocalMapBoundaries, loadNeighborhoodSnapshot } from '../boundaries/local-map-data';
import type { MapLocation } from '../addresses/types';
import { addCityLicenseResults, loadCityLicenses, selectCityLicenseCategories } from './city-licenses';
import { lookupNeighborhood } from './lookup';
import type { NeighborhoodRequestFilters } from './types';

self.addEventListener('message', async ({ data }: MessageEvent<{ id: number; question: string; address?: MapLocation; filters?: NeighborhoodRequestFilters }>) => {
  const { id, question, address, filters } = data;
  try {
    const [activity, boundaries] = await Promise.all(address
      ? [loadNeighborhoodSnapshot().catch(() => undefined), loadLocalMapBoundaries().catch(() => undefined)]
      : [loadNeighborhoodSnapshot(), undefined]);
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
