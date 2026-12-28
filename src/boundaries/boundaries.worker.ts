import { loadLocalMapBoundaries, loadNeighborhoodSnapshot } from './local-map-data';
import type { MapLocation } from '../addresses/types';
import { lookupBoundaries, needsAddressIndex } from './lookup';

self.addEventListener('message', async ({ data }: MessageEvent<{ id: number; question: string; address?: MapLocation }>) => {
  const { id, question, address } = data;
  try {
    const [snapshot, locations] = await Promise.all([loadLocalMapBoundaries(), !address && needsAddressIndex(question) ? loadNeighborhoodSnapshot() : undefined]);
    self.postMessage({ id, result: lookupBoundaries(question, snapshot, locations, address) });
  } catch {
    self.postMessage({ id, error: 'Couldn’t load the district data. Try again.' });
  }
});
