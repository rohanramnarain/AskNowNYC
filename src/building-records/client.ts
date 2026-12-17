import type { BuildingRecordsRequest } from './data';
import { createSnapshotWorkerClient } from '../search/snapshot-worker-client';
import type { BuildingLookupResult, BuildingRequest } from './building-records.worker';

const lookup = createSnapshotWorkerClient<BuildingRequest, BuildingLookupResult>(
  () => new Worker(new URL('./building-records.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-building-records' }),
  'The building records lookup couldn’t load.',
);

export function searchBuildingRecords(request: BuildingRecordsRequest) {
  return lookup({ request });
}
