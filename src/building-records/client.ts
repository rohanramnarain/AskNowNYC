import type { MapLocation } from '../addresses/types';
import { resolveAddresses } from '../addresses/client';
import type { BuildingRecordsResult } from './data';
import type { RentStabilizationResult } from './rent-stabilization';
import { createSnapshotWorkerClient } from '../search/snapshot-worker-client';
import type { BuildingLookupResult, BuildingRequest, BuildingResponse } from './building-records.worker';
import type { FollowedBuilding } from './watchlist';
import type { WatchComparison } from './watch-changes';
import { searchContractTimeline, type ContractRequest, type ContractTimeline } from './contract-timeline';

const askWorker = createSnapshotWorkerClient<BuildingRequest, BuildingResponse>(
  () => new Worker(new URL('./building-records.worker.ts', import.meta.url), { type: 'module', name: 'asknownyc-building-records' }),
  'The building records lookup couldn’t load.',
  'building-records',
);

type RecordRequest = Exclude<BuildingRequest['request'], { lookup: 'watch-labels' | 'watch-changes' }>;
async function lookup(payload: { request: RecordRequest }) {
  const result = await askWorker(payload);
  if (result.kind === 'labels' || result.kind === 'watch-comparison') throw new Error('Expected building records');
  return result;
}

export async function watchLabels(entries: FollowedBuilding[]) {
  const dob: string[] = [];
  const hpd = new Map<string, number>();
  for (const entry of entries) {
    if (entry.source === 'dob') dob.push(entry.bin);
    else hpd.set(entry.bin, entry.hpdId);
  }
  const result = await askWorker({ request: { lookup: 'watch-labels', dob, hpd } },
    { allowStart: navigator.onLine });
  if (result.kind !== 'labels') throw new Error('Expected building labels');
  return result.labels;
}

export async function checkWatchChanges(saved: FollowedBuilding): Promise<WatchComparison> {
  if (!navigator.onLine) return { kind: 'offline' };
  const result = await askWorker({ request: { lookup: 'watch-changes', saved } });
  if (result.kind !== 'watch-comparison') throw new Error('Expected building changes');
  return result.comparison;
}

type OverviewRequest = { lookup: 'housing'; address: MapLocation; buildingId?: number };
export type BuildingView = BuildingLookupResult | ContractTimeline | {
  kind: 'housing'; location: MapLocation; hpd?: BuildingRecordsResult; rent?: RentStabilizationResult;
};

export async function searchBuildingRecords(request: RecordRequest | OverviewRequest | ContractRequest): Promise<BuildingView> {
  if (request.lookup === 'contract-timeline') return searchContractTimeline(request);
  if (request.lookup === 'shared-permit' || request.lookup === 'permits') {
    const result = await lookup({ request });
    if ((result.kind === 'shared-permit' || (result.kind === 'permits' && result.state === 'history')) && result.address) {
      for (const label of [result.address, ...(result.aliases ?? [])]) {
        const matches = await resolveAddresses(label).catch(() => []);
        if (matches.length === 1) {
          result.location = matches[0];
          break;
        }
      }
    }
    return result;
  }
  if (request.lookup !== 'housing') return lookup({ request });
  const { address, buildingId } = request;
  // Each snapshot has its own coverage and can be retried independently.
  const [records, registrations] = await Promise.allSettled([
    lookup({ request: { address, buildingId } }),
    lookup({ request: { address, lookup: 'rent-stabilization' } }),
  ]);
  const hpd = records.status === 'fulfilled' ? records.value : undefined;
  const rent = registrations.status === 'fulfilled' ? registrations.value : undefined;
  return {
    kind: 'housing', location: address,
    hpd: hpd && (hpd.kind === 'building' || hpd.kind === 'unmatched' || hpd.kind === 'ambiguous') ? hpd : undefined,
    rent: rent && (rent.kind === 'rent-listed' || rent.kind === 'rent-unverified') ? rent : undefined,
  };
}
