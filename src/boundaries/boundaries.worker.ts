import type { MapLocation } from '../addresses/types';
import { lookupBoundaries, needsAddressIndex } from './lookup';
import type { BoundarySnapshot } from './types';
import type { NeighborhoodSnapshot } from '../neighborhood/types';

let boundaries: Promise<BoundarySnapshot> | undefined;
let addresses: Promise<NeighborhoodSnapshot> | undefined;

async function readSnapshot<T extends { schema: number }>(file: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}${file}`);
  if (!response.ok) throw new Error('Snapshot could not load');
  const snapshot = await response.json() as T;
  if (snapshot.schema !== 1) throw new Error('Unsupported snapshot');
  return snapshot;
}

function loadBoundaries() {
  boundaries ??= readSnapshot<BoundarySnapshot>('boundaries/districts.json').then(snapshot => {
    if (!Array.isArray(snapshot.layers) || !snapshot.layers.length) throw new Error('Boundary layers missing');
    return snapshot;
  }).catch(error => { boundaries = undefined; throw error; });
  return boundaries;
}

function loadAddresses() {
  addresses ??= readSnapshot<NeighborhoodSnapshot>('neighborhood/slam-snapshot.json').catch(error => {
    addresses = undefined;
    throw error;
  });
  return addresses;
}

self.addEventListener('message', async ({ data }: MessageEvent<{ id: number; question: string; address?: MapLocation }>) => {
  const { id, question, address } = data;
  try {
    const [snapshot, locations] = await Promise.all([loadBoundaries(), !address && needsAddressIndex(question) ? loadAddresses() : undefined]);
    self.postMessage({ id, result: lookupBoundaries(question, snapshot, locations, address) });
  } catch {
    self.postMessage({ id, error: 'Couldn’t load the district data. Try again.' });
  }
});
