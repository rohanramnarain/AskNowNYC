import { createSnapshotWorkerClient } from '../search/snapshot-worker-client';
import type { ParkingResult } from './data';
import type { ParkingWorkerRequest } from './parking.worker';
import type { ParkingQuery } from './query';

const lookup = createSnapshotWorkerClient<ParkingWorkerRequest, ParkingResult>(
  () => new Worker(new URL('./parking.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-parking' }),
  'The local alternate-side parking snapshot couldn’t load.',
  'alternate-parking',
);

export function searchParking(query: ParkingQuery) {
  return lookup({ query });
}
