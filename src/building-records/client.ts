import type { BuildingRecordsRequest } from './data';
import { createSnapshotWorkerClient } from '../search/snapshot-worker-client';
import type { BuildingRecordsResult } from './data';
import type { BuildingRequest } from './building-records.worker';

const lookup = createSnapshotWorkerClient<BuildingRequest, BuildingRecordsResult>(
  () => new Worker(new URL('./building-records.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-building-records' }),
  'The HPD building snapshot couldn’t load.',
);

export function searchBuildingRecords(request: BuildingRecordsRequest) {
  return lookup({ request });
}
