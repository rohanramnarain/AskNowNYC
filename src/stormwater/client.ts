import type { MapLocation } from '../addresses/types';
import { createSnapshotWorkerClient } from '../search/snapshot-worker-client';
import type { StormwaterResult } from './data';
import type { StormwaterRequest } from './stormwater.worker';

const lookup = createSnapshotWorkerClient<StormwaterRequest, StormwaterResult>(
  () => new Worker(new URL('./stormwater.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-stormwater' }),
  'The stormwater snapshot couldn’t load.',
  'stormwater',
);

export function searchStormwater(location: MapLocation) {
  return lookup({ location });
}
