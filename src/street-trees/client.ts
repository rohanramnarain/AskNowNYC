import type { MapLocation } from '../addresses/types';
import { createSnapshotWorkerClient } from '../search/snapshot-worker-client';
import type { StreetTreeResult } from './data';
import type { TreeRequest } from './street-trees.worker';

const lookup = createSnapshotWorkerClient<TreeRequest, StreetTreeResult>(
  () => new Worker(new URL('./street-trees.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-street-trees' }),
  'The NYC Parks inventory couldn’t load.',
  'street-trees',
);

export function searchStreetTrees(location: MapLocation) {
  return lookup({ location });
}
