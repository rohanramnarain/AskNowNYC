import { createSnapshotWorkerClient } from '../search/snapshot-worker-client';
import manifest from './timepoints-manifest.json';
import type { TimepointQuery } from './timepoint-query';
import type { TimepointResult } from './timepoint-data';
import type { TimepointRequest } from './timepoints.worker';

const routes = new Set(manifest.routeIds);
let enabled = false;

const lookup = createSnapshotWorkerClient<TimepointRequest, TimepointResult>(
  () => new Worker(new URL('./timepoints.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-bus-timepoints' }),
  'The local timepoint snapshot couldn’t load.',
  'bus-performance',
);

export function enableTimepointDownload() {
  enabled = true;
}

export async function searchBusTimepoints(query: TimepointQuery): Promise<TimepointResult> {
  if (!routes.has(query.route) && !routes.has(query.route + '+')) {
    return { kind: 'bus-timepoint-unavailable', message: `The November timepoint snapshot has no route ID matching ${query.route}.` };
  }
  return enabled ? lookup({ query }) : { kind: 'bus-timepoint-download' };
}
